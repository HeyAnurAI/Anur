import { type EditorState, type Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import type { SectionTree } from "@anur/core";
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
 * its owner, its status and its priority (Duy, 2026-12-02). A click on one
 * opens its list, as on the map; a heading with none shows a faint ring at its
 * end while the pointer is on it, to give it one. Stored where the map keeps
 * them (`map:read`, `map:mark`); the file never holds them.
 */

/** A heading with its section's ID and marks, at the start of its name. */
export type PageMark = { at: number; line: number; id: string; marks: Marks };

export const setPageMarks = StateEffect.define<PageMark[]>();

/** What a click on a mark asks for: its list, by the kind clicked, at the pointer. */
export type MarkClick = { id: string; kind: "status" | "owner" | "priority" | "add" };

class MarksWidget extends WidgetType {
  constructor(
    readonly id: string,
    readonly marks: Marks,
  ) {
    super();
  }
  override eq(other: MarksWidget) {
    return (
      other.id === this.id &&
      other.marks.status === this.marks.status &&
      other.marks.owner === this.marks.owner &&
      other.marks.priority === this.marks.priority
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
      b.dataset.markId = this.id;
      b.dataset.markKind = kind;
      box.append(b);
      return b;
    };
    const { owner, status, priority } = this.marks;
    if (owner) {
      const p = ownerOf(owner, knownPeople());
      const { emoji, ring } = ICON_LOOK[p.icon];
      const chip = document.createElement("span");
      chip.className = "map-owner";
      chip.style.boxShadow = `inset 0 0 0 2px ${ring}`;
      chip.textContent = emoji;
      button("owner", `Owner: ${p.name}`).append(chip);
    }
    if (status) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 16 16");
      svg.setAttribute("class", "map-mark-status");
      svg.innerHTML = STATUS_SVG[status];
      button("status", `Status: ${statusLabel(status)}`).append(svg);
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
    return box;
  }
  override ignoreEvent() {
    return true;
  }
}

/** The faint ring at the end of a heading with no marks, shown while the pointer is on it. */
class AddMarkWidget extends WidgetType {
  constructor(readonly id: string) {
    super();
  }
  override eq(other: AddMarkWidget) {
    return other.id === this.id;
  }
  toDOM() {
    const b = document.createElement("span");
    b.className = "cm-lp-mark cm-lp-mark-add";
    b.setAttribute("role", "button");
    b.setAttribute("aria-label", "Status, owner or priority");
    b.title = "Status, owner or priority";
    b.dataset.markId = this.id;
    b.dataset.markKind = "add";
    b.innerHTML =
      '<svg viewBox="0 0 16 16" class="map-mark-status" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.4 2"/></svg>';
    return b;
  }
  override ignoreEvent() {
    return true;
  }
}

function decorate(state: EditorState, all: readonly PageMark[]): DecorationSet {
  const out: Range<Decoration>[] = [];
  for (const m of all) {
    if (m.at > state.doc.length || m.line > state.doc.lines) continue;
    const ln = state.doc.line(m.line);
    const has = Boolean(m.marks.status ?? m.marks.owner ?? m.marks.priority);
    if (has) {
      out.push(Decoration.widget({ widget: new MarksWidget(m.id, m.marks), side: -1 }).range(m.at));
      if (m.marks.status === "done" || m.marks.status === "cancelled")
        out.push(Decoration.line({ class: `cm-lp-is-${m.marks.status}` }).range(ln.from));
    } else if (!state.readOnly)
      out.push(Decoration.widget({ widget: new AddMarkWidget(m.id), side: 1 }).range(ln.to));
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
      marks = marks.flatMap((m) => {
        const at = tr.changes.mapPos(m.at, -1);
        return [{ ...m, at, line: tr.state.doc.lineAt(at).number }];
      });
    if (marks === value.marks && !tr.docChanged) return value;
    return { marks, deco: decorate(tr.state, marks) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

/** The headings' marks as the page has them now; none in source. */
export const pageMarksIn = (state: EditorState): readonly PageMark[] =>
  state.field(pageMarksField, false)?.marks ?? [];

/** Where a heading's name starts, after its "#"s or its bullet and checkbox. */
function nameStart(text: string): number {
  return /^\s*(?:#{1,6}[ \t]+|[-*+][ \t]+(?:\[[ xX]\][ \t]+)?)/.exec(text)?.[0].length ?? 0;
}

/** Each section past the title, with its ID and marks, where its name starts. */
export function pageMarksOf(
  state: EditorState,
  tree: SectionTree,
  ids: readonly string[],
  marks: Record<string, Marks>,
): PageMark[] {
  const out: PageMark[] = [];
  tree.sections.forEach((s, i) => {
    const id = ids[i];
    if (i === 0 || !id || !s.headingRange) return;
    const ln = state.doc.lineAt(s.headingRange.from);
    out.push({ at: ln.from + nameStart(ln.text), line: ln.number, id, marks: marks[id] ?? {} });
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
  ".cm-lp-mark-add": {
    marginLeft: "8px",
    color: "var(--pencil)",
    verticalAlign: "-0.1em",
    opacity: "0",
    transition: "opacity 0.12s",
  },
  ".cm-line:hover .cm-lp-mark-add": { opacity: "1" },
  ".cm-lp-mark-add:hover": { color: "var(--graphite)" },
  // Done and Cancelled read as on the map: faded, and Cancelled struck through.
  ".cm-lp-is-done, .cm-lp-is-cancelled": { color: "var(--graphite)" },
  ".cm-lp-is-cancelled": { textDecoration: "line-through" },
});

/** The page's marks, and a click on one sent to `onClick` with the mark's place on screen. */
export function pageMarks(onClick: (click: MarkClick) => void) {
  return [
    pageMarksField,
    pageMarksTheme,
    EditorView.domEventHandlers({
      mousedown(e) {
        const el = (e.target as Element | null)?.closest<HTMLElement>("[data-mark-kind]");
        const id = el?.dataset.markId;
        const kind = el?.dataset.markKind as MarkClick["kind"] | undefined;
        if (!id || !kind) return false;
        e.preventDefault();
        onClick({ id, kind });
        return true;
      },
    }),
  ];
}
