import { samePath, type SectionTree } from "@anur/core";
import type { ThreadView } from "../../../shared/ipc-contract.ts";

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Threads as the doc is now: an option counts as added only while it's still
 * under its thread's section, by its heading or its text. Undo, or deleting
 * the section, makes it an option to add again.
 */
export function addedInDoc(
  threads: readonly ThreadView[],
  tree: SectionTree,
  text: string,
): ThreadView[] {
  return threads.map((t) => {
    const at = t.path;
    if (!at || !t.items.some((i) => i.kind === "options" && i.added.length > 0)) return t;
    const under = tree.sections.filter(
      (s) => s.path.length > at.length && samePath(s.path.slice(0, at.length), at),
    );
    const headings = new Set(under.map((s) => squash(s.path.at(-1) ?? "")));
    const own = tree.sections.find((s) => samePath(s.path, at));
    const body = own ? squash(text.slice(own.subtreeRange.from, own.subtreeRange.to)) : "";
    const there = (o: { title: string; text: string }) =>
      headings.has(squash(o.title)) || (squash(o.text).length > 0 && body.includes(squash(o.text)));
    return {
      ...t,
      items: t.items.map((i) => {
        if (i.kind !== "options" || i.added.length === 0) return i;
        const kept = i.added.filter((id) => {
          const o = i.options.find((x) => x.id === id);
          return !o || there(o);
        });
        return kept.length === i.added.length ? i : { ...i, added: kept };
      }),
    };
  });
}
