package app.localdrop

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
data class PeerState(val peerId: String, val deviceName: String, val approved: Boolean)

@Serializable
data class HostSnapshot(
    val sessionId: String,
    val pairingCode: String,
    val expiresAtEpochMs: Long,
    val address: String,
    val peers: List<PeerState>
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
    private val mutableSnapshot = MutableStateFlow<HostSnapshot?>(null)
    val snapshot: StateFlow<HostSnapshot?> = mutableSnapshot

    @Synchronized
    fun start() {
        if (engine != null) return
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
                get("/api/v1/session") {
                    if (expired()) {
                        call.respond(HttpStatusCode.Gone, mapOf("error" to "SESSION_EXPIRED"))
                    } else {
                        call.respond(mapOf("sessionId" to sessionId, "expiresAtEpochMs" to expiresAt))
                    }
                }
                post("/api/v1/session/{id}/pair") {
                    if (expired() || call.parameters["id"] != sessionId) {
                        call.respond(HttpStatusCode.Gone, mapOf("error" to "SESSION_UNAVAILABLE"))
                        return@post
                    }
                    val remote = call.request.origin.remoteHost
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
                    val previous = peers[request.peerId]
                    val peer = previous ?: PeerState(
                        peerId = request.peerId,
                        deviceName = request.deviceName.filter { it.isLetterOrDigit() || it in " ._-" }.take(80),
                        approved = false
                    )
                    peers[request.peerId] = peer
                    publish()
                    call.respond(mapOf("status" to if (peer.approved) "approved" else "pending", "peerId" to peer.peerId))
                }
                post("/api/v1/session/{id}/peers/{peerId}/approve") {
                    if (call.parameters["id"] != sessionId || expired()) {
                        call.respond(HttpStatusCode.Gone, mapOf("error" to "SESSION_UNAVAILABLE"))
                        return@post
                    }
                    val id = call.parameters["peerId"] ?: ""
                    val peer = peers[id]
                    if (peer == null) {
                        call.respond(HttpStatusCode.NotFound, mapOf("error" to "PEER_NOT_FOUND"))
                    } else {
                        peers[id] = peer.copy(approved = true)
                        publish()
                        call.respond(mapOf("status" to "approved", "peerId" to id))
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
    }

    fun localAddress(): String = runCatching {
        NetworkInterface.getNetworkInterfaces().toList()
            .filter { it.isUp && !it.isLoopback }
            .flatMap { it.inetAddresses.toList() }
            .filterIsInstance<Inet4Address>()
            .firstOrNull { !it.isLoopbackAddress && it.hostAddress.startsWith("192.168.") ||
                !it.isLoopbackAddress && it.hostAddress.startsWith("10.") ||
                !it.isLoopbackAddress && it.hostAddress.startsWith("172.") }
            ?.hostAddress ?: "Find your phone's Wi-Fi IP"
    }.getOrDefault("Find your phone's Wi-Fi IP")

    @Synchronized
    fun approve(peerId: String) {
        peers[peerId]?.let { peers[peerId] = it.copy(approved = true) }
        publish()
    }

    private fun expired() = System.currentTimeMillis() > expiresAt

    private fun publish() {
        mutableSnapshot.value = HostSnapshot(
            sessionId = sessionId,
            pairingCode = pairingCode,
            expiresAtEpochMs = expiresAt,
            address = localAddress(),
            peers = peers.values.sortedBy { it.deviceName }
        )
    }
}
