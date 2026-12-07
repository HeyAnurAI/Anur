/**
 * Each section box's color on the map (36.3): its own, else the nearest one above
 * it, so coloring a box colors its branch, as mind maps color one. The title takes
 * none, so one color can't wash the whole map.
 */
import type { SectionColor } from "@anur/core";

type Tinted = {
  id: string;
  kind: string;
  side: number;
  parent?: string | null | undefined;
  marks?: { color?: SectionColor | undefined } | undefined;
};

/** Every colored section box's color, by box ID: its own or its branch's. */
export function tintsOf(boxes: readonly Tinted[]): Map<string, SectionColor> {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const out = new Map<string, SectionColor>();
  const seen = new Set<string>();
  const tint = (b: Tinted): SectionColor | undefined => {
    if (b.kind !== "section" || b.side === 0) return undefined;
    if (out.has(b.id)) return out.get(b.id);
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
 * the stronger shade its branch's lines and border take. Light and dark alike.
 */
export function tintStyle(c: SectionColor): Record<"--tint" | "--tint-line", string> {
  return { "--tint": `var(--tint-${c})`, "--tint-line": `var(--tint-${c}-line)` };
}
