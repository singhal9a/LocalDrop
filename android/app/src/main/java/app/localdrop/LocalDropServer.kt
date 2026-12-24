package app.localdrop

import android.content.Context
import io.ktor.server.application.*
import io.ktor.server.engine.*
import io.ktor.server.cio.*
import io.ktor.server.plugins.contentnegotiation.*
import io.ktor.serialization.kotlinx.json.*
import io.ktor.server.plugins.cors.routing.*
import io.ktor.server.response.*
import io.ktor.server.request.*
import io.ktor.server.routing.*
import io.ktor.http.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.Serializable
import java.net.Inet4Address
import java.net.NetworkInterface
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

@Serializable
data class PeerRequest(val peerId: String, val deviceName: String, val pairingCode: String)

@Serializable
data class PeerState(val peerId: String, val deviceName: String, val approved: Boolean, val safetyNumber: String? = null)

@Serializable
data class PairingResponse(val sessionId: String, val peerId: String, val status: String)

@Serializable
data class PairingStatusResponse(val status: String)

@Serializable
data class WebRtcOfferRequest(val peerId: String, val sessionNonce: String, val initiatorPeerId: String, val responderPeerId: String, val offerSdp: String)

@Serializable
data class WebRtcAnswerResponse(val answerSdp: String, val safetyNumber: String)

@Serializable
data class TransferSnapshot(
    val transferId: String,
    val peerId: String,
    val fileName: String,
    val size: Long,
    val mimeType: String,
    val sha256: String,
    val bytesReceived: Long = 0,
    val status: String = "pending",
    val savedTo: String? = null,
    val error: String? = null
)

@Serializable
data class HostSnapshot(
    val sessionId: String,
    val pairingCode: String,
    val expiresAtEpochMs: Long,
    val address: String,
    val peers: List<PeerState>,
    val transfers: List<TransferSnapshot> = emptyList()
)

object LocalDropServer {
    private const val PORT = 8765
    private const val SESSION_TTL_MS = 10 * 60 * 1000L
    private val random = SecureRandom()
    private var engine: EmbeddedServer<*, *>? = null
    private var sessionId: String = ""
    private var pairingCode: String = ""
    private var expiresAt: Long = 0
    private val peers = ConcurrentHashMap<String, PeerState>()
    private val attempts = ConcurrentHashMap<String, Int>()
    private val webRtcPeers = ConcurrentHashMap<String, WebRtcHostPeer>()
    private val transfers = ConcurrentHashMap<String, TransferSnapshot>()
    private var appContext: Context? = null
    private val mutableSnapshot = MutableStateFlow<HostSnapshot?>(null)
    val snapshot: StateFlow<HostSnapshot?> = mutableSnapshot

