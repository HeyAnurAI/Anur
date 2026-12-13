import { historyField } from "@codemirror/commands";
import type { EditorState, Extension } from "@codemirror/state";

/**
 * What the page that closed last leaves for the one that opens in its place
 * when its file is renamed: its text and its undo history, so ⌘Z still takes
 * back what was typed before the rename. One page's worth, never more.
 */
let last: { path: string; text: string; history: unknown } | null = null;

export const handover = {
  leave(path: string, state: EditorState): void {
    last = { path, text: state.doc.toString(), history: state.field(historyField, false) };
  },
  renamed(from: string, to: string): void {
    if (last?.path === from) last = { ...last, path: to };
  },
  /** The text the page at `path` closed with, or null when another closed since. */
  textOf: (path: string): string | null => (last?.path === path ? last.text : null),
  /** The undo history for a page opening on the very text it closed with; nothing otherwise. */
  take(path: string, text: string): Extension {
    const left = last;
    last = null;
    if (left?.path !== path || left.text !== text || left.history === undefined) return [];
    return historyField.init(() => left.history);
  },
};
