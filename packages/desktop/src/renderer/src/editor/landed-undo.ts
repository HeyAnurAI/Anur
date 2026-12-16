import { StateEffect, StateField, type EditorState } from "@codemirror/state";

/**
 * How to take back each agent edit that landed on its own on an open page,
 * for the Undo on its row in the thread. Kept while the page is open; after
 * that, ⌘Z or History is the way back.
 */
const undos = new Map<string, () => void>();

const key = (thread: string, doc: string, section: readonly string[]) =>
  [thread, doc, ...section].join("\u0000");

export const landedUndo = {
  set(thread: string, doc: string, section: readonly string[], undo: () => void): void {
    undos.set(key(thread, doc, section), undo);
  },
  has(thread: string, doc: string, sections: readonly (readonly string[])[]): boolean {
    return sections.some((s) => undos.has(key(thread, doc, s)));
  },
  /** Takes back every section's edit it can; true when any was. */
  run(thread: string, doc: string, sections: readonly (readonly string[])[]): boolean {
    let any = false;
    for (const s of sections) {
      const k = key(thread, doc, s);
      const undo = undos.get(k);
      if (!undo) continue;
      undos.delete(k);
      undo();
      any = true;
    }
    return any;
  },
  /** The page closed: its edits go back by ⌘Z or History only. */
  dropDoc(doc: string): void {
    for (const k of undos.keys()) if (k.split("\u0000")[1] === doc) undos.delete(k);
  },
};

/**
 * Where each landed edit's text now sits, kept in step with typing around it. An edit
 * filed under one section may write past its end, as a new section after it, so the
 * way back is the span the edit wrote, never the section looked up again.
 */
type Span = { from: number; to: number };
export const trackSpan = StateEffect.define<{ id: string; span: Span | null }>();

export const landedSpans = StateField.define<ReadonlyMap<string, Span>>({
  create: () => new Map(),
  update(spans, tr) {
    let next = spans;
    if (tr.docChanged && spans.size > 0) {
      const mapped = new Map<string, Span>();
      // Typing just outside the span stays outside it.
      for (const [id, { from, to }] of spans)
        mapped.set(id, { from: tr.changes.mapPos(from, 1), to: tr.changes.mapPos(to, -1) });
      next = mapped;
    }
    for (const e of tr.effects) {
      if (!e.is(trackSpan)) continue;
      const m = new Map(next);
      if (e.value.span) m.set(e.value.id, e.value.span);
      else m.delete(e.value.id);
      next = m;
    }
    return next;
  },
});

/** The span an edit wrote, as the doc stands now; null once it's no longer tracked. */
export const spanOf = (state: EditorState, id: string): Span | null =>
  state.field(landedSpans, false)?.get(id) ?? null;
