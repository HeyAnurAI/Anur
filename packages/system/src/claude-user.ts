import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderBlock, withBlock, type CommittedEntry } from "@anur/core";

/**
 * One agent's user-level instructions file, where the person's decisions kept
 * for everywhere (18.3) go. The app says which agent has which, in its agent
 * list; this only writes them.
 */
export type UserFile = {
  /** The agent's own folder: nothing is written unless it's there, as the agent isn't set up. */
  home: string;
  file: string;
  /** "block": Anur's block in the person's own file, their text kept. "own": a file of Anur's own. */
  kind: "block" | "own";
  /** Put before the block in an "own" file. */
  head?: string;
};

const read = (file: string) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

/** Anur's lines in one file as `block` says: in, changed or out. Whether it changed. */
function put(f: UserFile, block: string | null): boolean {
  const now = read(f.file);
  if (f.kind === "own") {
    const want = block ? `${f.head ?? ""}${block}\n` : null;
    if (want === now) return false;
    if (want === null) rmSync(f.file, { force: true });
    else {
      mkdirSync(path.dirname(f.file), { recursive: true });
      writeFileSync(f.file, want);
    }
    return true;
  }
  // Taking out never makes a file the person doesn't have.
  if (!block && now === null) return false;
  const next = withBlock(now, block, "everywhere");
  if (next === null || next === now) return false;
  writeFileSync(f.file, next);
  return true;
}

/**
 * The decisions kept for everywhere in each `wanted` file whose agent is set
 * up on this Mac, and Anur's lines out of every other `known` one: an agent
 * switched off keeps none of them, and the person's own text is never
 * touched. Each file on its own, so one that can't be written never holds
 * back another. The files changed.
 */
export function writeEverywhere(
  entries: readonly CommittedEntry[],
  wanted: readonly UserFile[],
  known: readonly UserFile[],
): string[] {
  const block = renderBlock(entries, "everywhere");
  const want = new Set(wanted.map((f) => f.file));
  const changed: string[] = [];
  const seen = new Set<string>();
  for (const f of [...wanted, ...known]) {
    if (seen.has(f.file)) continue;
    seen.add(f.file);
    if (!existsSync(f.home)) continue;
    try {
      if (put(f, want.has(f.file) ? block : null)) changed.push(f.file);
    } catch {
      // Caught up on the next change.
    }
  }
  return changed;
}
