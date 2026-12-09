import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PluginSecrets, type Lock } from "./secrets.ts";

/** A lock that only writes the text as hex: enough to see that the file isn't the secret. */
const lock: Lock = {
  encrypt: (text) => Promise.resolve(Buffer.from(Buffer.from(text).toString("hex"))),
  decrypt: (bytes) => Promise.resolve(Buffer.from(bytes.toString(), "hex").toString()),
};
const dir = () => path.join(mkdtempSync(path.join(tmpdir(), "anur-secrets-")), "plugin-secrets");

describe("a plugin's secret on this Mac", () => {
  it("is kept locked in one file for the plugin, and read back after a restart", async () => {
    const d = dir();
    const a = new PluginSecrets(d, lock);
    expect(await a.of("linear").get()).toBeNull();
    await a.of("linear").set("tokens");
    expect(readFileSync(path.join(d, "linear.bin"), "utf8")).toBe("746f6b656e73");
    expect(await new PluginSecrets(d, lock).of("linear").get()).toBe("tokens");
  });

  it("gives every folder the value one of them just set, and no other plugin's", async () => {
    const s = new PluginSecrets(dir(), lock);
    const [one, two] = [s.of("linear"), s.of("linear")];
    await one.set("new");
    expect(await two.get()).toBe("new");
    expect(await s.of("jira").get()).toBeNull();
  });

  it("removes the file when the secret is cleared", async () => {
    const d = dir();
    const s = new PluginSecrets(d, lock);
    await s.of("linear").set("tokens");
    await s.of("linear").set(null);
    expect(readdirSync(d)).toEqual([]);
    expect(await s.of("linear").get()).toBeNull();
  });
});
