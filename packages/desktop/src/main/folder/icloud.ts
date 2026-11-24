import { execFile } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

/**
 * Whether a folder syncs with iCloud Drive: anything under
 * ~/Library/Mobile Documents, and Desktop and Documents when macOS keeps
 * those in iCloud too ("Desktop & Documents Folders").
 */
export function inICloudGiven(folder: string, home: string, synced: readonly string[]): boolean {
  const p = path.resolve(folder);
  const under = (dir: string) => p === dir || p.startsWith(dir + path.sep);
  return under(path.join(home, "Library", "Mobile Documents")) || synced.some(under);
}

/** The file provider macOS names on a folder it keeps in iCloud Drive. */
function keptByICloud(dir: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      "/usr/bin/xattr",
      ["-p", "com.apple.file-provider-domain-id", dir],
      { timeout: 5000 },
      (e, out) => {
        resolve(!e && out.includes("com.apple.CloudDocs"));
      },
    );
  });
}

const kept = new Map<string, Promise<boolean>>();
const listeners = new Set<(synced: string[]) => void>();
const synced: string[] = [];

/** Whether iCloud keeps this Desktop or Documents, asked once each, and only when a space is in it. */
function keptHere(dir: string, check: (dir: string) => Promise<boolean>): Promise<boolean> {
  let p = kept.get(dir);
  if (!p) {
    p = check(dir).then((k) => {
      if (k && !synced.includes(dir)) {
        synced.push(dir);
        for (const l of listeners) l([...synced]);
      }
      return k;
    });
    kept.set(dir, p);
  }
  return p;
}

/** Hears each Desktop or Documents found kept in iCloud, as spaces in them open. */
export function onSyncedHome(listen: (synced: string[]) => void): void {
  listeners.add(listen);
  listen([...synced]);
}

/**
 * Whether a space syncs with iCloud. Desktop and Documents are asked about only
 * for a space inside them: reading either at launch made macOS ask for access.
 */
export async function inICloud(
  folder: string,
  home: string = homedir(),
  check: (dir: string) => Promise<boolean> = keptByICloud,
): Promise<boolean> {
  if (process.platform !== "darwin") return false;
  if (inICloudGiven(folder, home, [])) return true;
  const p = path.resolve(folder);
  const dir = ["Desktop", "Documents"]
    .map((d) => path.join(home, d))
    .find((d) => p === d || p.startsWith(d + path.sep));
  return dir ? keptHere(dir, check) : false;
}
