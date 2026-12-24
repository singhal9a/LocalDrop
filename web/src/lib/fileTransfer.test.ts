import { describe, expect, it } from "vitest";
import { hashFile } from "./fileTransfer";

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
