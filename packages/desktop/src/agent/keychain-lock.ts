import { execFile } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Lock } from "../main/plugins/secrets.ts";

/**
 * How Anur Connect locks a plugin's secret, where the Mac app uses Electron's
 * `safeStorage`: one random key kept in the Mac's Keychain, and AES-256-GCM over each
 * secret with it. Without the Keychain item nothing reads the secrets back.
 */
const SERVICE = "Anur Connect";
const ACCOUNT = "plugin-secrets";

function security(args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("/usr/bin/security", args, (e, out) => {
      resolve(e ? null : out.trim());
    });
  });
}

let key: Promise<Buffer> | null = null;
/** The Keychain's key, made the first time a secret is kept. */
function keyOf(): Promise<Buffer> {
  key ??= (async () => {
    const found = await security(["find-generic-password", "-s", SERVICE, "-a", ACCOUNT, "-w"]);
    if (found) return Buffer.from(found, "base64");
    const made = randomBytes(32);
    const kept = await security([
      "add-generic-password",
      "-U",
      "-s",
      SERVICE,
      "-a",
      ACCOUNT,
      "-w",
      made.toString("base64"),
    ]);
    if (kept === null) throw new Error("Anur Connect couldn't keep its key in the Keychain.");
    return made;
  })().catch((e: unknown) => {
    key = null;
    throw e;
  });
  return key;
}

/** The lock, over a key given (tests) or the Keychain's. */
export function keychainLock(given?: Buffer): Lock {
  const k = () => (given ? Promise.resolve(given) : keyOf());
  return {
    encrypt: async (text) => {
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", await k(), iv);
      const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), body]);
    },
    decrypt: async (bytes) => {
      const d = createDecipheriv("aes-256-gcm", await k(), bytes.subarray(0, 12));
      d.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([d.update(bytes.subarray(28)), d.final()]).toString("utf8");
    },
  };
}
