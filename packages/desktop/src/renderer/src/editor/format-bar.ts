import { syntaxTree } from "@codemirror/language";
import {
  type EditorState,
  type Extension,
  Facet,
  StateEffect,
  StateField,
} from "@codemirror/state";
import {
  type Command,
  EditorView,
  type Tooltip,
  type TooltipView,
  ViewPlugin,
  showTooltip,
} from "@codemirror/view";
import { keyLabel } from "../keys.ts";
import { insertLink, setHeading, toggleList, toggleMark } from "./commands.ts";
import { copyText, piecesOf, type Style } from "./inline-format.ts";

/**
 * The bar over a selection, as Google Docs, Notion and Quip have one: bold,
 * italic, struck and a link, then the three headings and the two lists. Each
 * button runs the command its shortcut runs (commands.ts), so nobody has to
 * know a shortcut or a Markdown mark to format text. In a table cell it has
 * only what fits in a cell: the first four.
 */

/** Whether the page has the bar, so a table cell on it has one too. */
export const formatBarOn = Facet.define<boolean, boolean>({
  combine: (values) => values.some(Boolean),
});

const CODE = new Set(["FencedCode", "CodeBlock", "InlineCode"]);
const HEADING = /^(#{1,6})[ \t]/;
const LIST = /^\s*(?:([-*+])|\d+[.)])[ \t]/;
/** Past this much text, the bar doesn't read the selection to light its buttons. */
const MOST = 4000;

export type BarState = {
  /** Styles every word of the selection has. */
  styles: Set<Style>;
  /** The heading level of the selection's first line, or 0. */
  heading: number;
  list: "bullet" | "number" | null;
};

/** What the bar shows for this selection, or null when there is no bar: nothing selected, or code. */
export function barStateFor(state: EditorState): BarState | null {
  const sel = state.selection.main;
  if (state.readOnly || sel.empty || state.selection.ranges.length > 1) return null;
  for (let n = syntaxTree(state).resolveInner(sel.from, 1); n.parent; n = n.parent)
    if (CODE.has(n.name)) return null;
  const line = state.doc.lineAt(sel.from).text;
  const list = LIST.exec(line);
  let styles: Set<Style> | null = null;
  const markdown = sel.to - sel.from > MOST ? null : copyText(state, sel.from, sel.to);
  for (const text of markdown?.split(state.lineBreak) ?? []) {
    for (const piece of piecesOf(text)) {
      if (piece.text.trim() === "") continue;
      const now: Set<Style> = styles ?? new Set(piece.styles);
      styles = new Set([...now].filter((s) => piece.styles.has(s)));
    }
  }
  return {
    styles: styles ?? new Set(),
    heading: HEADING.exec(line)?.[1]?.length ?? 0,
    list: list ? (list[1] ? "bullet" : "number") : null,
  };
}

type Button = {
  id: string;
  label: string;
  keys: string;
  face: () => Node;
  run: Command;
  on: (s: BarState) => boolean;
};

const glyph =
  (text: string, style: Partial<CSSStyleDeclaration> = {}) =>
  () => {
    const span = document.createElement("span");
    span.textContent = text;
    Object.assign(span.style, style);
    return span;
  };

const SVG = "http://www.w3.org/2000/svg";
const icon =
  (draw: (svg: SVGElement, el: (tag: string, a: Record<string, string>) => SVGElement) => void) =>
  () => {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.4");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    draw(svg, (tag, attrs) => {
      const el = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      svg.append(el);
      return el;
    });
    return svg;
  };
const lines = (el: (tag: string, a: Record<string, string>) => SVGElement) => {
  for (const y of ["4", "8", "12"]) el("path", { d: `M6.5 ${y}h7.5` });
};

/** A heading again makes the line body text, as the button for a style takes it off. */
const heading =
  (level: number): Command =>
  (view) =>
    setHeading(barStateFor(view.state)?.heading === level ? 0 : level)(view);

const INLINE: Button[] = [
  {
    id: "bold",
    label: "Bold",
    keys: "⌘B",
    face: glyph("B", { fontWeight: "800" }),
    run: toggleMark("**"),
    on: (s) => s.styles.has("bold"),
  },
  {
    id: "italic",
    label: "Italic",
    keys: "⌘I",
    face: glyph("I", { fontStyle: "italic", fontFamily: "var(--font-doc)", fontSize: "15px" }),
    run: toggleMark("*"),
    on: (s) => s.styles.has("italic"),
  },
  {
    id: "strike",
    label: "Strikethrough",
    keys: "⇧⌘X",
    face: glyph("S", { textDecoration: "line-through" }),
    run: toggleMark("~~"),
    on: (s) => s.styles.has("strike"),
  },
  {
    id: "link",
    label: "Link",
    keys: "⌘K",
    // The same link as on the doc's path bar (regions/Icons.tsx).
    face: icon((_svg, el) => {
      el("path", {
        d: "M6.75 9.25a2.5 2.5 0 0 0 3.54 0l2.12-2.12a2.5 2.5 0 0 0-3.54-3.54l-.7.7M9.25 6.75a2.5 2.5 0 0 0-3.54 0L3.59 8.87a2.5 2.5 0 0 0 3.54 3.54l.7-.7",
      });
    }),
    run: insertLink,
    on: () => false,
  },
];

