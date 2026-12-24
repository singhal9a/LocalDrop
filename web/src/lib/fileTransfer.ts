import { sha256 } from "@noble/hashes/sha256";
import type { VerifiedLocalDropChannel } from "./webrtcPeer";

export const MAX_TRANSFER_BYTES = 1024 * 1024 * 1024;
export const TRANSFER_PROTOCOL_VERSION = 1;
const CHUNK_BYTES = 48 * 1024;
const HIGH_WATER_BYTES = 1024 * 1024;

export type TransferProgress = {
  fileName: string;
  sentBytes: number;
  totalBytes: number;
  phase: "connecting" | "hashing" | "waiting-approval" | "sending" | "verifying" | "completed";
};

type TransferControl = {
  type?: string;
  transferId?: string;
  protocolVersion?: number;
  reason?: string;
  savedTo?: string;
};

type ControlWaiter = { promise: Promise<TransferControl>; cancel(reason: Error): void };

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashFile(file: File): Promise<string> {
  const hash = sha256.create();
  const block = 1024 * 1024;
  for (let offset = 0; offset < file.size; offset += block) {
    const data = await file.slice(offset, Math.min(file.size, offset + block)).arrayBuffer();
    hash.update(new Uint8Array(data));
  }
  return toHex(hash.digest());
}

function waitForControl(
  channel: VerifiedLocalDropChannel,
  transferId: string | null,
  types: string[],
  timeoutMs: number,
): ControlWaiter {
  let unsubscribe = () => {};
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  let resolvePromise!: (message: TransferControl) => void;
  let rejectPromise!: (error: Error) => void;

  const promise = new Promise<TransferControl>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  let unsubscribeClose = () => {};
  const cleanup = () => {
    clearTimeout(timeout);
    unsubscribe();
    unsubscribeClose();
  };
  const finish = (message: TransferControl) => {
    if (settled) return;
    settled = true;
    cleanup();
    resolvePromise(message);
  };
  const fail = (error: Error) => {
    if (settled) return;
    settled = true;
    cleanup();
    rejectPromise(error);
  };

  unsubscribe = channel.onMessage(data => {
    if (typeof data !== "string") return;
    let message: TransferControl;
    try { message = JSON.parse(data) as TransferControl; } catch { return; }
    if ((transferId !== null && message.transferId !== transferId) ||
        !message.type || !types.includes(message.type)) return;
    finish(message);
  });
  unsubscribeClose = channel.onClose(() => fail(new Error("The direct connection closed before Android responded.")));
  timeout = setTimeout(
    () => fail(new Error("Timed out waiting for the Android receiver.")),
    timeoutMs,
  );
  return { promise, cancel: fail };
}

