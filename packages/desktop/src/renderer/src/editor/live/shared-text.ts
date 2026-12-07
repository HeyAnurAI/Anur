import type { ChangeSet, ChangeSpec } from "@codemirror/state";
import type * as Y from "yjs";

/**
 * The page's text and the shared text every teammate's Mac holds (live
 * typing, docs/live-typing.md) are kept the same by these two: a change on
 * the page is written into the shared text, and a teammate's change to the
 * shared text is read back as a change to the page.
 */

/** Write a change made on the page into the shared text. */
export function writeChanges(ytext: Y.Text, changes: ChangeSet): void {
  // Each change is given at its place in the text before any of them; `moved`
  // is how far the ones already written shifted the rest.
  let moved = 0;
  changes.iterChanges((from, to, _fromNew, _toNew, inserted) => {
    const at = from + moved;
    const cut = to - from;
    const text = inserted.toString();
    if (cut > 0) ytext.delete(at, cut);
    if (text) ytext.insert(at, text);
    moved += text.length - cut;
  });
}

/** The page changes that one change to the shared text makes. */
export function readDelta(delta: Y.YTextEvent["delta"]): ChangeSpec[] {
  const changes: ChangeSpec[] = [];
  let at = 0;
  for (const part of delta) {
    if (part.retain !== undefined) at += part.retain;
    else if (part.delete !== undefined) {
      changes.push({ from: at, to: at + part.delete });
      at += part.delete;
    } else if (typeof part.insert === "string") changes.push({ from: at, insert: part.insert });
  }
  return changes;
}
