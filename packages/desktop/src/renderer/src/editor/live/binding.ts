import { Annotation, Transaction, type Extension } from "@codemirror/state";
import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view";
import type * as Y from "yjs";
import { readDelta, writeChanges } from "./shared-text.ts";

/**
 * Live typing on the page (docs/live-typing.md): what is typed here goes
 * into the shared text, and a teammate's typing comes out of it onto the
 * page. A teammate's change is tagged `outside.live` and kept off the undo
 * stack, as any change made outside this Mac is, so ⌘Z only ever takes back
 * this person's own typing.
 */

/** Marks a change that came from the shared text, so it isn't written back into it. */
const fromRoom = Annotation.define<boolean>();

/** `mine` marks this Mac's own writes to the shared text, to tell them from a teammate's. */
export function liveText(ytext: Y.Text, mine: object): Extension {
  return ViewPlugin.define((view: EditorView) => {
    const onRoom = (event: Y.YTextEvent, tr: Y.Transaction) => {
      if (tr.origin === mine) return;
      const changes = readDelta(event.delta);
      if (changes.length === 0) return;
      view.dispatch({
        changes,
        annotations: [fromRoom.of(true), Transaction.addToHistory.of(false)],
        userEvent: "outside.live",
      });
    };
    ytext.observe(onRoom);
    return {
      update(u: ViewUpdate) {
        if (!u.docChanged) return;
        const typed = u.transactions.filter((t) => t.docChanged && !t.annotation(fromRoom));
        if (typed.length === 0) return;
        ytext.doc?.transact(() => {
          for (const t of typed) writeChanges(ytext, t.changes);
        }, mine);
      },
      destroy() {
        ytext.unobserve(onRoom);
      },
    };
  });
}