function waitForTransferDecision(
  channel: VerifiedLocalDropChannel,
  transferId: string,
  onOfferReceived: () => void,
): ControlWaiter {
  let unsubscribe = () => {};
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  let resolvePromise!: (message: TransferControl) => void;
  let rejectPromise!: (error: Error) => void;
  const promise = new Promise<TransferControl>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  let unsubscribeClose = () => {};
  const cleanup = () => {
    clearTimeout(timeout);
    unsubscribe();
    unsubscribeClose();
  };
  const fail = (error: Error) => {
    if (settled) return;
    settled = true;
    cleanup();
    rejectPromise(error);
  };
  const finish = (message: TransferControl) => {
    if (settled) return;
    settled = true;
    cleanup();
    resolvePromise(message);
  };

  unsubscribe = channel.onMessage(data => {
    if (typeof data !== "string") return;
    let message: TransferControl;
    try { message = JSON.parse(data) as TransferControl; } catch { return; }
    if (message.transferId !== transferId || !message.type) return;
    if (message.type === "transfer-offer-received") {
      onOfferReceived();
      clearTimeout(timeout);
      timeout = setTimeout(
        () => fail(new Error("Android received the file offer but no one accepted it. Check the phone and try again.")),
        120_000,
      );
      return;
    }
    if (["transfer-accepted", "transfer-rejected", "transfer-failed"].includes(message.type)) {
      finish(message);
    }
  });

  unsubscribeClose = channel.onClose(() => fail(new Error("The direct connection closed before Android received the file offer.")));
  timeout = setTimeout(
    () => fail(new Error("Android did not acknowledge the file offer. The phone's receiver did not receive the request.")),
    15_000,
  );
  return { promise, cancel: fail };
}

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Send one file only after the Android DataChannel listener and receiver UI acknowledge readiness. */
export async function sendFileToAndroid(
  channel: VerifiedLocalDropChannel,
  file: File,
  onProgress: (progress: TransferProgress) => void,
): Promise<string> {
  if (file.size > MAX_TRANSFER_BYTES) throw new Error("This preview supports files up to 1 GB.");
  await channel.waitUntilOpen();

  onProgress({ fileName: file.name, sentBytes: 0, totalBytes: file.size, phase: "connecting" });
  const ready = waitForControl(channel, null, ["receiver-ready"], 12_000);
  try {
    channel.send(JSON.stringify({ type: "sender-hello", protocolVersion: TRANSFER_PROTOCOL_VERSION }));
  } catch (error) {
    ready.cancel(new Error("Could not start the Android receiver handshake."));
    await ready.promise.catch(() => undefined);
    throw error;
  }
  const readyMessage = await ready.promise;
  if (readyMessage.protocolVersion !== TRANSFER_PROTOCOL_VERSION) {
    throw new Error("The Android app uses an incompatible transfer protocol. Update LocalDrop on the phone.");
  }

  const transferId = crypto.randomUUID();
  onProgress({ fileName: file.name, sentBytes: 0, totalBytes: file.size, phase: "hashing" });
  const digest = await hashFile(file);

  const decision = waitForTransferDecision(channel, transferId, () => {
    onProgress({ fileName: file.name, sentBytes: 0, totalBytes: file.size, phase: "waiting-approval" });
  });
  try {
    channel.send(JSON.stringify({
      type: "transfer-offer",
      transferId,
      fileName: file.name,
      size: file.size,
      mimeType: file.type || "application/octet-stream",
      sha256: digest,
    }));
  } catch (error) {
    decision.cancel(new Error("Could not send the file offer to Android."));
    await decision.promise.catch(() => undefined);
    throw error;
  }
  const response = await decision.promise;
  if (response.type !== "transfer-accepted") {
    throw new Error(response.reason || "The Android phone did not accept this file.");
  }

  try {
    for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
      while (channel.bufferedAmount > HIGH_WATER_BYTES) await pause(15);
      const chunk = await file.slice(offset, Math.min(file.size, offset + CHUNK_BYTES)).arrayBuffer();
      channel.send(chunk);
      onProgress({
        fileName: file.name,
        sentBytes: Math.min(file.size, offset + chunk.byteLength),
        totalBytes: file.size,
        phase: "sending",
      });
    }
    while (channel.bufferedAmount > 0) await pause(20);
    onProgress({ fileName: file.name, sentBytes: file.size, totalBytes: file.size, phase: "verifying" });
    const resultWaiter = waitForControl(channel, transferId, ["transfer-result", "transfer-failed"], 30 * 60_000);
    try {
      channel.send(JSON.stringify({ type: "transfer-finish", transferId }));
    } catch (error) {
      resultWaiter.cancel(new Error("Could not finish the transfer with Android."));
      await resultWaiter.promise.catch(() => undefined);
      throw error;
    }
    const result = await resultWaiter.promise;
    if (result.type !== "transfer-result") {
      throw new Error(result.reason || "The phone could not verify the received file.");
    }
    onProgress({ fileName: file.name, sentBytes: file.size, totalBytes: file.size, phase: "completed" });
    return result.savedTo || "Downloads/LocalDrop";
  } catch (error) {
    try { channel.send(JSON.stringify({ type: "transfer-cancel", transferId })); } catch { /* peer may already be closed */ }
    throw error;
  }
}
