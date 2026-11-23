import { RangeSetBuilder, StateEffect, StateField, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import {
  ICON_LOOK,
  STATUS_SVG,
  ownerOf,
  statusLabel,
  type Marks,
  type Person,
} from "../../layout/marks.tsx";

/**
 * Map marks on the page: owner's on a section left of its heading, its status
 * right of it, as the map draws them. Faint slots show on a hovered heading;
 * a click opens the same menu the map's box has.
 */
export type HeadingMark = { at: number; section: string; marks: Marks };
export type PageMarks = {
  headings: HeadingMark[];
  people: readonly Person[];
  pick: (section: string, kind: "status" | "owner", dom: HTMLElement) => void;
};

export const setPageMarks = StateEffect.define<PageMarks | null>();

class MarkWidget extends WidgetType {
  constructor(
    readonly kind: "status" | "owner",
    readonly section: string,
    readonly marks: Marks,
    readonly person: Person | null,
    readonly pick: PageMarks["pick"] | null,
  ) {
    super();
  }
  override eq(o: MarkWidget) {
    return (
      o.kind === this.kind &&
      o.section === this.section &&
      o.marks.status === this.marks.status &&
      o.marks.owner === this.marks.owner &&
      o.person?.name === this.person?.name &&
      o.person?.icon === this.person?.icon &&
      (o.pick === null) === (this.pick === null)
    );
  }
  toDOM() {
    const s = document.createElement("span");
    const set = this.kind === "status" ? this.marks.status : this.marks.owner;
    if (!set) {
      s.className = `cm-mark-slot ${this.kind}`;
      s.title = this.kind === "status" ? "Set a status" : "Owner";
    } else if (this.kind === "status" && this.marks.status) {
      s.className = "cm-mark status";
      s.title = statusLabel(this.marks.status);
      s.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${STATUS_SVG[this.marks.status]}</svg>`;
    } else if (this.marks.owner) {
      const { emoji, ring } = ICON_LOOK[this.person?.icon ?? "fox"];
      s.className = "cm-mark owner";
      s.title = this.person?.name ?? this.marks.owner;
      s.textContent = emoji;
      s.style.boxShadow = `inset 0 0 0 2px ${ring}`;
    }
    const pick = this.pick;
    if (pick) {
      s.setAttribute("role", "button");
      s.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      s.addEventListener("click", (e) => {
        e.preventDefault();
        pick(this.section, this.kind, s);
      });
    }
    return s;
  }
  override ignoreEvent() {
    return true;
  }
}

function build(state: EditorState, value: PageMarks | null): DecorationSet {
  const b = new RangeSetBuilder<Decoration>();
  if (!value) return b.finish();
  const pick = state.readOnly ? null : value.pick;
  const seen = new Set<number>();
  for (const h of [...value.headings].sort((x, y) => x.at - y.at)) {
    if (h.at > state.doc.length) continue;
    const line = state.doc.lineAt(h.at);
    if (seen.has(line.from)) continue;
    seen.add(line.from);
    const { status, owner } = h.marks;
    if (!pick && !status && !owner) continue;
    const person = owner ? ownerOf(owner, value.people) : null;
    const cls =
      status === "done" ? "cm-heading-done" : status === "cancelled" ? "cm-heading-cancelled" : "";
    if (cls) b.add(line.from, line.from, Decoration.line({ class: cls }));
    if (owner || pick)
      b.add(
        line.from,
        line.from,
        Decoration.widget({
          widget: new MarkWidget("owner", h.section, h.marks, person, pick),
          side: -1,
        }),
      );
    if (status || pick)
      b.add(
        line.to,
        line.to,
        Decoration.widget({
          widget: new MarkWidget("status", h.section, h.marks, null, pick),
          side: 1,
        }),
      );
  }
  return b.finish();
}

const pageMarks = StateField.define<{ value: PageMarks | null; deco: DecorationSet }>({
  create: () => ({ value: null, deco: Decoration.none }),
  update(v, tr) {
    for (const e of tr.effects)
      if (e.is(setPageMarks)) return { value: e.value, deco: build(tr.state, e.value) };
    if (!tr.docChanged || !v.value) return v;
    const value = {
      ...v.value,
      headings: v.value.headings.map((h) => ({ ...h, at: tr.changes.mapPos(h.at) })),
    };
    return { value, deco: build(tr.state, value) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

export const headingMarks = () => pageMarks;
