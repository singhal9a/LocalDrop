import {
  createSessionNonce,
  deriveWebRtcSafetyNumber,
  type WebRtcIdentityTranscript,
} from "./webrtcIdentity";

const ICE_GATHERING_TIMEOUT_MS = 12_000;
const DATA_CHANNEL_LABEL = "localdrop-v1";

async function waitForIceGatheringComplete(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return;

  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Timed out gathering LAN ICE candidates."));
    }, ICE_GATHERING_TIMEOUT_MS);

    const onStateChange = () => {
      if (pc.iceGatheringState === "complete") {
        cleanup();
        resolve();
      }
    };

    const cleanup = () => {
      window.clearTimeout(timeout);
      pc.removeEventListener("icegatheringstatechange", onStateChange);
    };

    pc.addEventListener("icegatheringstatechange", onStateChange);
    onStateChange();
  });
}

function createLanPeerConnection(): RTCPeerConnection {
  if (typeof RTCPeerConnection === "undefined") {
    throw new Error("This browser does not support WebRTC.");
  }

  // Intentionally no STUN/TURN configuration: the prototype is LAN-only.
  return new RTCPeerConnection({ iceServers: [], iceTransportPolicy: "all" });
}

export class VerifiedLocalDropChannel {
  private verified = false;

  constructor(
    private readonly channel: RTCDataChannel,
    readonly safetyNumber: string,
    private readonly onIdentityFailure: () => void,
  ) {
    channel.binaryType = "arraybuffer";
  }

  /**
   * Call only after a person has compared the full number on both devices.
   * A mismatch closes the channel and must abort the session.
   */
  confirmPeerSafetyNumber(numberShownOnOtherDevice: string): void {
    const entered = numberShownOnOtherDevice.replace(/\\s/g, "");
    const expected = this.safetyNumber.replace(/\\s/g, "");

    if (!/^\\d{8}$/.test(entered) || entered !== expected) {
      this.onIdentityFailure();
      throw new Error("Safety number mismatch. The peer connection was closed.");
    }

    this.verified = true;
  }

  send(data: string | Blob | ArrayBuffer | ArrayBufferView): void {
    if (!this.verified) {
      throw new Error("Compare and confirm the safety number before sending data.");
    }
    if (this.channel.readyState !== "open") {
      throw new Error("The peer data channel is not open.");
    }
    this.channel.send(data);
  }

  onMessage(handler: (data: string | ArrayBuffer) => void): () => void {
    const listener = (event: MessageEvent<unknown>) => {
      if (!this.verified) return;
      if (typeof event.data === "string" || event.data instanceof ArrayBuffer) {
        handler(event.data);
      }
    };
    this.channel.addEventListener("message", listener);
    return () => this.channel.removeEventListener("message", listener);
  }

  close(): void {
    this.onIdentityFailure();
  }
}

export type LocalDropOffer = {
  peerConnection: RTCPeerConnection;
  dataChannel: RTCDataChannel;
  sessionNonce: string;
  initiatorPeerId: string;
  responderPeerId: string;
  offerSdp: string;
  acceptAnswer(answerSdp: string): Promise<VerifiedLocalDropChannel>;
  close(): void;
};

export async function createLocalDropOffer(
  initiatorPeerId: string,
  responderPeerId: string,
  sessionNonce = createSessionNonce(),
): Promise<LocalDropOffer> {
  const peerConnection = createLanPeerConnection();
  const dataChannel = peerConnection.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true });

  try {
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    await waitForIceGatheringComplete(peerConnection);

    const offerSdp = peerConnection.localDescription?.sdp;
    if (!offerSdp) throw new Error("Browser did not produce an SDP offer.");

    return {
      peerConnection,
      dataChannel,
      sessionNonce,
      initiatorPeerId,
      responderPeerId,
      offerSdp,
      async acceptAnswer(answerSdp: string) {
        await peerConnection.setRemoteDescription({ type: "answer", sdp: answerSdp });
        const transcript: WebRtcIdentityTranscript = {
          sessionNonce,
          initiatorPeerId,
          responderPeerId,
          offerSdp,
          answerSdp,
        };
        const safetyNumber = await deriveWebRtcSafetyNumber(transcript);
        return new VerifiedLocalDropChannel(dataChannel, safetyNumber, () => peerConnection.close());
      },
      close() {
        peerConnection.close();
      },
    };
  } catch (error) {
    peerConnection.close();
    throw error;
  }
}

export type LocalDropAnswer = {
  peerConnection: RTCPeerConnection;
  dataChannel: Promise<VerifiedLocalDropChannel>;
  answerSdp: string;
  safetyNumber: string;
  close(): void;
};

export async function acceptLocalDropOffer(
  offerSdp: string,
  sessionNonce: string,
  initiatorPeerId: string,
  responderPeerId: string,
): Promise<LocalDropAnswer> {
  const peerConnection = createLanPeerConnection();
  let resolveChannel!: (channel: RTCDataChannel) => void;
  const rawChannel = new Promise<RTCDataChannel>((resolve) => {
    resolveChannel = resolve;
  });
  peerConnection.addEventListener("datachannel", (event) => {
    const channelEvent = event as RTCDataChannelEvent;
    if (channelEvent.channel.label !== DATA_CHANNEL_LABEL) {
      channelEvent.channel.close();
      return;
    }
    resolveChannel(channelEvent.channel);
  });

  try {
    await peerConnection.setRemoteDescription({ type: "offer", sdp: offerSdp });
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    await waitForIceGatheringComplete(peerConnection);

    const answerSdp = peerConnection.localDescription?.sdp;
    if (!answerSdp) throw new Error("Browser did not produce an SDP answer.");

    const transcript: WebRtcIdentityTranscript = {
      sessionNonce,
      initiatorPeerId,
      responderPeerId,
      offerSdp,
      answerSdp,
    };
    const safetyNumber = await deriveWebRtcSafetyNumber(transcript);
    const dataChannel = rawChannel.then(
      (channel) => new VerifiedLocalDropChannel(channel, safetyNumber, () => peerConnection.close()),
    );

    return {
      peerConnection,
      dataChannel,
      answerSdp,
      safetyNumber,
      close() {
        peerConnection.close();
      },
    };
  } catch (error) {
    peerConnection.close();
    throw error;
  }
}
