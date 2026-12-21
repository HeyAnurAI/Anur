/**
 * @heyanurai/map: a Markdown note drawn as Anur's mind map, for plugins in
 * other apps to show and, if they want, let people edit. Built from Anur's own code (packages/core), so it
 * lays a note out exactly as Anur does.
 */
export {
  mapLayout,
  type LayoutOptions,
  type MapBox,
  type MapLayout,
  type MapLine,
} from "./layout.ts";
export { drawMap, type DrawOptions, type EditOptions, type MapHandle } from "./draw.ts";
export {
  SECTION_COLORS,
  SECTION_PRIORITIES,
  SECTION_STATUSES,
  type SectionMarks,
} from "../../core/src/map/marks.ts";
export {
  COLOR_SIGN,
  PRIORITY_SIGN,
  STATUS_SIGN,
  type MarksPatch,
} from "../../core/src/sections/heading-marks.ts";
export type { TextEdit } from "../../core/src/sections/bullets.ts";
