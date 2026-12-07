import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Which room on the live server a doc belongs to (live typing,
 * docs/live-typing.md). Teammates meet on a doc when their folders are the
 * same git repo, on the same branch, and the doc is at the same place in it;
 * git is how they share the file, so only a doc git shares has a room.
 */

async function git(dir: string, ...args: string[]): Promise<string | null> {
  try {
    const { stdout } = await run("git", ["-C", dir, ...args], {
      timeout: 5000,
      maxBuffer: 32 * 1024 * 1024,
    });
    return stdout;
  } catch {
    return null;
  }
}

/** One spelling for a repo however its address was written: `host/owner/name`, lower case. */
export function repoKey(remote: string): string {
  const r = remote
    .trim()
    .replace(/\/+$/, "")
    .replace(/\.git$/, "");
  const scp = /^[^@/]+@([^:/]+):(.+)$/.exec(r);
  const plain = scp ? `${scp[1] ?? ""}/${scp[2] ?? ""}` : r.replace(/^[a-z+]+:\/\/([^@/]+@)?/i, "");
  return plain.toLowerCase();
}

/** The room's name: a hash, so the server never sees the repo or the doc's name. */
export function roomName(remote: string, branch: string, pathInRepo: string): string {
  return createHash("sha256")
    .update(`${repoKey(remote)}\n${branch}\n${pathInRepo}`)
    .digest("hex")
    .slice(0, 40);
}

/** The doc's room, or null when git doesn't share this folder with anyone. */
export async function liveRoom(folder: string, doc: string): Promise<string | null> {
  const remote = (await git(folder, "config", "--get", "remote.origin.url"))?.trim();
  const branch = (await git(folder, "rev-parse", "--abbrev-ref", "HEAD"))?.trim();
  const prefix = await git(folder, "rev-parse", "--show-prefix");
  if (!remote || !branch || branch === "HEAD" || prefix === null) return null;
  return roomName(remote, branch, prefix.trim() + doc);
}

/**
 * The doc as git last shared it with the team: its text on the branch's
 * upstream. Whatever differs from it on this Mac is this Mac's own, not yet
 * shared. Null when the doc was never pushed.
 */
export async function sharedText(folder: string, doc: string): Promise<string | null> {
  const text = await git(folder, "show", `@{upstream}:./${doc}`);
  return text === null ? null : text.replace(/\r\n/g, "\n");
}