const BLOCK: Button[] = [
  ...[1, 2, 3].map((level): Button => ({
    id: `h${String(level)}`,
    label: `Heading ${String(level)}`,
    keys: `⌥⌘${String(level)}`,
    face: glyph(`H${String(level)}`, { fontSize: "12px", letterSpacing: "-0.2px" }),
    run: heading(level),
    on: (s) => s.heading === level,
  })),
  {
    id: "bullets",
    label: "Bulleted list",
    keys: "⇧⌘8",
    face: icon((_svg, el) => {
      for (const y of ["4", "8", "12"])
        el("circle", { cx: "3", cy: y, r: "0.9", fill: "currentColor", stroke: "none" });
      lines(el);
    }),
    run: toggleList("bullet"),
    on: (s) => s.list === "bullet",
  },
  {
    id: "numbers",
    label: "Numbered list",
    keys: "⇧⌘7",
    face: icon((_svg, el) => {
      ["1", "2", "3"].forEach((n, i) => {
        const t = el("text", {
          x: "1.4",
          y: String(5.6 + i * 4),
          "font-size": "4.6",
          "font-weight": "700",
          fill: "currentColor",
          stroke: "none",
        });
        t.textContent = n;
      });
      lines(el);
    }),
    run: toggleList("number"),
    on: (s) => s.list === "number",
  },
];

function barView(view: EditorView, groups: Button[][]): TooltipView {
  const dom = document.createElement("div");
  dom.className = "cm-lp-format-bar";
  dom.setAttribute("role", "toolbar");
  dom.setAttribute("aria-label", "Formatting");
  const made: [Button, HTMLButtonElement][] = [];
  groups.forEach((group, i) => {
    if (i > 0) {
      const sep = document.createElement("span");
      sep.className = "cm-lp-format-sep";
      dom.append(sep);
    }
    for (const b of group) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cm-lp-format-button";
      button.dataset.format = b.id;
      button.title = `${b.label} ${keyLabel(b.keys)}`;
      button.setAttribute("aria-label", b.label);
      button.append(b.face());
      // The press must not take the selection from the text.
      button.addEventListener("mousedown", (e) => {
        e.preventDefault();
      });
      button.addEventListener("click", () => {
        b.run(view);
        if (b.id !== "link") view.focus();
      });
      dom.append(button);
      made.push([b, button]);
    }
  });
  const light = (state: EditorState) => {
    const s = barStateFor(state);
    for (const [b, button] of made)
      button.setAttribute("aria-pressed", String(s !== null && b.on(s)));
  };
  light(view.state);
  // A button must stay under the pointer that pressed it: a heading makes its
  // line taller and moves the selection, so while the pointer is on the bar the
  // bar stays where it was, and goes to the selection when the pointer leaves.
  let hovered = false;
  let kept: ReturnType<EditorView["coordsAtPos"]> = null;
  dom.addEventListener("mouseenter", () => {
    hovered = true;
  });
  dom.addEventListener("mouseleave", () => {
    hovered = false;
    view.requestMeasure();
  });
  return {
    dom,
    offset: { x: -6, y: 6 },
    getCoords(pos) {
      if (!hovered || !kept) kept = view.coordsAtPos(pos);
      // Null, for a selection scrolled out of sight, hides the bar, as the editor does for any pop-up.
      return kept as NonNullable<typeof kept>;
    },
    update(u) {
      if (u.docChanged || u.selectionSet) light(u.state);
    },
  };
}

const setFocused = StateEffect.define<boolean>();

function bar(blocks: boolean): Extension {
  // One function for the bar's whole life: the editor keeps a pop-up whose `create` is the same.
  const create = (view: EditorView) => barView(view, blocks ? [INLINE, BLOCK] : [INLINE]);
  const field = StateField.define<{ focused: boolean; tip: Tooltip | null }>({
    create: () => ({ focused: false, tip: null }),
    update(value, tr) {
      let focused = value.focused;
      for (const e of tr.effects) if (e.is(setFocused)) focused = e.value;
      if (focused === value.focused && !tr.docChanged && !tr.selection) return value;
      // Only over text being worked on: a selection left behind in a page that lost focus has none.
      if (!focused || !barStateFor(tr.state)) return { focused, tip: null };
      const pos = tr.state.selection.main.from;
      if (value.tip?.pos === pos) return { focused, tip: value.tip };
      return { focused, tip: { pos, above: true, create } };
    },
    provide: (f) => showTooltip.from(f, (v) => v.tip),
  });
  return [
    field,
    formatBarOn.of(true),
    EditorView.focusChangeEffect.of((_, focusing) => setFocused.of(focusing)),
    hiddenWhileSelecting,
  ];
}

/** While the mouse is down the selection is still being made: the bar waits for the release. */
const hiddenWhileSelecting = ViewPlugin.fromClass(
  class {
    readonly view: EditorView;
    constructor(view: EditorView) {
      this.view = view;
      view.contentDOM.addEventListener("mousedown", this.down);
    }
    down = (e: MouseEvent) => {
      // A press on a bar is a click on it, not a selection: a table cell's bar sits inside the page's text.
      if (e.target instanceof Element && e.target.closest(".cm-lp-format-bar")) return;
      this.view.dom.classList.add("cm-lp-selecting");
      window.addEventListener("mouseup", this.up, { once: true });
    };
    up = () => {
      this.view.dom.classList.remove("cm-lp-selecting");
    };
    destroy() {
      this.view.contentDOM.removeEventListener("mousedown", this.down);
      window.removeEventListener("mouseup", this.up);
      this.up();
    }
  },
);

/** The page's bar: styles, a link, headings and lists. */
export const formatBar: Extension = bar(true);
/** A table cell's bar: styles and a link. */
export const cellFormatBar: Extension = bar(false);