    @Synchronized
    fun start(context: Context) {
        if (engine != null) return
        appContext = context.applicationContext
        val webAssets = context.applicationContext.assets
        sessionId = UUID.randomUUID().toString()
        pairingCode = "%06d".format(random.nextInt(1_000_000))
        expiresAt = System.currentTimeMillis() + SESSION_TTL_MS
        peers.clear()
        attempts.clear()
        publish()
        engine = embeddedServer(CIO, host = "0.0.0.0", port = PORT) {
            install(ContentNegotiation) { json() }
            install(CORS) {
                anyHost()
                allowHeader(HttpHeaders.ContentType)
                allowMethod(HttpMethod.Get)
                allowMethod(HttpMethod.Post)
                allowMethod(HttpMethod.Options)
            }
            routing {
                // Serve the compiled React app from the Android APK so the phone's
                // displayed LAN URL opens a usable page on Windows/Linux browsers.
                get("/") {
                    val html = runCatching {
                        webAssets.open("web/index.html").use { it.readBytes() }
                    }.getOrNull()
                    if (html == null) {
                        call.respond(
                            HttpStatusCode.ServiceUnavailable,
                            mapOf("error" to "WEB_UI_NOT_BUNDLED", "message" to "The browser UI was not packaged into this build.")
                        )
                    } else {
                        call.respondBytes(html, ContentType.parse("text/html; charset=utf-8"))
                    }
                }
                get("/localdrop-icon.svg") {
                    val icon = runCatching {
                        webAssets.open("web/localdrop-icon.svg").use { it.readBytes() }
                    }.getOrNull()
                    if (icon == null) {
                        call.respond(HttpStatusCode.NotFound, mapOf("error" to "ICON_NOT_FOUND"))
                    } else {
                        call.respondBytes(icon, ContentType.parse("image/svg+xml"))
                    }
                }
                get("/assets/{file}") {
                    val fileName = call.parameters["file"].orEmpty()
                    if (fileName.isBlank() || fileName.contains("..") || fileName.contains("/") || fileName.contains("\\")) {
                        call.respond(HttpStatusCode.BadRequest, mapOf("error" to "INVALID_ASSET_PATH"))
                        return@get
                    }
                    val bytes = runCatching {
                        webAssets.open("web/assets/$fileName").use { it.readBytes() }
                    }.getOrNull()
                    if (bytes == null) {
                        call.respond(HttpStatusCode.NotFound, mapOf("error" to "ASSET_NOT_FOUND"))
                    } else {
                        val contentType = when (fileName.substringAfterLast('.', "").lowercase()) {
                            "js" -> ContentType.parse("text/javascript")
                            "css" -> ContentType.parse("text/css")
                            "svg" -> ContentType.parse("image/svg+xml")
                            "png" -> ContentType.parse("image/png")
                            "jpg", "jpeg" -> ContentType.parse("image/jpeg")
                            "woff" -> ContentType.parse("font/woff")
                            "woff2" -> ContentType.parse("font/woff2")
                            else -> ContentType.Application.OctetStream
                        }
                        call.respondBytes(bytes, contentType)
                    }
                }
                get("/api/v1/health") {
                    call.respond(mapOf("status" to "ok", "webUi" to "embedded"))
                }
                get("/api/v1/session") {
                    if (expired()) {
                        call.respond(HttpStatusCode.Gone, mapOf("error" to "SESSION_EXPIRED"))
                    } else {
                        call.respond(mapOf("sessionId" to sessionId, "expiresAtEpochMs" to expiresAt))
                    }
                }
                // Pairing by the short six-digit code only. The browser already knows
                // this host from window.location.origin; it does not ask users to type
                // the long internal session UUID.
                post("/api/v1/pair") {
                    if (expired()) {
                        call.respond(HttpStatusCode.Gone, mapOf("error" to "SESSION_EXPIRED"))
                        return@post
                    }
                    val remote = call.request.local.remoteHost
                    val count = attempts.merge(remote, 1) { old, one -> old + one } ?: 1
                    if (count > 8) {
                        call.respond(HttpStatusCode.TooManyRequests, mapOf("error" to "PAIR_RATE_LIMIT"))
                        return@post
                    }
                    val request = runCatching { call.receive<PeerRequest>() }.getOrNull()
                    if (request == null || request.peerId.length !in 8..80 ||
                        request.deviceName.isBlank() || request.deviceName.length > 80) {
                        call.respond(HttpStatusCode.BadRequest, mapOf("error" to "INVALID_PAIR_REQUEST"))
                        return@post
                    }
                    if (request.pairingCode != pairingCode) {
                        call.respond(HttpStatusCode.Unauthorized, mapOf("error" to "INVALID_PAIRING_CODE"))
                        return@post
                    }
                    val peer = registerPeer(request)
                    call.respond(PairingResponse(
                        sessionId = sessionId,
                        peerId = peer.peerId,
                        status = if (peer.approved) "approved" else "pending"
                    ))
                }
                get("/api/v1/session/{id}/peer/{peerId}/status") {
                    if (expired() || call.parameters["id"] != sessionId) {
                        call.respond(HttpStatusCode.Gone, mapOf("error" to "SESSION_UNAVAILABLE"))
                        return@get
                    }
                    val peerId = call.parameters["peerId"].orEmpty()
                    val peer = peers[peerId]
                    if (peer == null) {
                        call.respond(HttpStatusCode.NotFound, mapOf("error" to "PEER_NOT_FOUND"))
                    } else {
                        call.respond(PairingStatusResponse(if (peer.approved) "approved" else "pending"))
                    }
                }
                post("/api/v1/session/{id}/pair") {
                    if (expired() || call.parameters["id"] != sessionId) {
                        call.respond(HttpStatusCode.Gone, mapOf("error" to "SESSION_UNAVAILABLE"))
                        return@post
                    }
                    val remote = call.request.local.remoteHost
                    val count = attempts.merge(remote, 1) { old, one -> old + one } ?: 1
                    if (count > 8) {
                        call.respond(HttpStatusCode.TooManyRequests, mapOf("error" to "PAIR_RATE_LIMIT"))
                        return@post
                    }
                    val request = runCatching { call.receive<PeerRequest>() }.getOrNull()
                    if (request == null || request.peerId.length !in 8..80 ||
                        request.deviceName.isBlank() || request.deviceName.length > 80) {
                        call.respond(HttpStatusCode.BadRequest, mapOf("error" to "INVALID_PAIR_REQUEST"))
                        return@post
                    }
                    if (request.pairingCode != pairingCode) {
                        call.respond(HttpStatusCode.Unauthorized, mapOf("error" to "INVALID_PAIRING_CODE"))
                        return@post
                    }
                    val peer = registerPeer(request)
                    call.respond(mapOf("status" to if (peer.approved) "approved" else "pending", "peerId" to peer.peerId))
                }
                post("/api/v1/session/{id}/webrtc/offer") {
                    if (expired() || call.parameters["id"] != sessionId) {
                        call.respond(HttpStatusCode.Gone, mapOf("error" to "SESSION_UNAVAILABLE"))
                        return@post
                    }
                    val request = runCatching { call.receive<WebRtcOfferRequest>() }.getOrNull()
                    if (request == null || request.peerId != request.initiatorPeerId ||
                        request.peerId.length !in 8..80 ||
                        !request.sessionNonce.matches(Regex("^[0-9a-fA-F]{32,}$")) ||
                        request.sessionNonce.length % 2 != 0 ||
                        request.responderPeerId != sessionId || request.offerSdp.length !in 100..100_000) {
                        call.respond(HttpStatusCode.BadRequest, mapOf("error" to "INVALID_WEBRTC_OFFER"))
                        return@post
                    }
                    val peer = peers[request.peerId]
                    if (peer?.approved != true) {
                        call.respond(HttpStatusCode.Forbidden, mapOf("error" to "PEER_NOT_APPROVED"))
                        return@post
                    }
                    var createdPeer: WebRtcHostPeer? = null
                    try {
                        val context = appContext ?: error("Host context unavailable.")
                        val result = WebRtcHostPeer.answer(
                            context,
                            request.offerSdp,
                            onTransferOffer = { offer -> registerTransfer(request.peerId, offer) },
                            onTransferUpdate = { update -> updateTransfer(request.peerId, update) }
                        )
                        val hostPeer = result.first
                        createdPeer = hostPeer
                        val answerSdp = result.second
                        val safetyNumber = WebRtcIdentity.deriveSafetyNumber(
                            request.sessionNonce, request.initiatorPeerId, request.responderPeerId,
                            request.offerSdp, answerSdp
                        )
                        webRtcPeers.put(request.peerId, hostPeer)?.close()
                        peers[request.peerId] = peer.copy(safetyNumber = safetyNumber)
                        publish()
                        call.respond(WebRtcAnswerResponse(answerSdp, safetyNumber))
                    } catch (error: Throwable) {
                        createdPeer?.close()
                        call.respond(HttpStatusCode.BadRequest, mapOf("error" to "WEBRTC_NEGOTIATION_FAILED"))
                    }
                }
            }
        }.start(wait = false)
    }

