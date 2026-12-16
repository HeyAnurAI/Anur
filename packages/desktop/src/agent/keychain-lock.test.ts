import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { keychainLock } from "./keychain-lock.ts";

describe("Anur Connect's lock on plugin secrets", () => {
  it("reads back what it locked, and nothing with another key", async () => {
    const lock = keychainLock(randomBytes(32));
    const bytes = await lock.encrypt("token-123");
    expect(bytes.toString("utf8")).not.toContain("token-123");
    expect(await lock.decrypt(bytes)).toBe("token-123");
    await expect(keychainLock(randomBytes(32)).decrypt(bytes)).rejects.toThrow();
  });
});
