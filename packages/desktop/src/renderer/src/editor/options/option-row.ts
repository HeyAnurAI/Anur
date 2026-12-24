import {
  Facet,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type EditorState,
} from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import type { ThreadView } from "../../../../shared/ipc-contract.ts";
import { pageOptionRows, type PageOption, type PageOptionRow } from "../../layout/page-options.ts";
import { drawMarkdown, sectionFor, treeOf } from "../previews/preview-widget.ts";
import { pagePath } from "../bases/base-widget.ts";

/**
 * A chat's options on the page (2026-12-24; mock: AnurObsidian `engineering/mocks/Mock -
 * Options on the Page.html`, A): one row under the section they are for, the chat's name
 * and a dashed pill for each, as the map draws them. A pill's card has its text, with
 * Keep, Drop and Explore this.
 *
 * The row is a widget, never text: it isn't in the file, in Source, in a copy or in what
 * any agent is given. Which options show is the map's own rule (`layout/page-options.ts`).
 */

export type OptionActions = {
  /** Keep, Drop or Explore this on an option: what its box on the map does. */
  press: (thread: string, option: string, act: "use" | "skip" | "explore") => void;
  /** The chat's name was clicked: open it beside the page. */
  open: (thread: string) => void;
};

export const optionActions = Facet.define<OptionActions, OptionActions | null>({
  combine: (values) => values[0] ?? null,
});

type State = { threads: readonly ThreadView[]; unfolded: ReadonlySet<string> };

/** The doc's chats, as last listed: their open options are drawn. */
export const setOptionThreads = StateEffect.define<readonly ThreadView[]>();
/** Open or shut one "N not picked" chip. */
const toggleFold = StateEffect.define<string>();

export const optionState = StateField.define<State>({
  create: () => ({ threads: [], unfolded: new Set() }),
  update(value, tr) {
    let next = value;
    for (const e of tr.effects) {
      if (e.is(setOptionThreads)) next = { ...next, threads: e.value };
      else if (e.is(toggleFold)) {
        const unfolded = new Set(next.unfolded);
        if (!unfolded.delete(e.value)) unfolded.add(e.value);
        next = { ...next, unfolded };
      }
    }
    return next;
  },
});

/** The rows, worked out again only when the chats, the folds or the headings change, never per key. */
let cached: {
  threads: unknown;
  unfolded: unknown;
  headings: string;
  rows: PageOptionRow[];
} | null = null;
export function optionRowsOf(state: EditorState): PageOptionRow[] {
  const field = state.field(optionState, false);
  if (!field || field.threads.length === 0) return [];
  const tree = treeOf(state);
  const headings = tree.sections.map((s) => s.path.join("\u0000")).join("\u0001");
  if (
    cached?.threads !== field.threads ||
    cached.unfolded !== field.unfolded ||
    cached.headings !== headings
  )
    cached = {
      threads: field.threads,
      unfolded: field.unfolded,
      headings,
      rows: pageOptionRows({
        tree,
        threads: field.threads,
        docPath: state.facet(pagePath),
        unfolded: field.unfolded,
        writable: !state.readOnly,
      }),
    };
  return cached.rows;
}

function decorations(state: EditorState): DecorationSet {
  const rows = optionRowsOf(state);
  if (rows.length === 0) return Decoration.none;
  const found: { at: number; row: PageOptionRow }[] = [];
  for (const row of rows) {
    const s = sectionFor(state, row.path);
    if (!s) continue;
    // After the section's own text, above its first subsection: the last line with words in it.
    const first = state.doc.lineAt(s.headingRange?.from ?? s.ownRange.from);
    let line = state.doc.lineAt(
      Math.max(first.from, Math.min(s.ownRange.to, state.doc.length) - 1),
    );
    while (line.number > first.number && !line.text.trim()) line = state.doc.line(line.number - 1);
    found.push({ at: line.to, row });
  }
  found.sort((a, b) => a.at - b.at);
  const builder = new RangeSetBuilder<Decoration>();
  for (const f of found)
    builder.add(
      f.at,
      f.at,
      Decoration.widget({ widget: new OptionRowWidget(f.row), block: true, side: 3 }),
    );
  return builder.finish();
}

