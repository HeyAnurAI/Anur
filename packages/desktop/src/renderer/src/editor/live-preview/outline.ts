import { syntaxTree } from "@codemirror/language";
import type { EditorState, Range } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";

/**
 * The page past the third heading level, drawn as an outline (Duy, 2026-12-02):
 * a level 4, 5 or 6 heading is a row with a dot, set in a step for each level
 * below 4, and everything under it is set in one step more, with a thin line
 * down from each row's dot to the end of its branch. Levels 4 to 6 look alike
 * as headings, so the steps and lines say which is under which. The file keeps
 * its headings; only the page draws them this way.
 */

/** The first heading level drawn as an outline row. */
export const OUTLINE_FROM = 4;
/** One step of the outline, in pixels: a row's dot sits in it, so its name lines up with the text under it. */
export const OUTLINE_STEP = 24;
/** Where a row's dot is, from the left of its step: its line runs down from here. */
const DOT_AT = 4;

class RowDot extends WidgetType {
  override eq() {
    return true;
  }
  toDOM() {
    const dot = document.createElement("span");
    dot.className = "cm-lp-row-dot";
    dot.setAttribute("aria-hidden", "true");
    return dot;
  }
  override ignoreEvent() {
    return false;
  }
}
const rowDot = Decoration.widget({ widget: new RowDot(), side: -1 });

/** The lines down the left of a line, one under each row it is in, by the rows' levels. */
function rails(levels: readonly number[]): string {
  return levels
    .map((level) => {
      const x = (level - OUTLINE_FROM) * OUTLINE_STEP + DOT_AT;
      return `linear-gradient(var(--rule), var(--rule)) ${String(x)}px 0 / 1px 100% no-repeat`;
    })
    .join(", ");
}

function lineStyle(indent: number, rows: readonly number[]): Decoration {
  const style = [`--lp-indent: ${String(indent)}px`];
  if (rows.length) style.push(`--lp-rails: ${rails(rows)}`);
  return Decoration.line({ class: "cm-lp-in-outline", attributes: { style: style.join("; ") } });
}

/** Each top-level heading's level, by the number of the line it starts on. */
function headingLines(state: EditorState): Map<number, number> {
  const out = new Map<number, number>();
  const top = syntaxTree(state).topNode;
  for (let n = top.firstChild; n; n = n.nextSibling) {
    const m = /^(?:ATX|Setext)Heading(\d)$/.exec(n.name);
    if (m) out.set(state.doc.lineAt(n.from).number, Number(m[1]));
  }
  return out;
}

export function outlineDecorations(state: EditorState): DecorationSet {
  const { doc } = state;
  const headings = headingLines(state);
  const starts = [...headings.keys()];
  const out: Range<Decoration>[] = [];
  /** Each row's line runs from under its dot to its branch's last line of text, never on into blank lines. */
  const lastText = new Map<number, number>();
  starts.forEach((h, i) => {
    const level = headings.get(h) ?? 0;
    if (level < OUTLINE_FROM) return;
    let end = doc.lines;
    for (const next of starts.slice(i + 1))
      if ((headings.get(next) ?? 0) <= level) {
        end = next - 1;
        break;
      }
    while (end > h && doc.line(end).text.trim() === "") end--;
    lastText.set(h, end);
  });
  /** The rows the line is under, the nearest last: their line numbers and levels. */
  const under: { line: number; level: number }[] = [];
  const railsAt = (n: number) =>
    under
      .filter((r) => r.level >= OUTLINE_FROM && n <= (lastText.get(r.line) ?? 0))
      .map((r) => r.level);
  for (let n = 1; n <= doc.lines; n++) {
    const ln = doc.line(n);
    const heading = headings.get(n);
    if (heading !== undefined) {
      while ((under.at(-1)?.level ?? 0) >= heading) under.pop();
      const rows = railsAt(n);
      under.push({ line: n, level: heading });
      if (heading < OUTLINE_FROM) continue;
      // A row has the half-line gap text has above it, not a heading's full line.
      if (n > 1 && doc.line(n - 1).length === 0)
        out.push(Decoration.line({ class: "cm-lp-gap" }).range(doc.line(n - 1).from));
      out.push(
        lineStyle((heading - OUTLINE_FROM) * OUTLINE_STEP, rows).range(ln.from),
        Decoration.line({ class: "cm-lp-row" }).range(ln.from),
        rowDot.range(ln.from),
      );
      continue;
    }
    const level = under.at(-1)?.level ?? 0;
    if (level >= OUTLINE_FROM)
      out.push(lineStyle((level - OUTLINE_FROM + 1) * OUTLINE_STEP, railsAt(n)).range(ln.from));
  }
  return Decoration.set(out, true);
}

const outlinePlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = outlineDecorations(view.state);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || syntaxTree(u.startState) !== syntaxTree(u.state))
        this.decorations = outlineDecorations(u.state);
    }
  },
  { decorations: (p) => p.decorations },
);

const outlineTheme = EditorView.theme({
  // Set in by a margin, so a code block's or a quote's own padding stays as it is;
  // the lines are drawn in that margin.
  ".cm-line.cm-lp-in-outline": {
    position: "relative",
    marginLeft: "var(--lp-indent)",
  },
  ".cm-line.cm-lp-in-outline::before": {
    content: '""',
    position: "absolute",
    top: "0",
    bottom: "0",
    left: "calc(-1 * var(--lp-indent))",
    width: "var(--lp-indent)",
    background: "var(--lp-rails, none)",
    pointerEvents: "none",
  },
  // A row reads as a line of the outline, at the text's size, not a big heading.
  // At text size; each level keeps its own weight, grey and italic, as in Headings (Harshit, 2026-12-02).
  ".cm-lp-row, .cm-lp-row span": { fontSize: "1em", lineHeight: "inherit" },
  ".cm-lp-row-dot": {
    display: "inline-block",
    width: `${String(OUTLINE_STEP)}px`,
    verticalAlign: "baseline",
  },
  ".cm-lp-row-dot::before": {
    content: '""',
    display: "inline-block",
    width: "7px",
    height: "7px",
    marginLeft: `${String(DOT_AT - 3.5)}px`,
    borderRadius: "50%",
    backgroundColor: "var(--graphite)",
    verticalAlign: "0.15em",
  },
});

/** The page's outline past the third heading level; the page's own, not a box's card. */
export const pageOutline = [outlinePlugin, outlineTheme];
