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

const found = new Map<string, Promise<string[]>>();

/** Desktop and Documents, those of them iCloud keeps; asked once per home. */
export function syncedHomeFolders(
  home: string = homedir(),
  kept: (dir: string) => Promise<boolean> = keptByICloud,
): Promise<string[]> {
  if (process.platform !== "darwin") return Promise.resolve([]);
  let p = found.get(home);
  if (!p) {
    const dirs = ["Desktop", "Documents"].map((d) => path.join(home, d));
    p = Promise.all(dirs.map(kept)).then((k) => dirs.filter((_, i) => k[i]));
    found.set(home, p);
  }
  return p;
}

export async function inICloud(folder: string, home: string = homedir()): Promise<boolean> {
  if (process.platform !== "darwin") return false;
  return inICloudGiven(folder, home, await syncedHomeFolders(home));
}
