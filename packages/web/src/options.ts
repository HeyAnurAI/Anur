/** Adding an option: a box under the one it was offered for, as one edit. */
import { buildSectionTree } from "@anur/core";
import type { MapChange } from "@anur/helper/protocol";
import { changesFor, FILE, type Landed } from "./agent-changes.ts";
import type { Kept } from "./box-ids.ts";
import type { Thread } from "./saved.ts";
import { findOption } from "./threads.ts";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const DEPTH_MAX = 6;

/** A narrower option goes under the one it narrows, which comes with it if it isn't there. */
export function addOption(
  text: string,
  threads: readonly Thread[],
  boxes: readonly Kept[],
  option: string,
): Landed {
  const found = findOption(threads, option);
  if (!found) return { refused: "That option is gone." };
  const base = boxes.find((b) => b.id === found.set.box);
  if (!base) return { refused: "The box this was offered for is gone." };

  const chain = [found];
  for (let at = found.set.within; at && chain.length < DEPTH_MAX;) {
    const up = findOption(threads, at);
    if (!up) break;
    chain.unshift(up);
    at = up.set.within;
  }
  const tree = buildSectionTree(text, { fileName: FILE });
  const changes: MapChange[] = [];
  let parent = base.path;
  for (const [n, link] of chain.entries()) {
    const name = oneLine(link.option.title);
    const path = [...parent, name];
    const there = tree.sections.some((s) => s.path.join("\n") === path.join("\n"));
    if (!there || n === chain.length - 1)
      changes.push({ op: "add", parent, name, text: link.option.text });
    parent = path;
  }
  return changesFor(text, changes);
}

/** The option and those it came with, all on the map once it's added. */
export function addedWith(threads: readonly Thread[], option: string): Set<string> {
  const ids = new Set<string>();
  for (let at: string | null = option; at && !ids.has(at);) {
    ids.add(at);
    at = findOption(threads, at)?.set.within ?? null;
  }
  return ids;
}
