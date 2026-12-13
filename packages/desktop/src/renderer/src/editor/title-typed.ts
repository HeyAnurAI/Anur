import type { EditorState, Extension } from "@codemirror/state";
import { EditorView, type ViewUpdate } from "@codemirror/view";
import { headingParts } from "@anur/core";
import { sectionsOf } from "./sections.ts";

/** How long after the cursor leaves the title, with nothing more typed, it counts as done. */
export const TITLE_REST_MS = 700;

/** The doc's title as its words alone, and the line it is on; null when it has none. */
export function titleOf(
  state: EditorState,
  fileName: string,
): { words: string; line: number } | null {
  const s = sectionsOf(state, fileName).sections[0];
  if (!s?.headingRange) return null;
  const text = state.doc.toString();
  const parts = headingParts(text, s);
  if (!parts) return null;
  return {
    words: text.slice(parts.from, parts.to).trim(),
    line: state.doc.lineAt(s.headingRange.from).number,
  };
}

/** Typed, deleted or undone by the person on the page; not the map's, a chat's or the file's own. */
const byHand = (u: ViewUpdate) =>
  u.transactions.some(
    (t) =>
      t.docChanged &&
      ["input.type", "input.paste", "input.drop", "delete", "undo", "redo"].some((e) =>
        t.isUserEvent(e),
      ) &&
      !t.isUserEvent("delete.map"),
  );

/**
 * Tells `done` of a title changed by hand, with its words before and after,
 * once the person is through with it: the cursor has left it, or the page has
 * lost focus, and nothing is typed for a moment. Never while they're in it, so
 * a file isn't renamed at every letter.
 */
export function titleTyped(
  fileName: string,
  done: (was: string, now: string) => void,
): { extension: Extension; finish: (state: EditorState) => void } {
  let was: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finish = (state: EditorState) => {
    clearTimeout(timer);
    const before = was;
    was = null;
    if (before === null) return;
    const now = titleOf(state, fileName)?.words;
    if (now && now !== before) done(before, now);
  };
  const extension = EditorView.updateListener.of((u) => {
    if (u.docChanged && was === null && byHand(u)) {
      const lines = new Set<number>();
      u.changes.iterChangedRanges((from) => {
        const line = u.startState.doc.lineAt(from);
        // Only a first-level heading can be the title: the sections are read for nothing else.
        if (/^\s{0,3}#[ \t]/.test(line.text)) lines.add(line.number);
      });
      const title = lines.size > 0 ? titleOf(u.startState, fileName) : null;
      if (title && lines.has(title.line)) was = title.words;
    }
    if (was === null || !(u.docChanged || u.selectionSet || u.focusChanged)) return;
    clearTimeout(timer);
    const { state, view } = u;
    const inIt =
      view.hasFocus &&
      state.doc.lineAt(state.selection.main.head).number === titleOf(state, fileName)?.line;
    if (!inIt)
      timer = setTimeout(() => {
        finish(view.state);
      }, TITLE_REST_MS);
  });
  return { extension, finish };
}
