/**
 * Where the map's lines run (core's map/lines.ts), with a box's picture
 * under its name taken into account.
 */
import {
  FOLD_AT,
  FOLD_OUT,
  LINE_W,
  curveY,
  lineAt,
  sideways as linesSideways,
  type Shape,
} from "@anur/core";
import { PICTURE_ROOM } from "./box-picture.ts";

export { FOLD_AT, FOLD_OUT, LINE_W, curveY, type Shape };

/** Where a line meets a box: see core's `lineAt`; a picture's room is this map's. */
export const lineY = (s: Shape) => lineAt(s, PICTURE_ROOM);

/** A sideways line from `parent` to `child`, meeting boxes as `lineY` does. */
export const sideways = (parent: Shape, child: Shape, fan: boolean): string =>
  linesSideways(parent, child, fan, lineY);
