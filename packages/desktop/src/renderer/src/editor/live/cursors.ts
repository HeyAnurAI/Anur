import { type Extension, type Range } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";

/**
 * Teammates' cursors on the page (docs/live-typing.md): a thin bar where
 * each one is typing, their name above it, and their selection washed in
 * their colour, as Google Docs shows them. Colours are the brand's four.
 */

export const COLOURS = ["blue", "green", "amber", "red"] as const;
export type Colour = (typeof COLOURS)[number];

/** A person's colour, the same on every Mac: worked out from their name. */
export function colourOf(name: string): Colour {
  let sum = 0;
  for (const ch of name) sum = (sum * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return COLOURS[sum % COLOURS.length] ?? "blue";
}

type Shown = { name: string; colour: Colour };
type Place = { anchor: unknown; head: unknown };

const isColour = (c: unknown): c is Colour => COLOURS.includes(c as Colour);

class Caret extends WidgetType {
  constructor(
    private readonly who: Shown,
    /** Where it is: a move draws it again, so the name shows for a moment each time. */
    private readonly head: number,
  ) {
    super();
  }
  override eq(other: Caret) {
    return (
      other.head === this.head &&
      other.who.name === this.who.name &&
      other.who.colour === this.who.colour
    );
  }
  toDOM() {
    const caret = document.createElement("span");
    caret.className = `cm-live-caret cm-live-${this.who.colour}`;
    caret.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "cm-live-name";
    name.textContent = this.who.name;
    caret.append(name);
    return caret;
  }
  override ignoreEvent() {
    return true;
  }
}

export function liveCursors(ytext: Y.Text, awareness: Awareness): Extension {
  const ydoc = ytext.doc;
  if (!ydoc) return [];
  const me = ydoc.clientID;

  const at = (place: unknown): number | null => {
    if (!place) return null;
    const abs = Y.createAbsolutePositionFromRelativePosition(
      Y.createRelativePositionFromJSON(place),
      ydoc,
    );
    return abs && abs.type === ytext ? abs.index : null;
  };

  const build = (view: EditorView): DecorationSet => {
    const marks: Range<Decoration>[] = [];
    const len = view.state.doc.length;
    for (const [id, state] of awareness.getStates()) {
      if (id === me) continue;
      const user = state.user as { name?: unknown; colour?: unknown } | undefined;
      const cursor = state.cursor as Place | null | undefined;
      if (!cursor || typeof user?.name !== "string") continue;
      const anchor = at(cursor.anchor);
      const head = at(cursor.head);
      if (anchor === null || head === null || anchor > len || head > len) continue;
      const who: Shown = { name: user.name, colour: isColour(user.colour) ? user.colour : "blue" };
      const from = Math.min(anchor, head);
      const to = Math.max(anchor, head);
      if (from < to) {
        marks.push(
          Decoration.mark({ class: `cm-live-selection cm-live-${who.colour}` }).range(from, to),
        );
      }
      marks.push(
        Decoration.widget({ widget: new Caret(who, head), side: head < anchor ? -1 : 1 }).range(
          head,
        ),
      );
    }
    return Decoration.set(marks, true);
  };

  const plugin = ViewPlugin.define(
    (view: EditorView) => {
      let pending = false;
      // A teammate moved: draw again, outside any update the page is in the middle of.
      const onMoved = ({ added, updated, removed }: Record<string, number[]>) => {
        const others = [...(added ?? []), ...(updated ?? []), ...(removed ?? [])].some(
          (id) => id !== me,
        );
        if (!others || pending) return;
        pending = true;
        queueMicrotask(() => {
          pending = false;
          if (live) view.dispatch({});
        });
      };
      let live = true;
      awareness.on("change", onMoved);
      const tell = () => {
        const sel = view.state.selection.main;
        const mark = (pos: number): unknown =>
          Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(ytext, pos));
        // Shown while the page is where this person's typing would go, even with
        // another app in front, as Google Docs keeps a collaborator's cursor.
        const onPage = view.root.activeElement === view.contentDOM;
        const place: Place | null = onPage
          ? { anchor: mark(sel.anchor), head: mark(sel.head) }
          : null;
        const now = awareness.getLocalState()?.cursor as Place | null | undefined;
        if (JSON.stringify(now ?? null) !== JSON.stringify(place)) {
          awareness.setLocalStateField("cursor", place);
        }
      };
      const value = {
        decorations: build(view),
        update(u: ViewUpdate) {
          if (u.selectionSet || u.docChanged || u.focusChanged) tell();
          value.decorations = build(u.view);
        },
        destroy() {
          live = false;
          awareness.off("change", onMoved);
          awareness.setLocalStateField("cursor", null);
        },
      };
      return value;
    },
    { decorations: (v) => v.decorations },
  );

  return [plugin, cursorTheme];
}

const colourRules: Record<string, Record<string, string>> = {};
for (const c of COLOURS) {
  colourRules[`.cm-live-caret.cm-live-${c}`] = { borderLeftColor: `var(--${c})` };
  colourRules[`.cm-live-caret.cm-live-${c} .cm-live-name`] = { backgroundColor: `var(--${c})` };
  colourRules[`.cm-live-selection.cm-live-${c}`] = { backgroundColor: `var(--${c}-wash)` };
}

const cursorTheme = EditorView.baseTheme({
  // No width of its own: a teammate's cursor never moves the text it sits in.
  ".cm-live-caret": {
    position: "relative",
    borderLeft: "2px solid",
    marginLeft: "-1px",
    marginRight: "-1px",
    pointerEvents: "none",
  },
  ".cm-live-name": {
    position: "absolute",
    left: "-2px",
    bottom: "100%",
    padding: "0 4px",
    borderRadius: "3px 3px 3px 0",
    color: "var(--sheet)",
    font: "600 10px/14px var(--font-ui)",
    whiteSpace: "nowrap",
    userSelect: "none",
    // Shown when the cursor moves, then out of the way of the line above, as in Google Docs.
    animation: "cm-live-name-out 0.4s ease 2.5s forwards",
  },
  "@keyframes cm-live-name-out": { to: { opacity: "0" } },
  ...colourRules,
});
