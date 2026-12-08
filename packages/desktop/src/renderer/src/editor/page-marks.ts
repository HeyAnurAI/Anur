import { type EditorState, type Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { dueLabel, headingParts, overdue, splitMarks, type SectionTree } from "@anur/core";
import { tintStyle } from "../layout/box-tint.ts";
import {
  ICON_LOOK,
  type Marks,
  ownerOf,
  PRIORITIES,
  STATUS_SVG,
  statusLabel,
} from "../layout/marks.tsx";
import { knownPeople } from "../layout/people.ts";

/**
 * A heading's map marks on the page, as the map draws them left of its name:
 * its status, its owner and its priority (Duy, 2026-12-02; status first, 2026-12-07). They're written
 * at the end of the heading (`## Name ✅ @itduyduc 🔺`, core's heading-marks.ts),
 * so Obsidian shows them too; the page hides that text and draws the icons,
 * and shows the text again while the cursor is on the line. A click on an
 * icon opens its list, as on the map. A heading with none shows nothing
 * (Duy, 2026-12-02): its first mark is set on the map or typed in.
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

/** What a click on a mark asks for: its list, by the kind clicked, for the heading on `line`. */
export type MarkClick = { line: number; kind: "status" | "owner" | "priority" };

class MarksWidget extends WidgetType {
  constructor(
    readonly line: number,
    readonly marks: Marks,
  ) {
    super();
  }
  override eq(other: MarksWidget) {
    return (
      other.line === this.line &&
      other.marks.status === this.marks.status &&
      other.marks.owner === this.marks.owner &&
      other.marks.priority === this.marks.priority &&
      other.marks.due === this.marks.due &&
      other.marks.color === this.marks.color
    );
  }
  toDOM() {
    const box = document.createElement("span");
    box.className = "cm-lp-marks";
    const button = (kind: MarkClick["kind"], label: string) => {
      const b = document.createElement("span");
      b.className = `cm-lp-mark cm-lp-mark-${kind}`;
      b.setAttribute("role", "button");
      b.setAttribute("aria-label", label);
      b.title = label;
      b.dataset.markKind = kind;
      box.append(b);
      return b;
    };
    const { owner, status, priority } = this.marks;
    if (status) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 16 16");
      svg.setAttribute("class", "map-mark-status");
      svg.innerHTML = STATUS_SVG[status];
      button("status", `Status: ${statusLabel(status)}`).append(svg);
    }
    if (owner) {
      const p = ownerOf(owner, knownPeople());
      const { emoji, ring } = ICON_LOOK[p.icon];
      const chip = document.createElement("span");
      chip.className = "map-owner";
      chip.style.boxShadow = `inset 0 0 0 2px ${ring}`;
      chip.textContent = emoji;
      button("owner", `Owner: ${p.name}`).append(chip);
    }
    if (priority) {
      const flag = document.createElement("span");
      flag.className = "map-look priority";
      flag.dataset.priority = priority;
      flag.innerHTML =
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 12V4.2m0 .3c2-1.3 2.7 1.3 5.3 0v3.6c-2.6 1.3-3.3-1.3-5.3 0" fill="#fff" stroke="#fff" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"/></svg>';
      const label = PRIORITIES.find((x) => x.id === priority)?.label ?? priority;
      button("priority", `${label} priority`).append(flag);
    }
    // Its color (36.3), a dot, as the Style tab shows it; set on the map.
    if (this.marks.color) {
      const dot = document.createElement("span");
      dot.className = "style-swatch page-swatch";
      for (const [k, v] of Object.entries(tintStyle(this.marks.color))) dot.style.setProperty(k, v);
      dot.setAttribute("role", "img");
      dot.setAttribute("aria-label", `Color ${this.marks.color}`);
      box.append(dot);
    }
    // When it's due (35.4), after the others; set on the map, so here it only shows.
    if (this.marks.due) {
      const chip = document.createElement("span");
      chip.className = `map-due${overdue(this.marks.due) ? " late" : ""}`;
      chip.textContent = dueLabel(this.marks.due);
      chip.setAttribute("aria-label", `Due ${dueLabel(this.marks.due)}`);
      box.append(chip);
    }
    return box;
  }
  override ignoreEvent() {
    return true;
  }
}

function decorate(state: EditorState, all: readonly PageMark[]): DecorationSet {
  const out: Range<Decoration>[] = [];
  const cursorLines = new Set(
    state.selection.ranges.flatMap((r) => {
      const a = state.doc.lineAt(r.from).number;
      const b = state.doc.lineAt(r.to).number;
      return Array.from({ length: b - a + 1 }, (_, k) => a + k);
    }),
  );
  for (const m of all) {
    if (m.line > state.doc.length) continue;
    const ln = state.doc.lineAt(m.line);
    if (ln.from !== m.line) continue;
    const has = Boolean(
      m.marks.status ?? m.marks.owner ?? m.marks.priority ?? m.marks.due ?? m.marks.color,
    );
    // A heading an edit just took out, its marks not read again yet: its places can
    // point past it, and a decoration there would throw and lose the edit (found
    // 2026-12-04: ⌘Z on a task kept from /plan did nothing).
    if (has && (m.nameAt < ln.from || m.nameAt > ln.to)) continue;
    if (has) {
      out.push(
        Decoration.line({ attributes: { "data-mark-line": String(ln.from) } }).range(ln.from),
      );
      out.push(
        Decoration.widget({ widget: new MarksWidget(m.line, m.marks), side: -1 }).range(m.nameAt),
      );
      // The marks' text, hidden while the cursor is elsewhere: the icons stand for it.
      if (
        m.text &&
        m.text.from >= ln.from &&
        m.text.from < m.text.to &&
        m.text.to <= ln.to &&
        !cursorLines.has(ln.number)
      )
        out.push(Decoration.replace({}).range(m.text.from, m.text.to));
      if (m.marks.status === "done" || m.marks.status === "cancelled")
        out.push(Decoration.line({ class: `cm-lp-is-${m.marks.status}` }).range(ln.from));
    }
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
  ".cm-lp-marks": {
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
    marginRight: "7px",
    verticalAlign: "-0.2em",
    lineHeight: "1",
  },
  ".cm-lp-mark": {
    display: "inline-flex",
    cursor: "pointer",
    fontWeight: "400",
  },
  ".cm-lp-mark .map-owner": { width: "18px", height: "18px", fontSize: "11px" },
  // Done and Cancelled read as on the map: faded, and Cancelled struck through.
  ".cm-lp-is-done, .cm-lp-is-cancelled": { color: "var(--graphite)" },
  ".cm-lp-is-cancelled": { textDecoration: "line-through" },
});

/** The page's marks, and a click on one sent to `onClick` with its heading's line. */
export function pageMarks(onClick: (click: MarkClick) => void) {
  return [
    pageMarksField,
    pageMarksTheme,
    EditorView.domEventHandlers({
      mousedown(e) {
        const el = (e.target as Element | null)?.closest<HTMLElement>("[data-mark-kind]");
        const kind = el?.dataset.markKind as MarkClick["kind"] | undefined;
        const line = Number(el?.closest<HTMLElement>("[data-mark-line]")?.dataset.markLine);
        if (!kind || !Number.isFinite(line)) return false;
        e.preventDefault();
        onClick({ line, kind });
        return true;
      },
    }),
  ];
}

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
