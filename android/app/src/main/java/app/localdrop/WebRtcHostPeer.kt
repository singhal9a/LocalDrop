package app.localdrop

import android.content.Context
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeout
import livekit.org.webrtc.DataChannel
import livekit.org.webrtc.MediaConstraints
import livekit.org.webrtc.PeerConnection
import livekit.org.webrtc.PeerConnectionFactory
import livekit.org.webrtc.SdpObserver
import livekit.org.webrtc.SessionDescription
import kotlin.coroutines.resume

/** LAN-only Android WebRTC answerer. No STUN/TURN servers are configured. */
class WebRtcHostPeer private constructor(val peerConnection: PeerConnection) {
    companion object {
        private const val ICE_TIMEOUT_MS = 15_000L
        @Volatile private var factory: PeerConnectionFactory? = null

        private fun factory(context: Context): PeerConnectionFactory {
            factory?.let { return it }
            return synchronized(this) {
                factory?.let { return@synchronized it }
                PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(context).createInitializationOptions())
                PeerConnectionFactory.builder().createPeerConnectionFactory().also { factory = it }
            }
        }

        suspend fun answer(context: Context, offerSdp: String): Pair<WebRtcHostPeer, String> {
            val iceComplete = CompletableDeferred<Unit>()
            val observer = object : PeerConnection.Observer {
                override fun onSignalingChange(state: PeerConnection.SignalingState) {}
                override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) {}
                override fun onIceConnectionReceivingChange(receiving: Boolean) {}
                override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) { if (state == PeerConnection.IceGatheringState.COMPLETE) iceComplete.complete(Unit) }
                override fun onIceCandidate(candidate: livekit.org.webrtc.IceCandidate?) {}
                override fun onIceCandidatesRemoved(candidates: Array<out livekit.org.webrtc.IceCandidate>?) {}
                override fun onAddStream(stream: livekit.org.webrtc.MediaStream?) {}
                override fun onRemoveStream(stream: livekit.org.webrtc.MediaStream?) {}
                override fun onDataChannel(channel: DataChannel?) { channel?.registerObserver(object : DataChannel.Observer {
                    override fun onBufferedAmountChange(previousAmount: Long) {}
                    override fun onStateChange() {}
                    override fun onMessage(buffer: DataChannel.Buffer?) {}
                }) }
                override fun onRenegotiationNeeded() {}
                override fun onAddTrack(receiver: livekit.org.webrtc.RtpReceiver?, streams: Array<out livekit.org.webrtc.MediaStream>?) {}
            }
            val config = PeerConnection.RTCConfiguration(emptyList())
            val pc = factory(context).createPeerConnection(config, observer)
                ?: throw IllegalStateException("Could not create the Android peer connection.")
            val hostPeer = WebRtcHostPeer(pc)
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

        private suspend fun createAnswer(pc: PeerConnection): SessionDescription = kotlinx.coroutines.suspendCancellableCoroutine { continuation ->
            pc.createAnswer(object : SdpObserver {
                override fun onCreateSuccess(description: SessionDescription?) { if (description != null) continuation.resume(description) else continuation.resumeWith(Result.failure(IllegalStateException("Empty SDP answer."))) }
                override fun onSetSuccess() {}
                override fun onCreateFailure(error: String?) { continuation.resumeWith(Result.failure(IllegalStateException(error ?: "Could not create SDP answer."))) }
                override fun onSetFailure(error: String?) {}
            }, MediaConstraints())
        }

        private suspend fun awaitSdp(set: (SdpObserver) -> Unit) = kotlinx.coroutines.suspendCancellableCoroutine<Unit> { continuation ->
            set(object : SdpObserver {
                override fun onCreateSuccess(description: SessionDescription?) {}
                override fun onSetSuccess() { continuation.resume(Unit) }
                override fun onCreateFailure(error: String?) {}
                override fun onSetFailure(error: String?) { continuation.resumeWith(Result.failure(IllegalStateException(error ?: "Could not apply SDP."))) }
            })
        }
    }

    fun close() { peerConnection.close(); peerConnection.dispose() }
}
