/**
 * The line the camera came to on the page (layout/map-camera.ts): a section's
 * heading, marked for a moment so the eye finds it after a scroll. The page
 * sets it and clears it; the mark itself fades in CSS (styles/page.css).
 */
import { StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import type { CameraTone } from "../layout/map-camera.ts";

/** Mark the line at `from`, or clear the mark with null. */
export const showLine = StateEffect.define<{ from: number; tone: CameraTone } | null>();

const shown = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    let next = marks.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(showLine)) continue;
      const at = e.value;
      next = at
        ? Decoration.set([
            Decoration.line({
              class: `cm-camera-shown${at.tone === "kept" ? " kept" : ""}`,
            }).range(tr.state.doc.lineAt(Math.min(at.from, tr.state.doc.length)).from),
          ])
        : Decoration.none;
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const shownLine: Extension = shown;
