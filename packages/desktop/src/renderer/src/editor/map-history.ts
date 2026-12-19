/**
 * One undo history for a doc: the page's. The map's own changes (marks, written at the
 * end of each heading, and box places, which aren't in the Markdown) go into it as
 * effects it knows how to reverse, so ⌘Z
 * takes back the last thing done, whether typed on the page or done on the map.
 */
import { history, historyField, invertedEffects, redo, undo } from "@codemirror/commands";
import { EditorState, StateEffect, Transaction, type Extension } from "@codemirror/state";
import { buildSectionTree, marksEdit, rollUp } from "@anur/core";
import { EditorView } from "@codemirror/view";
import { anur } from "../bridge.ts";
import { saveWidths } from "./table/widths-save.ts";

type Pos = { x: number; y: number };
/** A heading's marks as changed: a value set, null cleared. */
export type MarkValues = Readonly<Record<string, string | null>>;

/** A change the map makes outside the Markdown, with what it was before. */
export type MapStep =
  | {
      kind: "marks";
      path: string;
      items: readonly { id: string; before: MarkValues; after: MarkValues }[];
      /**
       * The parent tasks that rolled up with it (38.16), worked out once when it's first done
       * and shared with its undo and redo, which put each back as it was.
       */
      rolled?: { items: { id: string; before: MarkValues; after: MarkValues }[] | null };
      /** This is the undo of the step that set `rolled`: its parents go back to `before`. */
      back?: boolean;
    }
  | {
      kind: "places";
      path: string;
      before: Readonly<Record<string, Pos | null>>;
      after: Readonly<Record<string, Pos | null>>;
      why: "move" | "tidy" | "undo";
    }
  | {
      /** A table's columns dragged wider or narrower on the page, by the table's header row; null is none kept. */
      kind: "widths";
      path: string;
      before: Readonly<Record<string, readonly number[] | null>>;
      after: Readonly<Record<string, readonly number[] | null>>;
    };

export const mapStep = StateEffect.define<MapStep>();

/** The step that takes `s` back. */
export function invertStep(s: MapStep): MapStep {
  if (s.kind === "marks") {
    // One record of its parents, shared with the step it undoes (38.16).
    const rolled = s.rolled ?? { items: null };
    (s as { rolled?: typeof rolled }).rolled = rolled;
    return {
      ...s,
      items: s.items.map((i) => ({ id: i.id, before: i.after, after: i.before })),
      rolled,
      back: !s.back,
    };
  }
  if (s.kind === "widths") return { ...s, before: s.after, after: s.before };
  return { ...s, before: s.after, after: s.before, why: "undo" };
}

/**
 * Marks written at the end of their headings by the page's editor, the doc's one
 * writer while it's open: the map's IDs are read for the page's text first. The
 * step in the history takes them back, so the text change itself isn't kept there.
 */
function writeMarks(view: EditorView, step: Extract<MapStep, { kind: "marks" }>) {
  const text = view.state.doc.toString();
  void anur.call("map:read", { path: step.path, text }).then(({ ids }) => {
    // Typed into since: read again for the text as it is now.
    if (view.state.doc.toString() !== text) {
      writeMarks(view, step);
      return;
    }
    const sections = buildSectionTree(text, {
      fileName: step.path.split("/").pop() ?? step.path,
    }).sections;
    // The parent tasks of those whose status this sets follow them (38.16): worked out the
    // first time, then replayed by its undo and redo, so each goes back exactly. A parent set
    // here keeps what it was set to.
    const rolled = step.rolled ?? { items: null };
    (step as { rolled?: typeof rolled }).rolled = rolled;
    if (rolled.items === null) {
      const changed = step.items.flatMap((it) =>
        "status" in it.after && ids.indexOf(it.id) > 0 ? [ids.indexOf(it.id)] : [],
      );
      const set = new Map(step.items.map((it) => [ids.indexOf(it.id), it.after] as const));
      const after = buildSectionTree(
        sections.reduceRight((t, s) => {
          const patch = set.get(s.index);
          const e = patch && s.index > 0 ? marksEdit(t, s, patch) : null;
          return e ? t.slice(0, e.from) + e.insert + t.slice(e.to) : t;
        }, text),
        { fileName: step.path.split("/").pop() ?? step.path },
      );
      const known = new Set(step.items.map((it) => it.id));
      const ups = changed.length ? rollUp(after, changed) : [];
      // Recorded as the first-done step sees them, so its undo reads them the other way round.
      rolled.items = ups.flatMap((u) => {
        const id = ids[u.index];
        if (!id || known.has(id)) return [];
        const was = { status: u.before };
        const now = { status: u.after };
        return [step.back ? { id, before: now, after: was } : { id, before: was, after: now }];
      });
    }
    const parents = rolled.items.map((p) => (step.back ? p.before : p.after));
    const parentIds = rolled.items.map((p) => p.id);
    const changes = [
      ...step.items.map((it) => ({ id: it.id, patch: it.after })),
      ...parentIds.map((id, i) => ({ id, patch: parents[i] ?? {} })),
    ].flatMap(({ id, patch }) => {
      const s = sections[ids.indexOf(id)];
      const edit = s && s.index > 0 ? marksEdit(text, s, patch) : null;
      return edit ? [edit] : [];
    });
    if (changes.length)
      view.dispatch({
        changes,
        annotations: Transaction.addToHistory.of(false),
        userEvent: "input.marks",
      });
    window.dispatchEvent(new CustomEvent("anur:marks-changed", { detail: { path: step.path } }));
  });
}

