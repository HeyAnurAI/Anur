import { RangeSetBuilder, StateEffect, StateField, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";

/**
 * ⌘F on the page (find mock): every match of the word in yellow, the one
 * the person is on in orange. Matching ignores case.
 */
export type Match = { from: number; to: number };

export const setFind = StateEffect.define<{ query: string; at: number } | null>();

/** Every match of `query` in the doc, in order. */
export function findMatches(state: EditorState, query: string): Match[] {
  const q = query.toLowerCase();
  if (!q) return [];
  const text = state.doc.toString().toLowerCase();
  const out: Match[] = [];
  for (let i = text.indexOf(q); i >= 0 && out.length < 5000; i = text.indexOf(q, i + q.length))
    out.push({ from: i, to: i + q.length });
  return out;
}

function build(state: EditorState, find: { query: string; at: number } | null): DecorationSet {
  const b = new RangeSetBuilder<Decoration>();
  if (!find) return b.finish();
  findMatches(state, find.query).forEach((m, i) => {
    b.add(m.from, m.to, Decoration.mark({ class: i === find.at ? "cm-find-now" : "cm-find-hit" }));
  });
  return b.finish();
}

const field = StateField.define<{
  find: { query: string; at: number } | null;
  deco: DecorationSet;
}>({
  create: () => ({ find: null, deco: Decoration.none }),
  update(v, tr) {
    for (const e of tr.effects)
      if (e.is(setFind)) return { find: e.value, deco: build(tr.state, e.value) };
    return tr.docChanged && v.find ? { find: v.find, deco: build(tr.state, v.find) } : v;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

export const findHighlight = () => field;

/**
 * Goes to a match: "start" the first at or after `from`, else the next or
 * previous from the one shown. Selects it, which opens a folded section, and
 * scrolls it into view. The count and which one, for the find bar.
 */
export function findOnPage(
  view: EditorView,
  query: string,
  go: "start" | 1 | -1,
  from = view.state.selection.main.from,
): { count: number; at: number } {
  const matches = findMatches(view.state, query);
  if (matches.length === 0) {
    view.dispatch({ effects: setFind.of(query ? { query, at: -1 } : null) });
    return { count: 0, at: -1 };
  }
  const was = view.state.field(field).find;
  const now = was && was.query === query ? was.at : -1;
  const at =
    go === "start" || now < 0
      ? Math.max(
          0,
          matches.findIndex((m) => m.from >= from),
        )
      : (now + go + matches.length) % matches.length;
  const m = matches[at] ?? matches[0];
  if (!m) return { count: 0, at: -1 };
  view.dispatch({
    selection: { anchor: m.from, head: m.to },
    effects: [setFind.of({ query, at }), EditorView.scrollIntoView(m.from, { y: "center" })],
  });
  return { count: matches.length, at };
}

/** Clears the highlights, leaving the selection on the match. */
export function endFind(view: EditorView | null): void {
  view?.dispatch({ effects: setFind.of(null) });
}
