import { MapChange } from "@anur/helper/protocol";
import {
  Annotation,
  EditorState,
  Transaction,
  type ChangeSet,
  type Text,
  type TransactionSpec,
} from "@codemirror/state";
import { changesFor } from "./agent-changes.ts";

/**
 * A chat's map changes as it writes them (the web's side of a new map shown as
 * it's written): off the undo stack and never saved, the map held meanwhile.
 * When its change_map lands, or the turn ends, the map goes back first.
 */
export type Drafting = { turn: string; base: Text; shown: ChangeSet };

/** Marks a transaction showing, or taking back, a chat's changes as it writes them. */
export const DRAFT = Annotation.define<true>();

const quiet = [Transaction.addToHistory.of(false), DRAFT.of(true)];

/** While changes show, only they change the map. */
export const heldWhileDrafting = (drafting: () => Drafting | null) =>
  EditorState.changeFilter.of(
    (tr) => !drafting() || !tr.docChanged || tr.annotation(DRAFT) === true,
  );

/** The changes written so far shown in place of the last ones; null when they don't apply. */
export function draftStep(
  state: EditorState,
  drafting: Drafting | null,
  turn: string,
  raw: readonly unknown[],
): { spec: TransactionSpec; drafting: Drafting } | null {
  if (drafting && drafting.turn !== turn) return null;
  const changes = raw.flatMap((c) => {
    const r = MapChange.safeParse(c);
    return r.success ? [r.data] : [];
  });
  if (changes.length === 0 || changes.length !== raw.length) return null;
  const base = drafting?.base ?? state.doc;
  const landed = changesFor(base.toString(), changes);
  if ("refused" in landed) return null;
  const next = drafting ? drafting.shown.invert(base).compose(landed.changes) : landed.changes;
  return {
    spec: { changes: next, annotations: quiet },
    drafting: { turn, base, shown: landed.changes },
  };
}

/** The map as it was before the turn's changes showed. */
export function draftEnd(drafting: Drafting): TransactionSpec {
  return { changes: drafting.shown.invert(drafting.base), annotations: quiet };
}
