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
    const entered = numberShownOnOtherDevice.replace(/\s/g, "");
    const expected = this.safetyNumber.replace(/\s/g, "");

    if (!/^\d{8}$/.test(entered) || entered !== expected) {
      this.onIdentityFailure();
      throw new Error("Safety number mismatch. The peer connection was closed.");
    }

    this.verified = true;
  }

  get bufferedAmount(): number {
    return this.channel.bufferedAmount;
  }

  async waitUntilOpen(timeoutMs = 30_000): Promise<void> {
    if (this.channel.readyState === "open") return;
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error("Timed out waiting for the direct file channel."));
      }, timeoutMs);
      const onOpen = () => { cleanup(); resolve(); };
      const onClose = () => { cleanup(); reject(new Error("The direct file channel closed.")); };
      const cleanup = () => {
        window.clearTimeout(timeout);
        this.channel.removeEventListener("open", onOpen);
        this.channel.removeEventListener("close", onClose);
      };
      this.channel.addEventListener("open", onOpen, { once: true });
      this.channel.addEventListener("close", onClose, { once: true });
      if (this.channel.readyState === "open") onOpen();
      else if (this.channel.readyState === "closed") onClose();
    });
  }

  send(data: string | Blob | ArrayBuffer | ArrayBufferView): void {
    if (!this.verified) {
      throw new Error("Compare and confirm the safety number before sending data.");
    }
    if (this.channel.readyState !== "open") {
      throw new Error("The peer data channel is not open.");
    }
    if (typeof data === "string") {
      this.channel.send(data);
      return;
    }
    if (data instanceof Blob) {
      this.channel.send(data);
      return;
    }
    if (data instanceof ArrayBuffer) {
      this.channel.send(data);
      return;
    }
    const copy = new Uint8Array(data.byteLength);
    copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    this.channel.send(copy.buffer);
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

  onClose(handler: () => void): () => void {
    this.channel.addEventListener("close", handler);
    return () => this.channel.removeEventListener("close", handler);
  }

  close(): void {
    this.onIdentityFailure();
  }
}

export type LocalDropOffer = {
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
      sessionNonce,
      initiatorPeerId,
      responderPeerId,
      offerSdp,
      async acceptAnswer(answerSdp: string) {
        try {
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
        } catch (error) {
          peerConnection.close();
          throw error;
        }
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
  let rejectChannel!: (reason: Error) => void;
  let channelSettled = false;
  let channelTimeout: number | undefined;
  const rawChannel = new Promise<RTCDataChannel>((resolve, reject) => {
    resolveChannel = (channel) => {
      if (channelSettled) {
        channel.close();
        return;
      }
      channelSettled = true;
      if (channelTimeout !== undefined) window.clearTimeout(channelTimeout);
      peerConnection.removeEventListener("connectionstatechange", onConnectionStateChange);
      resolve(channel);
    };
    rejectChannel = (reason) => {
      if (channelSettled) return;
      channelSettled = true;
      if (channelTimeout !== undefined) window.clearTimeout(channelTimeout);
      peerConnection.removeEventListener("connectionstatechange", onConnectionStateChange);
      reject(reason);
    };
  });
  const onConnectionStateChange = () => {
    if (peerConnection.connectionState === "failed" || peerConnection.connectionState === "closed") {
      rejectChannel(new Error("The peer connection closed before its DataChannel was created."));
    }
  };
  peerConnection.addEventListener("connectionstatechange", onConnectionStateChange);
  channelTimeout = window.setTimeout(() => {
    rejectChannel(new Error("Timed out waiting for the peer DataChannel."));
    peerConnection.close();
  }, 30_000);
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
