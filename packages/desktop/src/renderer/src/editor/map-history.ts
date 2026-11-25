/**
 * One undo history for a doc: the page's. The map's own changes (marks and box places,
 * which aren't in the Markdown) go into it as effects it knows how to reverse, so ⌘Z
 * takes back the last thing done, whether typed on the page or done on the map.
 */
import { history, historyField, invertedEffects, redo, undo } from "@codemirror/commands";
import { EditorState, StateEffect, type Extension, type Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { anur } from "../bridge.ts";

type Pos = { x: number; y: number };
/** A heading's marks as changed: a value set, null cleared. */
export type MarkValues = Readonly<Record<string, string | null>>;

/** A change the map makes outside the Markdown, with what it was before. */
export type MapStep =
  | {
      kind: "marks";
      path: string;
      items: readonly { id: string; before: MarkValues; after: MarkValues }[];
    }
  | {
      kind: "places";
      path: string;
      before: Readonly<Record<string, Pos | null>>;
      after: Readonly<Record<string, Pos | null>>;
      why: "move" | "tidy" | "undo";
    };

export const mapStep = StateEffect.define<MapStep>();

/** The step that takes `s` back. */
export function invertStep(s: MapStep): MapStep {
  return s.kind === "marks"
    ? { ...s, items: s.items.map((i) => ({ id: i.id, before: i.after, after: i.before })) }
    : { ...s, before: s.after, after: s.before, why: "undo" };
}

/** The map's step, made real: kept in `.anur`, and told to any map showing that doc. */
function apply(step: MapStep, text: string) {
  if (step.kind === "marks") {
    for (const it of step.items)
      void anur
        .call("map:mark", { path: step.path, text, section: it.id, ...it.after })
        .then(() =>
          window.dispatchEvent(
            new CustomEvent("anur:marks-changed", { detail: { path: step.path } }),
          ),
        );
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
 * agent's edit that landed by itself, or an option added on the web map.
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
  | { type: "web-option"; ids: string[] };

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
        for (const step of stepsIn(tr)) apply(step, u.state.doc.toString());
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
