import { execFile } from "node:child_process";
import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { cookieUnder, siteOf } from "./sites.ts";

/** Chrome's own folder on a Mac. */
export const CHROME_ROOT = path.join(
  homedir(),
  "Library",
  "Application Support",
  "Google",
  "Chrome",
);

export type ChromeProfile = { dir: string; name: string };

/** A cookie as Electron's `cookies.set` takes it. */
export type CookieToSet = {
  url: string;
  name: string;
  value: string;
  domain?: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  expirationDate?: number;
  sameSite: "unspecified" | "no_restriction" | "lax" | "strict";
};

const cookiesFile = (root: string, dir: string) =>
  [path.join(root, dir, "Cookies"), path.join(root, dir, "Network", "Cookies")].find((f) =>
    existsSync(f),
  ) ?? null;

/**
 * Whether Anur may read Chrome's folder. From macOS 27 the system blocks one
 * app reading another's data ("blocked") until the person opens the folder
 * in the Mac's own file picker, which grants it until Anur quits.
 */
export async function chromeAccess(root = CHROME_ROOT): Promise<"ok" | "blocked" | "missing"> {
  if (!existsSync(root)) return "missing";
  try {
    await readFile(path.join(root, "Local State"));
    return "ok";
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return code === "EPERM" || code === "EACCES" ? "blocked" : "missing";
  }
}

/** The Chrome folder in what the person picked: Chrome's own, its parent, or one of its profiles. */
export function chromeRootIn(picked: string): string | null {
  for (const dir of [picked, path.join(picked, "Chrome"), path.dirname(picked)])
    if (existsSync(path.join(dir, "Local State"))) return dir;
  return null;
}

/** Chrome's profiles that have cookies, by the names Chrome shows. */
export async function chromeProfiles(root = CHROME_ROOT): Promise<ChromeProfile[]> {
  try {
    const state = JSON.parse(await readFile(path.join(root, "Local State"), "utf8")) as {
      profile?: { info_cache?: Record<string, { name?: string }> };
    };
    return Object.entries(state.profile?.info_cache ?? {})
      .filter(([dir]) => cookiesFile(root, dir))
      .map(([dir, v]) => ({ dir, name: v.name ?? dir }));
  } catch {
    return [];
  }
}

/** Reads a copy of a profile's cookie store, as Chrome holds the file open. */
async function withCookies<T>(root: string, dir: string, read: (db: DatabaseSync) => T) {
  const file = cookiesFile(root, dir);
  if (!file) return null;
  const tmp = await mkdtemp(path.join(tmpdir(), "anur-cookies-"));
  try {
    const copy = path.join(tmp, "Cookies");
    await copyFile(file, copy);
    for (const end of ["-wal", "-journal"])
      if (existsSync(file + end)) await copyFile(file + end, copy + end);
    const db = new DatabaseSync(copy, { readOnly: true });
    try {
      return read(db);
    } finally {
      db.close();
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/** The sites a profile holds cookies for, most cookies first. Only names: nothing is decrypted. */
export async function chromeSites(root: string, dir: string): Promise<string[]> {
  const hosts =
    (await withCookies(root, dir, (db) =>
      (db.prepare("SELECT host_key FROM cookies").all() as { host_key: string }[]).map(
        (r) => r.host_key,
      ),
    )) ?? [];
  const counts = new Map<string, number>();
  for (const h of hosts) {
    const site = siteOf(h.replace(/^\./, ""));
    if (site.includes(".")) counts.set(site, (counts.get(site) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s]) => s);
}

/** Chrome's cookie key from its Keychain password, as Chrome makes it on a Mac. */
export const keyFrom = (password: string) => pbkdf2Sync(password, "saltysalt", 1003, 16, "sha1");

/** One encrypted value; a store at version 24 or later starts it with its host's 32-byte hash. */
export function decryptValue(enc: Uint8Array, key: Buffer, version: number): string | null {
  const b = Buffer.from(enc);
  if (b.length < 4 || b.subarray(0, 3).toString() !== "v10") return null;
  try {
    const d = createDecipheriv("aes-128-cbc", key, Buffer.alloc(16, 0x20));
    const out = Buffer.concat([d.update(b.subarray(3)), d.final()]);
    return (version >= 24 ? out.subarray(32) : out).toString("utf8");
  } catch {
    return null;
  }
}

const SAME_SITE = { [-1]: "unspecified", 0: "no_restriction", 1: "lax", 2: "strict" } as const;
/** Chrome's times count microseconds from 1601, past what a JavaScript number holds exactly. */
const fromChromeTime = (t: bigint) => Number(t / 1000n) / 1000 - 11644473600;

type Row = {
  host_key: string;
  name: string;
  value: string;
  encrypted_value: Uint8Array;
  path: string;
  expires_utc: bigint;
  is_secure: bigint;
  is_httponly: bigint;
  samesite: bigint;
};

/** The cookies of `sites`, decrypted with `key`, ready for Anur's web session. */
export async function chromeCookies(
  root: string,
  dir: string,
  sites: readonly string[],
  key: Buffer,
): Promise<CookieToSet[]> {
  return (
    (await withCookies(root, dir, (db) => {
      const meta = db.prepare("SELECT value FROM meta WHERE key = 'version'").get() as
        { value: string } | undefined;
      const version = Number(meta?.value ?? 0);
      const all = db.prepare(
        "SELECT host_key, name, value, encrypted_value, path, expires_utc, is_secure, is_httponly, samesite FROM cookies",
      );
      all.setReadBigInts(true);
      const rows = all.all() as unknown as Row[];
      return rows.flatMap((r): CookieToSet[] => {
        if (!sites.some((s) => cookieUnder(r.host_key, s))) return [];
        const value = r.value || decryptValue(r.encrypted_value, key, version);
        if (value === null) return [];
        const host = r.host_key.replace(/^\./, "");
        const expires = r.expires_utc;
        const sameSite = Number(r.samesite);
        return [
          {
            url: `https://${host}${r.path || "/"}`,
            name: r.name,
            value,
            // A host-only cookie (no leading dot) and a __Host- one take no domain.
            ...(r.host_key.startsWith(".") && !r.name.startsWith("__Host-")
              ? { domain: r.host_key }
              : {}),
            path: r.path || "/",
            secure: r.is_secure === 1n,
            httpOnly: r.is_httponly === 1n,
            ...(expires > 0n ? { expirationDate: fromChromeTime(expires) } : {}),
            sameSite: sameSite in SAME_SITE ? SAME_SITE[sameSite as -1 | 0 | 1 | 2] : "unspecified",
          },
        ];
      });
    })) ?? []
  );
}

/**
 * Chrome's Keychain password. This is the one call macOS asks about; null when
 * the person says no or Chrome has none.
 */
export async function chromePassword(): Promise<string | null> {
  try {
    const { stdout } = await promisify(execFile)("security", [
      "find-generic-password",
      "-w",
      "-s",
      "Chrome Safe Storage",
      "-a",
      "Chrome",
    ]);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}
