import { type EditorState, type Extension, StateEffect, StateField } from "@codemirror/state";
import { ViewPlugin } from "@codemirror/view";
import { anur } from "../../bridge.ts";
import { mapStep } from "../map-history.ts";

/**
 * How wide each table's columns were dragged, as the page knows it. A
 * Markdown table has no place for a width, so they are kept beside the doc
 * (core's tables/widths.ts), by the table's header row, and read once when
 * the page opens. A change is a step in the page's history (`mapStep`, kind
 * "widths"), so ⌘Z takes a resize back as it takes back a moved box.
 *
 * Only a page has this: a section's text in Think or a box's card draws its
 * tables at the widths their text gives them, with nothing to drag.
 */

export type Widths = Readonly<Record<string, readonly number[]>>;

/** A column added to a sized table starts this wide. */
export const NEW_COLUMN = 120;

/** The doc's widths as kept, read when the page opened. */
export const widthsLoaded = StateEffect.define<Widths>();

export const tableWidths = StateField.define<Widths>({
  create: () => ({}),
  update(value, tr) {
    let next = value;
    for (const e of tr.effects) {
      // What was sized here since the page opened stays over what was read.
      if (e.is(widthsLoaded)) next = { ...e.value, ...next };
      else if (e.is(mapStep) && e.value.kind === "widths") {
        const all: Record<string, readonly number[]> = { ...next };
        for (const [key, widths] of Object.entries(e.value.after)) {
          if (widths) all[key] = widths;
          else Reflect.deleteProperty(all, key);
        }
        next = all;
      }
    }
    return next;
  },
});

/** The widths kept for the table of this name, or null. */
export const widthsOf = (state: EditorState, key: string): readonly number[] | null =>
  state.field(tableWidths, false)?.[key] ?? null;

/** Whether this editor sizes its tables: the page does. */
export const sizesTables = (state: EditorState) => state.field(tableWidths, false) !== undefined;

/** Table widths for the page of the doc at `path`. */
export function tableWidthsOf(path: string): Extension {
  return [
    tableWidths,
    ViewPlugin.define((view) => {
      let open = true;
      void anur
        .call("table:widths", { path, text: view.state.doc.toString() })
        .then(({ tables }) => {
          if (open && Object.keys(tables).length)
            view.dispatch({ effects: widthsLoaded.of(tables) });
        })
        .catch(() => undefined);
      return {
        destroy() {
          open = false;
        },
      };
    }),
  ];
}
