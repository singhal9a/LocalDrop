package app.localdrop

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put
import livekit.org.webrtc.DataChannel
import livekit.org.webrtc.MediaConstraints
import livekit.org.webrtc.PeerConnection
import livekit.org.webrtc.PeerConnectionFactory
import livekit.org.webrtc.SdpObserver
import livekit.org.webrtc.SessionDescription
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.Executors
import kotlin.coroutines.resume

data class FileTransferOffer(val transferId: String, val fileName: String, val size: Long, val mimeType: String, val sha256: String)
data class FileTransferProgress(
    val transferId: String,
    val bytesReceived: Long,
    val status: String,
    val savedTo: String? = null,
    val error: String? = null
)

/** LAN-only Android WebRTC answerer and bounded, receiver-approved file sink. */
class WebRtcHostPeer private constructor(
    val peerConnection: PeerConnection,
    private val context: Context,
    private val onTransferOffer: (FileTransferOffer) -> Unit,
    private val onTransferUpdate: (FileTransferProgress) -> Unit
) {
    companion object {
        private const val ICE_TIMEOUT_MS = 15_000L
        private const val TRANSFER_PROTOCOL_VERSION = 1
            private const val MAX_FILE_BYTES = 1L * 1024L * 1024L * 1024L
        private const val MAX_CHUNK_BYTES = 64 * 1024
        private const val DATA_CHANNEL_LABEL = "localdrop-v1"
        private const val TRANSFER_PROTOCOL_VERSION = 1
        @Volatile private var factory: PeerConnectionFactory? = null

        private fun factory(context: Context): PeerConnectionFactory {
            factory?.let { return it }
            return synchronized(this) {
                factory?.let { return@synchronized it }
                PeerConnectionFactory.initialize(
                    PeerConnectionFactory.InitializationOptions.builder(context).createInitializationOptions()
                )
                PeerConnectionFactory.builder().createPeerConnectionFactory().also { factory = it }
            }
        }

        suspend fun answer(
            context: Context,
            offerSdp: String,
            onTransferOffer: (FileTransferOffer) -> Unit,
            onTransferUpdate: (FileTransferProgress) -> Unit
        ): Pair<WebRtcHostPeer, String> {
            val iceComplete = CompletableDeferred<Unit>()
            lateinit var hostPeer: WebRtcHostPeer
            val observer = object : PeerConnection.Observer {
                override fun onSignalingChange(state: PeerConnection.SignalingState) {}
                override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) {}
                override fun onIceConnectionReceivingChange(receiving: Boolean) {}
                override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) {
                    if (state == PeerConnection.IceGatheringState.COMPLETE) iceComplete.complete(Unit)
                }
                override fun onIceCandidate(candidate: livekit.org.webrtc.IceCandidate?) {}
                override fun onIceCandidatesRemoved(candidates: Array<out livekit.org.webrtc.IceCandidate>?) {}
                override fun onAddStream(stream: livekit.org.webrtc.MediaStream?) {}
                override fun onRemoveStream(stream: livekit.org.webrtc.MediaStream?) {}
                override fun onDataChannel(channel: DataChannel?) {
                    if (channel == null) return
                    if (channel.label() == DATA_CHANNEL_LABEL) {
                        hostPeer.attachDataChannel(channel)
                    } else {
                        channel.close()
                    }
                }
                override fun onRenegotiationNeeded() {}
                override fun onAddTrack(receiver: livekit.org.webrtc.RtpReceiver?, streams: Array<out livekit.org.webrtc.MediaStream>?) {}
            }
            val pc = factory(context).createPeerConnection(PeerConnection.RTCConfiguration(emptyList()), observer)
                ?: throw IllegalStateException("Could not create the Android peer connection.")
            hostPeer = WebRtcHostPeer(pc, context.applicationContext, onTransferOffer, onTransferUpdate)
            try {
                awaitSdp { pc.setRemoteDescription(it, SessionDescription(SessionDescription.Type.OFFER, offerSdp)) }
                val answer = createAnswer(pc)
                awaitSdp { pc.setLocalDescription(it, answer) }
                withTimeout(ICE_TIMEOUT_MS) { iceComplete.await() }
                val answerSdp = pc.localDescription?.description ?: error("Android did not produce an SDP answer.")
                return hostPeer to answerSdp
            } catch (error: Throwable) {
                hostPeer.close()
                throw error
            }
        }

        private suspend fun createAnswer(pc: PeerConnection): SessionDescription =
            kotlinx.coroutines.suspendCancellableCoroutine { continuation ->
                pc.createAnswer(object : SdpObserver {
                    override fun onCreateSuccess(description: SessionDescription?) {
                        if (description != null) continuation.resume(description)
                        else continuation.resumeWith(Result.failure(IllegalStateException("Empty SDP answer.")))
                    }
                    override fun onSetSuccess() {}
                    override fun onCreateFailure(error: String?) {
                        continuation.resumeWith(Result.failure(IllegalStateException(error ?: "Could not create SDP answer.")))
                    }
                    override fun onSetFailure(error: String?) {}
                }, MediaConstraints())
            }

        private suspend fun awaitSdp(set: (SdpObserver) -> Unit) =
            kotlinx.coroutines.suspendCancellableCoroutine<Unit> { continuation ->
                set(object : SdpObserver {
                    override fun onCreateSuccess(description: SessionDescription?) {}
                    override fun onSetSuccess() { continuation.resume(Unit) }
                    override fun onCreateFailure(error: String?) {}
                    override fun onSetFailure(error: String?) {
                        continuation.resumeWith(Result.failure(IllegalStateException(error ?: "Could not apply SDP.")))
                    }
                })
            }
    }

    private data class ActiveReceive(
        val offer: FileTransferOffer,
        val tempFile: File,
        val output: FileOutputStream,
        val digest: MessageDigest,
        var received: Long = 0L
    )

    private val worker = Executors.newSingleThreadExecutor()
    @Volatile private var dataChannel: DataChannel? = null
    private var pendingOffer: FileTransferOffer? = null
    private var activeReceive: ActiveReceive? = null

    fun attachDataChannel(channel: DataChannel) {
        dataChannel = channel
        channel.registerObserver(object : DataChannel.Observer {
            override fun onBufferedAmountChange(previousAmount: Long) {}
            override fun onStateChange() {
                if (channel.state() == DataChannel.State.CLOSED) {
                    runCatching {
                        worker.execute {
                            pendingOffer?.let { offer ->
                                pendingOffer = null
                                onTransferUpdate(FileTransferProgress(
                                    offer.transferId, 0, "failed",
                                    error = "The direct connection closed before the file was accepted."
                                ))
                            }
                            failActive("The direct connection closed during the transfer.")
                        }
                    }
                }
            }
            override fun onMessage(buffer: DataChannel.Buffer?) {
                if (buffer == null) return
                val binary = buffer.binary
                val source = buffer.data
                val bytes = ByteArray(source.remaining())
                source.get(bytes)
                worker.execute {
                    if (binary) handleChunk(bytes) else handleControl(String(bytes, StandardCharsets.UTF_8))
                }
            }
        })
    }

    fun acceptTransfer(transferId: String) {
        worker.execute {
            val offer = pendingOffer?.takeIf { it.transferId == transferId } ?: return@execute
            if (activeReceive != null) {
                sendControl("transfer-failed", transferId, reason = "Another transfer is already active.")
                return@execute
            }
            if (dataChannel?.state() != DataChannel.State.OPEN) {
                pendingOffer = null
                onTransferUpdate(FileTransferProgress(
                    transferId, 0, "failed",
                    error = "The direct connection is no longer open. Reconnect and try again."
                ))
                return@execute
            }
            if (context.cacheDir.usableSpace < offer.size + (2L * 1024L * 1024L)) {
                sendControl("transfer-failed", transferId, reason = "Not enough temporary storage on this phone.")
                pendingOffer = null
                onTransferUpdate(FileTransferProgress(transferId, 0, "failed", error = "Not enough temporary storage."))
                return@execute
            }
            try {
                val temp = File.createTempFile("localdrop-", ".part", context.cacheDir)
                val output = FileOutputStream(temp)
                activeReceive = ActiveReceive(offer, temp, output, MessageDigest.getInstance("SHA-256"))
                if (!sendControl("transfer-accepted", transferId)) {
                    activeReceive = null
                    runCatching { output.close() }
                    temp.delete()
                    pendingOffer = null
                    onTransferUpdate(FileTransferProgress(
                        transferId, 0, "failed",
                        error = "Could not acknowledge the file acceptance to the computer."
                    ))
                    return@execute
                }
                pendingOffer = null
                onTransferUpdate(FileTransferProgress(transferId, 0, "receiving"))
            } catch (error: Throwable) {
                pendingOffer = null
                sendControl("transfer-failed", transferId, reason = "Could not prepare local storage.")
                onTransferUpdate(FileTransferProgress(transferId, 0, "failed", error = "Could not prepare local storage."))
            }
        }
    }

    fun rejectTransfer(transferId: String) {
        worker.execute {
            if (pendingOffer?.transferId != transferId) return@execute
            pendingOffer = null
            sendControl("transfer-rejected", transferId)
        }
    }

    private fun handleControl(message: String) {
        val obj = runCatching { Json.parseToJsonElement(message).jsonObject }.getOrNull() ?: return
        val type = obj["type"]?.jsonPrimitive?.contentOrNull ?: return
        if (type == "sender-hello") {
            val protocolVersion = obj["protocolVersion"]?.jsonPrimitive?.intOrNull
            if (protocolVersion != TRANSFER_PROTOCOL_VERSION) {
                sendControl("protocol-error", reason = "Unsupported file-transfer protocol version.")
            } else {
                sendControl("receiver-ready", protocolVersion = TRANSFER_PROTOCOL_VERSION)
            }
            return
        }
        val transferId = obj["transferId"]?.jsonPrimitive?.contentOrNull ?: return
        when (type) {
            "transfer-offer" -> {
                val fileName = obj["fileName"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val size = obj["size"]?.jsonPrimitive?.longOrNull ?: -1L
                val mimeType = obj["mimeType"]?.jsonPrimitive?.contentOrNull ?: "application/octet-stream"
                val sha256 = obj["sha256"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val cleanName = safeFileName(fileName)
                val offer = FileTransferOffer(transferId, cleanName, size, mimeType.take(120), sha256.lowercase())
                if (!transferId.matches(Regex("^[A-Za-z0-9-]{8,80}$")) ||
                    size !in 0..MAX_FILE_BYTES ||
                    !sha256.matches(Regex("^[0-9a-fA-F]{64}$")) ||
                    cleanName.isBlank() || pendingOffer != null || activeReceive != null) {
                    sendControl("transfer-rejected", transferId, reason = "Invalid file offer or another transfer is active.")
                    return
                }
                pendingOffer = offer
                onTransferOffer(offer)
                if (!sendControl("transfer-offer-received", transferId)) {
                    pendingOffer = null
                    onTransferUpdate(FileTransferProgress(
                        transferId, 0, "failed",
                        error = "Android received the offer but could not acknowledge it to the computer."
                    ))
                }
            }
            "transfer-finish" -> finishTransfer(transferId)
            "transfer-cancel" -> cancelTransfer(transferId)
        }
    }

    private fun handleChunk(bytes: ByteArray) {
        val active = activeReceive ?: return
        if (bytes.isEmpty() || bytes.size > MAX_CHUNK_BYTES) {
            failActive("The sender used an invalid file chunk size.")
            return
        }
        if (active.received + bytes.size > active.offer.size) {
            failActive("Received more data than the sender declared.")
            return
        }
        try {
            active.output.write(bytes)
            active.digest.update(bytes)
            active.received += bytes.size
            if (active.received == active.offer.size || active.received % (1024L * 1024L) < bytes.size) {
                onTransferUpdate(FileTransferProgress(active.offer.transferId, active.received, "receiving"))
            }
        } catch (error: Throwable) {
            failActive("Could not write incoming file data.")
        }
    }

    private fun finishTransfer(transferId: String) {
        val active = activeReceive ?: return
        if (active.offer.transferId != transferId) return
        try {
            active.output.flush()
            active.output.fd.sync()
            active.output.close()
            val actualHash = active.digest.digest().joinToString("") { "%02x".format(it) }
            if (active.received != active.offer.size) {
                failActive("File size did not match the sender's declaration.", closeOutput = false)
                return
            }
            if (!actualHash.equals(active.offer.sha256, ignoreCase = true)) {
                failActive("SHA-256 verification failed. The file was discarded.", closeOutput = false)
                return
            }
            val savedTo = saveVerifiedFile(active.tempFile, active.offer.fileName, active.offer.mimeType)
            active.tempFile.delete()
            activeReceive = null
            sendControl("transfer-result", transferId, savedTo = savedTo)
            onTransferUpdate(FileTransferProgress(transferId, active.received, "completed", savedTo = savedTo))
        } catch (error: Throwable) {
            failActive("Could not finalize the received file.", closeOutput = false)
        }
    }

    private fun cancelTransfer(transferId: String) {
        val active = activeReceive ?: return
        if (active.offer.transferId != transferId) return
        failActive("Transfer cancelled by the sender.", status = "cancelled")
    }

    private fun failActive(message: String, status: String = "failed", closeOutput: Boolean = true) {
        val active = activeReceive ?: return
        activeReceive = null
        if (closeOutput) runCatching { active.output.close() }
        active.tempFile.delete()
        sendControl("transfer-failed", active.offer.transferId, reason = message)
        onTransferUpdate(FileTransferProgress(active.offer.transferId, active.received, status, error = message))
    }

    private fun saveVerifiedFile(source: File, originalName: String, mimeType: String): String {
        val name = safeFileName(originalName)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, mimeType.ifBlank { "application/octet-stream" })
                put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/LocalDrop")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: error("Android could not create the Downloads entry.")
            try {
                context.contentResolver.openOutputStream(uri, "w")?.use { output ->
                    source.inputStream().use { input -> input.copyTo(output) }
                } ?: error("Android could not open the Downloads entry.")
                val ready = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
                context.contentResolver.update(uri, ready, null, null)
                return "Downloads/LocalDrop/$name"
            } catch (error: Throwable) {
                context.contentResolver.delete(uri, null, null)
                throw error
            }
        }
        val folder = File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "LocalDrop")
        if (!folder.exists() && !folder.mkdirs()) error("Could not create the LocalDrop download folder.")
        val destination = File(folder, name)
        source.copyTo(destination, overwrite = false)
        return destination.absolutePath
    }

    private fun safeFileName(name: String): String = name
        .substringAfterLast('/')
        .substringAfterLast('\\')
        .replace(Regex("[\\p{Cntrl}]"), "_")
        .take(160)
        .trim()
        .ifBlank { "received-file" }

    private fun sendControl(
        type: String,
        transferId: String? = null,
        reason: String? = null,
        savedTo: String? = null,
        protocolVersion: Int? = null
    ): Boolean {
        val channel = dataChannel ?: return false
        if (channel.state() != DataChannel.State.OPEN) return false
        val payload = buildJsonObject {
            put("type", type)
            transferId?.let { put("transferId", it) }
            reason?.let { put("reason", it) }
            savedTo?.let { put("savedTo", it) }
            protocolVersion?.let { put("protocolVersion", it) }
        }.toString().toByteArray(StandardCharsets.UTF_8)
        return runCatching { channel.send(DataChannel.Buffer(ByteBuffer.wrap(payload), false)) }
            .getOrDefault(false)
    }

    fun close() {
        worker.execute {
            activeReceive?.let {
                runCatching { it.output.close() }
                it.tempFile.delete()
            }
            activeReceive = null
            pendingOffer = null
        }
        worker.shutdown()
        dataChannel?.close()
        peerConnection.close()
        peerConnection.dispose()
    }
}
