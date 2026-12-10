import { describe, expect, it } from "vitest";
import { pngBlob } from "./png-blob.ts";

describe("pngBlob", () => {
  it("gives a data URL's exact bytes as a PNG, with no fetch", async () => {
    const bytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff];
    const url = `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
    const blob = pngBlob(url);
    expect(blob.type).toBe("image/png");
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual(bytes);
  });
});