    @Synchronized
    fun stop() {
        engine?.stop(gracePeriodMillis = 250, timeoutMillis = 1_000)
        engine = null
        mutableSnapshot.value = null
        peers.clear()
        attempts.clear()
        transfers.clear()
        webRtcPeers.values.forEach { it.close() }
        webRtcPeers.clear()
        appContext = null
    }

    fun localAddress(): String = runCatching {
        NetworkInterface.getNetworkInterfaces().toList()
            .filter { it.isUp && !it.isLoopback }
            .flatMap { it.inetAddresses.toList() }
            .filterIsInstance<Inet4Address>()
            .firstOrNull { address ->
                !address.isLoopbackAddress && (address.hostAddress.startsWith("192.168.") ||
                    address.hostAddress.startsWith("10.") || address.hostAddress.startsWith("172."))
            }
            ?.hostAddress ?: "Find your phone's Wi-Fi IP"
    }.getOrDefault("Find your phone's Wi-Fi IP")

    @Synchronized
    fun approve(peerId: String) {
        peers[peerId]?.let { peers[peerId] = it.copy(approved = true) }
        publish()
    }

    @Synchronized
    fun approveTransfer(transferId: String) {
        val transfer = transfers[transferId] ?: return
        if (transfer.status != "pending") return
        val peer = webRtcPeers[transfer.peerId] ?: return
        peer.acceptTransfer(transferId)
        transfers[transferId] = transfer.copy(status = "receiving", error = null)
        publish()
    }

    @Synchronized
    fun rejectTransfer(transferId: String) {
        val transfer = transfers[transferId] ?: return
        if (transfer.status != "pending") return
        webRtcPeers[transfer.peerId]?.rejectTransfer(transferId)
        transfers[transferId] = transfer.copy(status = "rejected")
        publish()
    }

    @Synchronized
    private fun registerTransfer(peerId: String, offer: FileTransferOffer) {
        if (transfers.containsKey(offer.transferId)) return
        transfers[offer.transferId] = TransferSnapshot(
            transferId = offer.transferId,
            peerId = peerId,
            fileName = offer.fileName,
            size = offer.size,
            mimeType = offer.mimeType,
            sha256 = offer.sha256
        )
        publish()
    }

    @Synchronized
    private fun updateTransfer(peerId: String, update: FileTransferProgress) {
        val current = transfers[update.transferId] ?: return
        if (current.peerId != peerId) return
        transfers[update.transferId] = current.copy(
            bytesReceived = update.bytesReceived,
            status = update.status,
            savedTo = update.savedTo,
            error = update.error
        )
        publish()
    }

    private fun expired() = System.currentTimeMillis() > expiresAt

    @Synchronized
    private fun registerPeer(request: PeerRequest): PeerState {
        val previous = peers[request.peerId]
        val peer = previous ?: PeerState(
            peerId = request.peerId,
            deviceName = request.deviceName.filter { it.isLetterOrDigit() || it in " ._-" }.take(80).ifBlank { "Nearby browser" },
            approved = false
        )
        peers[request.peerId] = peer
        publish()
        return peer
    }

    private fun publish() {
        mutableSnapshot.value = HostSnapshot(
            sessionId = sessionId,
            pairingCode = pairingCode,
            expiresAtEpochMs = expiresAt,
            address = localAddress(),
            peers = peers.values.sortedBy { it.deviceName },
            transfers = transfers.values.sortedBy { it.fileName }
        )
    }
}
