import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashFile, sendFileToAndroid } from "./fileTransfer";
import type { VerifiedLocalDropChannel } from "./webrtcPeer";

type MockDataChannel = {
  channel: VerifiedLocalDropChannel;
  sentControls: Array<Record<string, unknown>>;
  sentChunks: Uint8Array[];
  setOfferDecision(decision: "accept" | "reject"): void;
};

function mockDataChannel(): MockDataChannel {
  const listeners = new Set<(data: string | ArrayBuffer) => void>();
  const closeListeners = new Set<() => void>();
  const sentControls: Array<Record<string, unknown>> = [];
  const sentChunks: Uint8Array[] = [];
  const fileNames = new Map<string, string>();
  let offerDecision: "accept" | "reject" = "accept";
  const emit = (message: Record<string, unknown>) => {
    queueMicrotask(() => listeners.forEach(listener => listener(JSON.stringify(message))));
  };
  const channel = {
    bufferedAmount: 0,
    waitUntilOpen: vi.fn(async () => {}),
    send: vi.fn((data: string | Blob | ArrayBuffer | ArrayBufferView) => {
      if (typeof data === "string") {
        const message = JSON.parse(data) as Record<string, unknown>;
        sentControls.push(message);
        if (message.type === "sender-hello") {
          emit({ type: "receiver-ready", protocolVersion: 1 });
        } else if (message.type === "transfer-offer") {
          fileNames.set(String(message.transferId), String(message.fileName ?? "sample.txt"));
          emit({ type: "transfer-offer-received", transferId: message.transferId });
          if (offerDecision === "accept") emit({ type: "transfer-accepted", transferId: message.transferId });
          else emit({ type: "transfer-rejected", transferId: message.transferId, reason: "Rejected on Android." });
        } else if (message.type === "transfer-finish") {
          emit({ type: "transfer-result", transferId: message.transferId, savedTo: "Downloads/LocalDrop/" + (fileNames.get(String(message.transferId)) ?? "sample.txt") });
        }
      } else if (data instanceof ArrayBuffer) {
        sentChunks.push(new Uint8Array(data.slice(0)));
      } else if (data instanceof Blob) {
        throw new Error("Tests expect bounded ArrayBuffer chunks.");
      } else {
        sentChunks.push(new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));
      }
    }),
    onMessage: vi.fn((handler: (data: string | ArrayBuffer) => void) => {
      listeners.add(handler);
      return () => listeners.delete(handler);
    }),
    onClose: vi.fn((handler: () => void) => {
      closeListeners.add(handler);
      return () => closeListeners.delete(handler);
    }),
  } as unknown as VerifiedLocalDropChannel;
  return {
    channel,
    sentControls,
    sentChunks,
    setOfferDecision(decision) { offerDecision = decision; },
  };
}

describe("hashFile", () => {
  it("computes SHA-256 incrementally for a browser File", async () => {
    const file = new File(["abc"], "sample.txt", { type: "text/plain" });
    await expect(hashFile(file)).resolves.toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("handles empty files", async () => {
    const file = new File([], "empty.bin");
    await expect(hashFile(file)).resolves.toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });
});

describe("sendFileToAndroid", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("waits for Android readiness and approval before streaming, then awaits verified save", async () => {
    const mock = mockDataChannel();
    const progress: string[] = [];
    const destination = await sendFileToAndroid(
      mock.channel,
      new File(["abc"], "sample.txt", { type: "text/plain" }),
      item => progress.push(item.phase),
    );
    expect(destination).toBe("Downloads/LocalDrop/sample.txt");
    expect(mock.sentControls.map(item => item.type)).toEqual([
      "sender-hello", "transfer-offer", "transfer-finish",
    ]);
    expect(mock.sentChunks).toHaveLength(1);
    expect(new TextDecoder().decode(mock.sentChunks[0])).toBe("abc");
    expect(progress).toContain("waiting-approval");
    expect(progress.at(-1)).toBe("completed");
  });

  it("does not send file bytes when Android rejects the offer", async () => {
    const mock = mockDataChannel();
    mock.setOfferDecision("reject");
    await expect(sendFileToAndroid(
      mock.channel,
      new File(["secret"], "private.txt"),
      () => {},
    )).rejects.toThrow("Rejected on Android.");
    expect(mock.sentChunks).toHaveLength(0);
    expect(mock.sentControls.map(item => item.type)).not.toContain("transfer-finish");
  });

  it("supports a zero-byte file without sending binary chunks", async () => {
    const mock = mockDataChannel();
    const destination = await sendFileToAndroid(mock.channel, new File([], "empty.bin"), () => {});
    expect(destination).toBe("Downloads/LocalDrop/empty.bin");
    expect(mock.sentChunks).toHaveLength(0);
    expect(mock.sentControls.map(item => item.type)).toEqual([
      "sender-hello", "transfer-offer", "transfer-finish",
    ]);
  });
});
