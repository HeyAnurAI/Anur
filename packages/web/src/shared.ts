/**
 * Everything the web map takes from the desktop, in one place. It moves to
 * packages/map before the web map ships.
 */
export { markdownSupport } from "../../desktop/src/renderer/src/editor/sections.ts";
export { pageUpdates } from "../../desktop/src/renderer/src/editor/page-updates.ts";
export { putOption } from "../../desktop/src/renderer/src/editor/section-range.ts";
export * from "../../desktop/src/renderer/src/layout/map-edits.ts";
export { choicePress } from "../../desktop/src/renderer/src/layout/map-acts.ts";
export { sentCommand } from "../../desktop/src/renderer/src/layout/name-command.ts";
export { mapLegend } from "../../desktop/src/renderer/src/layout/map-legend-pref.ts";
export { loadMapKeys } from "../../desktop/src/renderer/src/regions/map-keys-pref.ts";
export {
  questionName,
  templateBody,
  UNNAMED,
  withTemplate,
  type MapTemplate,
} from "../../desktop/src/renderer/src/layout/first-question.ts";
export {
  withNotes,
  type Notes,
  type Upload,
} from "../../desktop/src/renderer/src/layout/notes-file.ts";
export type {
  AnurBridge,
  InkStroke,
  SessionOption,
  ThreadItem,
  ThreadView,
} from "../../desktop/src/shared/ipc-contract.ts";
export { PANEL } from "../../desktop/src/renderer/src/layout/panel-widths.ts";
