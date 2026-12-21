/**
 * Each section box's color on the map (36.3): its own, else the nearest one above
 * it, so coloring a box colors its branch, as mind maps color one. The title takes
 * none, so one color can't wash the whole map. Anur's map and the map other
 * apps draw (packages/map) take their colors from here.
 */
import { isHexColor, type SectionColor } from "./marks.ts";

type Tinted = {
  id: string;
  kind: string;
  side: number;
  parent?: string | null | undefined;
  marks?: { color?: SectionColor | undefined } | undefined;
};

/**
 * The colors the title's branches take in turn where none is set, as Miro colors a mind map.
 * Never green, yellow or red, the status colors (Duy, 2026-12-20). Hex: cyan, pink, indigo, grape.
 */
export const BRANCH_COLORS: readonly SectionColor[] = [
  "blue",
  "purple",
  "orange",
  "#3bc9db",
  "#f783ac",
  "#748ffc",
  "brown",
  "#da77f2",
];

/**
 * Every colored section box's color, by box ID: its own or its branch's. Each of the
 * title's branches with no color of its own takes the next of
 * BRANCH_COLORS, in the order they are given: only drawn, never written to the doc.
 * With `top`, the centre is a focused branch's top, not the title: it takes the color
 * it has on the whole map, and its branch takes it from there, so going in changes
 * no color (Harshit, 2026-12-11).
 */
export function tintsOf(boxes: readonly Tinted[], top?: SectionColor): Map<string, SectionColor> {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const out = new Map<string, SectionColor>();
  if (top) for (const b of boxes) if (b.kind === "section" && b.side === 0) out.set(b.id, top);
  if (!top) {
    let n = 0;
    for (const b of boxes) {
      const up = b.parent ? byId.get(b.parent) : undefined;
      if (b.kind !== "section" || b.side === 0 || up?.side !== 0) continue;
      const turn = BRANCH_COLORS[n++ % BRANCH_COLORS.length];
      if (!b.marks?.color && turn) out.set(b.id, turn);
    }
  }
  const seen = new Set<string>();
  const tint = (b: Tinted): SectionColor | undefined => {
    if (out.has(b.id)) return out.get(b.id);
    if (b.kind !== "section" || b.side === 0) return undefined;
    // A loop in a half-laid map is drawn without a color, never hangs.
    if (seen.has(b.id)) return undefined;
    seen.add(b.id);
    const up = b.parent ? byId.get(b.parent) : undefined;
    const c = b.marks?.color ?? (up ? tint(up) : undefined);
    if (c) out.set(b.id, c);
    return c;
  };
  for (const b of boxes) tint(b);
  return out;
}

/**
 * A color as the map draws it: `--tint`, the box's light fill, and `--tint-line`,
 * the stronger shade its branch's lines and border take. Light and dark alike. A
 * color of the person's own is the line's shade, and its fill is mixed from it
 * as the named ones' are.
 */
export function tintStyle(c: SectionColor): Record<"--tint" | "--tint-line", string> {
  if (isHexColor(c))
    return {
      "--tint": `light-dark(color-mix(in oklab, ${c} 24%, white), color-mix(in oklab, ${c} 28%, #1b1916))`,
      "--tint-line": `light-dark(${c}, color-mix(in oklab, ${c} 85%, #1b1916))`,
    };
  return { "--tint": `var(--tint-${c})`, "--tint-line": `var(--tint-${c}-line)` };
}
