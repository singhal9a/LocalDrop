import { sha256 } from "@noble/hashes/sha256";
import type { VerifiedLocalDropChannel } from "./webrtcPeer";

export const MAX_TRANSFER_BYTES = 1024 * 1024 * 1024;
const CHUNK_BYTES = 48 * 1024;
const HIGH_WATER_BYTES = 1024 * 1024;

export type TransferProgress = {
  fileName: string;
  sentBytes: number;
  totalBytes: number;
  phase: "hashing" | "waiting-approval" | "sending" | "verifying" | "completed";
};

type TransferControl = { type?: string; transferId?: string; reason?: string; savedTo?: string };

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

function waitForControl(channel: VerifiedLocalDropChannel, transferId: string, types: string[], timeoutMs: number): Promise<TransferControl> {
  return new Promise((resolve, reject) => {
    let timeout = 0;
    const unsubscribe = channel.onMessage(data => {
      if (typeof data !== "string") return;
      let message: TransferControl;
      try { message = JSON.parse(data) as TransferControl; } catch { return; }
      if (message.transferId !== transferId || !message.type || !types.includes(message.type)) return;
      cleanup();
      resolve(message);
    });
    const cleanup = () => { window.clearTimeout(timeout); unsubscribe(); };
    timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Timed out waiting for the Android phone to respond."));
    }, timeoutMs);
  });
}

const pause = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));

/** Send one file; the phone must approve its metadata before any bytes are sent. */
export async function sendFileToAndroid(
  channel: VerifiedLocalDropChannel,
  file: File,
  onProgress: (progress: TransferProgress) => void,
): Promise<string> {
  if (file.size > MAX_TRANSFER_BYTES) throw new Error("This preview supports files up to 1 GB.");
  await channel.waitUntilOpen();
  const transferId = crypto.randomUUID();
  onProgress({ fileName: file.name, sentBytes: 0, totalBytes: file.size, phase: "hashing" });
  const digest = await hashFile(file);

  const decision = waitForControl(channel, transferId, ["transfer-accepted", "transfer-rejected", "transfer-failed"], 120_000);
  channel.send(JSON.stringify({
    type: "transfer-offer",
    transferId,
    fileName: file.name,
    size: file.size,
    mimeType: file.type || "application/octet-stream",
    sha256: digest,
  }));
  onProgress({ fileName: file.name, sentBytes: 0, totalBytes: file.size, phase: "waiting-approval" });
  const response = await decision;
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
    const resultPromise = waitForControl(channel, transferId, ["transfer-result", "transfer-failed"], 30 * 60_000);
    channel.send(JSON.stringify({ type: "transfer-finish", transferId }));
    const result = await resultPromise;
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
