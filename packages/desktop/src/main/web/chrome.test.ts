import { createCipheriv, createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  chromeAccess,
  chromeCookies,
  chromeProfiles,
  chromeRootIn,
  chromeSites,
  decryptValue,
  keyFrom,
} from "./chrome.ts";

const key = keyFrom("peanuts");

/** Encrypts as Chrome does on a Mac; version 24 and later put the host's hash first. */
function encrypt(value: string, host: string, version: number, k = key) {
  const c = createCipheriv("aes-128-cbc", k, Buffer.alloc(16, 0x20));
  const plain = Buffer.concat([
    version >= 24 ? createHash("sha256").update(host).digest() : Buffer.alloc(0),
    Buffer.from(value),
  ]);
  return Buffer.concat([Buffer.from("v10"), c.update(plain), c.final()]);
}

/** A Chrome folder with one profile, "Work", holding the given cookies. */
async function fakeChrome(
  version: number,
  cookies: { host: string; name: string; value: string }[],
) {
  const root = await mkdtemp(path.join(tmpdir(), "chrome-"));
  await writeFile(
    path.join(root, "Local State"),
    JSON.stringify({
      profile: { info_cache: { Default: { name: "Work" }, "Profile 2": { name: "Empty" } } },
    }),
  );
  await mkdir(path.join(root, "Default"));
  const db = new DatabaseSync(path.join(root, "Default", "Cookies"));
  db.exec(`CREATE TABLE meta (key TEXT, value TEXT);
    CREATE TABLE cookies (host_key TEXT, name TEXT, value TEXT, encrypted_value BLOB, path TEXT,
      expires_utc INTEGER, is_secure INTEGER, is_httponly INTEGER, samesite INTEGER);`);
  db.prepare("INSERT INTO meta VALUES ('version', ?)").run(String(version));
  const add = db.prepare("INSERT INTO cookies VALUES (?, ?, '', ?, '/', ?, 1, 1, 1)");
  for (const c of cookies)
    add.run(c.host, c.name, encrypt(c.value, c.host, version), 13_400_000_000_000_000);
  db.close();
  return root;
}

describe("Chrome's sign-ins", () => {
  it("lists only profiles that have cookies", async () => {
    const root = await fakeChrome(24, []);
    expect(await chromeProfiles(root)).toEqual([{ dir: "Default", name: "Work" }]);
    expect(await chromeProfiles(path.join(root, "nowhere"))).toEqual([]);
  });

  it("lists sites by name, most cookies first, without a key", async () => {
    const root = await fakeChrome(24, [
      { host: ".linear.app", name: "a", value: "1" },
      { host: "app.linear.app", name: "b", value: "2" },
      { host: ".github.com", name: "c", value: "3" },
    ]);
    expect(await chromeSites(root, "Default")).toEqual(["linear.app", "github.com"]);
  });

  for (const version of [23, 24])
    it(`decrypts the picked sites' cookies only (store version ${String(version)})`, async () => {
      const root = await fakeChrome(version, [
        { host: ".linear.app", name: "session", value: "secret-1" },
        { host: "app.linear.app", name: "__Host-x", value: "secret-2" },
        { host: ".github.com", name: "gh", value: "not-picked" },
      ]);
      const got = await chromeCookies(root, "Default", ["linear.app"], key);
      expect(got.map((c) => [c.name, c.value, c.domain ?? null, c.url])).toEqual([
        ["session", "secret-1", ".linear.app", "https://linear.app/"],
        ["__Host-x", "secret-2", null, "https://app.linear.app/"],
      ]);
      expect(got[0]).toMatchObject({ secure: true, httpOnly: true, sameSite: "lax" });
      expect(got[0]?.expirationDate).toBeGreaterThan(1.7e9);
    });

  it("brings nothing in with the wrong key", async () => {
    const root = await fakeChrome(24, [{ host: ".linear.app", name: "s", value: "v" }]);
    expect(await chromeCookies(root, "Default", ["linear.app"], keyFrom("wrong"))).toEqual([]);
    expect(decryptValue(Buffer.from("v11xxxxxxxxxxxxxxxxx"), key, 24)).toBeNull();
  });
});

describe("reaching Chrome's folder", () => {
  it("says whether it's readable, blocked or missing", async () => {
    const root = await fakeChrome(24, []);
    expect(await chromeAccess(root)).toBe("ok");
    expect(await chromeAccess(path.join(root, "nowhere"))).toBe("missing");
    await chmod(path.join(root, "Local State"), 0o000);
    expect(await chromeAccess(root)).toBe("blocked");
    await chmod(path.join(root, "Local State"), 0o600);
  });

  it("finds Chrome's folder in what was picked, and nothing in another folder", async () => {
    const root = await fakeChrome(24, []);
    expect(chromeRootIn(root)).toBe(root);
    expect(chromeRootIn(path.join(root, "Default"))).toBe(root);
    const google = path.dirname(root);
    expect(chromeRootIn(google)).toBeNull();
    expect(chromeRootIn(tmpdir())).toBeNull();
  });
});