/** Drawn on the page as read, not in Source: the field is the page's whichever shows. */
export const optionDecorations = EditorView.decorations.compute(["doc", optionState], decorations);

function button(label: string, kind: string, title: string, onClick: () => void) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `cm-option-button${kind ? ` ${kind}` : ""}`;
  b.textContent = label;
  if (title) b.title = title;
  // The editor keeps its cursor: a press here is never a click into the text.
  b.addEventListener("mousedown", (e) => {
    e.preventDefault();
  });
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

class OptionRowWidget extends WidgetType {
  constructor(readonly row: PageOptionRow) {
    super();
  }
  override eq(o: OptionRowWidget) {
    return JSON.stringify(o.row) === JSON.stringify(this.row);
  }
  override get estimatedHeight() {
    return 40;
  }
  toDOM(view: EditorView) {
    const { row } = this;
    const actions = view.state.facet(optionActions);
    const wrap = document.createElement("div");
    wrap.className = "cm-option-row";
    wrap.contentEditable = "false";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", `Options from the chat ${row.label}: not in the doc yet`);
    // Shut, a fold is the whole row: the chat's name comes back with the options it opens.
    if (row.options.length > 0) {
      const from = document.createElement("button");
      from.type = "button";
      from.className = "cm-option-from";
      from.textContent = row.label;
      from.title = "Open the chat";
      from.addEventListener("mousedown", (e) => {
        e.preventDefault();
      });
      from.addEventListener("click", () => actions?.open(row.thread));
      wrap.append(from);
    }
    for (const o of row.options) wrap.append(this.pill(o, wrap, actions));
    if (row.fold) {
      const { id, count, open } = row.fold;
      wrap.append(
        button(open ? "Fold" : `${String(count)} not picked`, "fold", "", () => {
          view.dispatch({ effects: toggleFold.of(id) });
        }),
      );
    }
    return wrap;
  }
  private pill(o: PageOption, wrap: HTMLElement, actions: OptionActions | null) {
    const pill = document.createElement("span");
    pill.className = `cm-option${o.passed ? " passed" : ""}${o.exploring ? " exploring" : ""}`;
    pill.tabIndex = 0;
    pill.setAttribute("role", "button");
    const name = document.createElement("span");
    name.className = "cm-option-name";
    name.textContent = o.exploring ? `${o.title} · exploring…` : o.title;
    // The card opens on hover; a click keeps it open until a click elsewhere.
    const card = document.createElement("span");
    card.className = "cm-option-card";
    const text = document.createElement("div");
    text.className = "cm-option-text cm-preview-content";
    drawMarkdown(text, o.text);
    const box = document.createElement("div");
    box.className = "cm-option-card-box";
    box.append(text);
    card.append(box);
    const acts = document.createElement("div");
    acts.className = "cm-option-acts";
    const press = (act: "use" | "skip" | "explore") => () => actions?.press(o.thread, o.id, act);
    if (o.keep)
      acts.append(
        button("Keep", "primary", "Puts it in the doc, under this section", press("use")),
      );
    if (o.drop) acts.append(button("Drop", "", "", press("skip")));
    if (o.explore) acts.append(button("Explore this", "link", "", press("explore")));
    if (acts.childElementCount > 0) box.append(acts);
    card.addEventListener("mousedown", (e) => {
      e.stopPropagation();
    });
    card.addEventListener("click", (e) => {
      e.stopPropagation();
    });
    pill.append(name, card);
    const pin = () => {
      const on = !pill.classList.contains("on");
      for (const other of wrap.querySelectorAll(".cm-option.on")) other.classList.remove("on");
      if (!on) return;
      pill.classList.add("on");
      const away = (e: Event) => {
        if (e.target instanceof Node && pill.contains(e.target)) return;
        pill.classList.remove("on");
        document.removeEventListener("mousedown", away, true);
      };
      document.addEventListener("mousedown", away, true);
    };
    pill.addEventListener("mousedown", (e) => {
      e.preventDefault();
    });
    pill.addEventListener("click", pin);
    pill.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      pin();
    });
    return pill;
  }
  override ignoreEvent() {
    return true;
  }
}