/** The step, made real: marks into the doc, places and table widths in `.anur`, and told to any map showing that doc. */
function apply(step: MapStep, text: string, view: EditorView | null = null) {
  if (step.kind === "marks" && view) writeMarks(view, step);
  else if (step.kind === "marks") {
    for (const it of step.items)
      void anur
        .call("map:mark", { path: step.path, text, section: it.id, ...it.after })
        .then(() =>
          window.dispatchEvent(
            new CustomEvent("anur:marks-changed", { detail: { path: step.path } }),
          ),
        );
  } else if (step.kind === "widths") {
    saveWidths(step.path, text, step.after);
  } else {
    void anur.call("map:save", {
      path: step.path,
      text,
      positions: { ...step.after },
      why: step.why,
    });
  }
  window.dispatchEvent(new CustomEvent<MapStep>("anur:map-step", { detail: step }));
}

/**
 * What a chat did along with an edit to the page, so the chat follows when ⌘Z takes
 * the edit back or ⇧⌘Z does it again: an option used, a proposed edit applied, an
 * agent's edit that landed by itself, or a step taken off the map.
 */
export type ChatAct =
  | {
      type: "option";
      thread: string;
      path: string;
      option: string;
      how: "replace" | "subsection" | "also";
    }
  | { type: "preview"; thread: string; path: string; before: unknown[]; after: unknown[] }
  | { type: "landed"; thread: string; path: string; section: string[] }
  | { type: "step-off"; thread: string; path: string; action: string; off: boolean }
  /** A chat closed from the map by Delete (map-delete.ts): ⌘Z opens it again. */
  | { type: "closed"; thread: string; path: string };

/** A chat act, done (as it first was) or undone. */
type ChatStep = { act: ChatAct; done: boolean };
const chatStep = StateEffect.define<ChatStep>();

/** Told on `anur:chat-step` when ⌘Z or ⇧⌘Z reaches a chat act: the chat makes it so. */
export type ChatStepEvent = ChatStep & { text: string };

/** The chat acts an undo or redo reaches, in what they now are; none for the first doing. */
export const chatStepsIn = (tr: Transaction): ChatStep[] =>
  tr.isUserEvent("undo") || tr.isUserEvent("redo")
    ? tr.effects.flatMap((e) => (e.is(chatStep) ? [e.value] : []))
    : [];

/** The effect that keeps `act` with the edit it goes with: dispatch it in that edit's transaction. */
export const chatDid = (act: ChatAct) => chatStep.of({ act, done: true });

/** The group the edits dispatched now belong to: taken back and redone together. */
let joining: number | null = null;
let groups = 0;
const stepGroup = StateEffect.define<number>();

/** The page's history, with the map's steps in it. Use in place of `history()`. */
export function docHistory(): Extension {
  return [
    history(),
    // Inside asOneStep, each edit carries its group, kept with it in the history.
    EditorState.transactionExtender.of((tr) =>
      joining !== null && (tr.docChanged || tr.effects.some((e) => e.is(mapStep) || e.is(chatStep)))
        ? { effects: stepGroup.of(joining) }
        : null,
    ),
    invertedEffects.of((tr) =>
      tr.effects.flatMap((e): StateEffect<unknown>[] =>
        e.is(mapStep)
          ? [mapStep.of(invertStep(e.value))]
          : e.is(chatStep)
            ? [chatStep.of({ ...e.value, done: !e.value.done })]
            : e.is(stepGroup)
              ? [stepGroup.of(e.value)]
              : [],
      ),
    ),
    // Done, undone or redone, a map step is applied as it says.
    EditorView.updateListener.of((u) => {
      for (const tr of u.transactions) {
        for (const step of stepsIn(tr)) apply(step, u.state.doc.toString(), u.view);
        for (const step of chatStepsIn(tr))
          window.dispatchEvent(
            new CustomEvent<ChatStepEvent>("anur:chat-step", {
              detail: { ...step, text: u.state.doc.toString() },
            }),
          );
      }
    }),
  ];
}

/** The map steps a transaction carries: what to apply once it lands. */
export const stepsIn = (tr: Transaction): MapStep[] =>
  tr.effects.flatMap((e) => (e.is(mapStep) ? [e.value] : []));

/** The group of the step ⌘Z (done) or ⇧⌘Z (undone) would take next, if it has one. */
function nextGroup(state: EditorState, side: "done" | "undone"): number | null {
  // The history's own events; read, never changed.
  const h = state.field(historyField, false) as
    Record<"done" | "undone", { effects?: readonly StateEffect<unknown>[] }[]> | undefined;
  const effects = h?.[side].at(-1)?.effects ?? [];
  for (const e of effects) if (e.is(stepGroup)) return e.value;
  return null;
}

function whole(cmd: typeof undo, side: "done" | "undone") {
  return (view: EditorView): boolean => {
    const group = nextGroup(view.state, side);
    if (!cmd(view)) return false;
    if (group !== null) while (nextGroup(view.state, side) === group && cmd(view));
    return true;
  };
}
/** Undo: the last step, all of it when several edits went as one. */
export const undoStep = whole(undo, "done");
/** Redo: the next step, all of it. */
export const redoStep = whole(redo, "undone");

/** Do a map change as one step ⌘Z takes back; with no page to keep it, it is only applied. */
export function changeMap(view: EditorView | null, step: MapStep) {
  if (view) view.dispatch({ effects: mapStep.of(step) });
  else apply(step, "");
}

/** Run `fn`, whose edits to the page and map steps become one step for ⌘Z. */
export function asOneStep<T>(view: EditorView | null, fn: () => T): T {
  if (!view || joining !== null) return fn();
  joining = ++groups;
  try {
    return fn();
  } finally {
    joining = null;
  }
}
