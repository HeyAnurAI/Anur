import { type EditorState, type Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { headingParts, splitMarks, type SectionTree } from "@anur/core";
import type { Marks } from "../layout/marks.tsx";

/**
 * A heading's map marks on the page: none drawn (Harshit, 2026-12-13). Status, owner,
 * priority and due date are the map's to show. They're written at the end of the
 * heading (`## Name ✅ @itduyduc 🔺`, core's heading-marks.ts), so Obsidian shows them;
 * the page hides that text always, on hover and with the cursor on the heading too
 * (Harshit, 2026-12-13); Source shows it. A done heading is greyed and a cancelled one struck.
 */

/** A heading line: where it starts, where its name starts, its marks' text, and its marks. */
export type PageMark = {
  line: number;
  nameAt: number;
  /** The marks' text after the name, with the space before it; null when there's none. */
  text: { from: number; to: number } | null;
  marks: Marks;
};

export const setPageMarks = StateEffect.define<PageMark[]>();

function decorate(state: EditorState, all: readonly PageMark[]): DecorationSet {
  const out: Range<Decoration>[] = [];
  for (const m of all) {
    if (m.line > state.doc.length) continue;
    const ln = state.doc.lineAt(m.line);
    if (ln.from !== m.line) continue;
    // A heading an edit just took out, its marks not read again yet: its places can
    // point past it, and a decoration there would throw and lose the edit (found
    // 2026-12-04: ⌘Z on a task kept from /plan did nothing).
    if (m.nameAt < ln.from || m.nameAt > ln.to) continue;
    // The marks' text, hidden always: Source is where the Markdown is.
    if (m.text && m.text.from >= ln.from && m.text.from < m.text.to && m.text.to <= ln.to)
      out.push(Decoration.replace({}).range(m.text.from, m.text.to));
    if (m.marks.status === "done" || m.marks.status === "cancelled")
      out.push(Decoration.line({ class: `cm-lp-is-${m.marks.status}` }).range(ln.from));
  }
  return Decoration.set(out, true);
}

/** The headings' marks, moved with the text until they are read again. */
const pageMarksField = StateField.define<{ marks: PageMark[]; deco: DecorationSet }>({
  create: () => ({ marks: [], deco: Decoration.none }),
  update(value, tr) {
    let { marks } = value;
    for (const e of tr.effects) if (e.is(setPageMarks)) marks = e.value;
    if (tr.docChanged && marks === value.marks)
      marks = marks.map((m) => ({
        ...m,
        line: tr.changes.mapPos(m.line, -1),
        nameAt: tr.changes.mapPos(m.nameAt, -1),
        text: m.text
          ? { from: tr.changes.mapPos(m.text.from, 1), to: tr.changes.mapPos(m.text.to, -1) }
          : null,
      }));
    if (marks === value.marks && !tr.docChanged && !tr.selection) return value;
    return { marks, deco: decorate(tr.state, marks) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

/** The marks of the heading on the line starting at `line`, as the page has them now. */
export const pageMarkAt = (state: EditorState, line: number): Marks =>
  state.field(pageMarksField, false)?.marks.find((m) => m.line === line)?.marks ?? {};

/** Each section past the title, with its marks, read from its heading. */
export function pageMarksOf(state: EditorState, tree: SectionTree): PageMark[] {
  const text = state.doc.toString();
  const out: PageMark[] = [];
  tree.sections.forEach((s, i) => {
    if (i === 0 || !s.headingRange) return;
    const parts = headingParts(text, s);
    if (!parts) return;
    out.push({
      line: state.doc.lineAt(s.headingRange.from).from,
      nameAt: parts.from,
      text: parts.marksTo > parts.to ? { from: parts.to, to: parts.marksTo } : null,
      marks: s.marks ?? {},
    });
  });
  return out;
}

const pageMarksTheme = EditorView.theme({
  // Done and Cancelled read as on the map: faded, and Cancelled struck through.
  ".cm-lp-is-done, .cm-lp-is-cancelled": { color: "var(--graphite)" },
  ".cm-lp-is-cancelled": { textDecoration: "line-through" },
});

/** The page's marks: their text hidden, wherever the pointer or cursor is. */
export const pageMarks = [pageMarksField, pageMarksTheme];

/**
 * Whether two texts differ only in the marks at the end of lines: an agent's
 * `anur_set_mark` or an Execute's status, written into the file while the doc
 * is open, which the page takes in without a notice.
 */
export function onlyMarksDiffer(a: string, b: string): boolean {
  const x = a.split("\n");
  const y = b.split("\n");
  if (x.length !== y.length) return false;
  return x.every((l, i) => {
    const m = y[i] ?? "";
    return l === m || splitMarks(l).words === splitMarks(m).words;
  });
}
