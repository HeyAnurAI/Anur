import { MARK_KEYS, type SectionTree } from "@anur/core";

/**
 * The marks written in a doc's headings, as one key: it changes when a status,
 * owner or priority does, and only then. The map reads its marks again when it
 * changes, so a mark written to the file outside the page (`anur_set_mark` from
 * the terminal) shows once the page has the new text, not before it.
 */
export const marksInText = (tree: SectionTree): string =>
  tree.sections
    .map((s) => (s.marks ? MARK_KEYS.map((k) => s.marks?.[k] ?? "").join("\u0000") : ""))
    .join("\u0001");
