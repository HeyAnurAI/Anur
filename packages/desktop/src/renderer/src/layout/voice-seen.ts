/**
 * What a voice chat is told of the ideas offered on the map and not yet kept: they are on
 * the map but not in the doc, so the agent can't read them. Each goes with what it says,
 * so "tell me what the deeper look found" has an answer, and "keep the first two" a name.
 */
import { clip, plainLine } from "./map-boxes.ts";

export type IdeaSeen = { under: string; title: string; text: string };

/** The most the chat is sent (shared/ipc-contract.ts `seen`). */
const MOST = 3000;
/** How much of one idea's own words goes with its name. */
const EACH = 160;

export function ideasSeen(ideas: readonly IdeaSeen[]): string {
  const by = new Map<string, IdeaSeen[]>();
  for (const i of ideas) by.set(i.under, [...(by.get(i.under) ?? []), i]);
  const line = (each: number) =>
    [...by]
      .map(
        ([under, list]) =>
          `under "${under}": ${list
            .map((i) => {
              const says = each ? clip(plainLine(i.text), each) : "";
              return says && says !== i.title ? `${i.title} (${says})` : i.title;
            })
            .join("; ")}`,
      )
      .join(". ");
  // With many ideas, less of each one's words, then the names alone, before any is cut off.
  for (const each of [EACH, 60, 0]) {
    const all = line(each);
    if (all.length <= MOST) return all;
  }
  return line(0).slice(0, MOST);
}