const optionTheme = EditorView.baseTheme({
  ".cm-option-row": {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "8px",
    padding: "2px 0 10px",
    fontFamily: "var(--font-ui)",
    userSelect: "none",
    cursor: "default",
  },
  ".cm-option-from": {
    padding: "0",
    marginRight: "2px",
    border: "0",
    background: "none",
    color: "var(--graphite)",
    font: "italic 13px var(--font-doc)",
    cursor: "pointer",
  },
  ".cm-option-from:hover": {
    color: "var(--ink)",
    textDecoration: "underline",
    textUnderlineOffset: "3px",
  },
  // The map's idea: a dashed blue pill, not in the doc yet.
  ".cm-option": {
    position: "relative",
    display: "inline-flex",
    alignItems: "center",
    height: "28px",
    padding: "0 12px",
    border: "1.5px dashed var(--blue)",
    borderRadius: "999px",
    background: "var(--sheet)",
    color: "var(--blue)",
    fontSize: "13.5px",
    fontStyle: "italic",
    fontWeight: "500",
    whiteSpace: "nowrap",
    cursor: "pointer",
    outline: "none",
  },
  ".cm-option:hover, .cm-option.on, .cm-option:focus-visible": { background: "var(--blue-wash)" },
  ".cm-option.passed": { borderColor: "var(--pencil)", color: "var(--graphite)" },
  ".cm-option.passed:hover, .cm-option.passed.on": { background: "var(--hover)" },
  ".cm-option.exploring": { borderStyle: "solid" },
  // Its text and buttons, under it: no gap between them, so the pointer can cross.
  ".cm-option-card": {
    display: "none",
    position: "absolute",
    left: "-2px",
    top: "100%",
    zIndex: "5",
    width: "min(380px, 80vw)",
    paddingTop: "6px",
    font: "13px/1.5 var(--font-ui)",
    fontStyle: "normal",
    fontWeight: "400",
    whiteSpace: "normal",
    cursor: "default",
  },
  ".cm-option:hover .cm-option-card, .cm-option.on .cm-option-card": { display: "block" },
  ".cm-option-card-box": {
    padding: "12px 14px",
    border: "1px solid var(--rule)",
    borderRadius: "10px",
    background: "var(--sheet)",
    boxShadow: "0 6px 18px var(--shadow)",
  },
  ".cm-option-text": {
    maxHeight: "220px",
    overflowY: "auto",
    color: "var(--ink2)",
  },
  ".cm-option-text p": { margin: "0 0 8px" },
  ".cm-option-text ul": { margin: "0 0 8px", paddingLeft: "18px" },
  ".cm-option-acts": { display: "flex", alignItems: "center", gap: "6px", paddingTop: "4px" },
  ".cm-option-button": {
    height: "28px",
    padding: "0 12px",
    border: "1px solid var(--rule)",
    borderRadius: "8px",
    background: "var(--sheet)",
    color: "var(--ink)",
    font: "500 13px var(--font-ui)",
    cursor: "pointer",
  },
  ".cm-option-button:hover": { background: "var(--hover)" },
  ".cm-option-button.primary": {
    borderColor: "var(--ink)",
    background: "var(--ink)",
    color: "var(--sheet)",
  },
  ".cm-option-button.link": {
    marginLeft: "auto",
    padding: "0 4px",
    border: "0",
    color: "var(--blue)",
  },
  ".cm-option-button.link:hover": { background: "none", textDecoration: "underline" },
  ".cm-option-button.fold": {
    height: "24px",
    padding: "0 10px",
    border: "1px dashed var(--pencil)",
    borderRadius: "999px",
    color: "var(--graphite)",
    fontWeight: "400",
    fontSize: "12.5px",
  },
});

/** The chats' options, for a page with chats: the field always, its row only on the page as read. */
export const optionExtension = [optionState, optionTheme];
