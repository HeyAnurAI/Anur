import { describe, expect, it } from "vitest";
import { caskFile } from "./brew-cask.ts";

const SHA = "a".repeat(64);

describe("caskFile", () => {
  it("names the version, its checksum and its own DMG", () => {
    const cask = caskFile("0.1.123", SHA);
    expect(cask).toContain('version "0.1.123"');
    expect(cask).toContain(`sha256 "${SHA}"`);
    expect(cask).toContain('url "https://apps.heyanur.ai/Anur-#{version}-arm64.dmg"');
    expect(cask).not.toContain("mac/Anur.dmg");
  });

  it("refuses a bad version or checksum", () => {
    expect(() => caskFile("v0.1.123", SHA)).toThrow();
    expect(() => caskFile("0.1.123", "abc")).toThrow();
    expect(() => caskFile("0.1.123", SHA.toUpperCase())).toThrow();
  });
});
