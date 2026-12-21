// Anur's own files, not core's index: the index brings in every schema core has.
import { boxSize, mindLayout, type MapNode } from "../../core/src/map/layout.ts";
import { sideways } from "../../core/src/map/lines.ts";
import { tintsOf, tintStyle } from "../../core/src/map/tints.ts";
import type { SectionMarks } from "../../core/src/map/marks.ts";
import { buildSectionTree } from "../../core/src/sections/tree.ts";

/** A box on the map: one section of the note, placed by Anur's mind-map layout. */
export type MapBox = {
  /** The section's place in the note, in document order; 0 is the title. */
  id: number;
  parent: number | null;
  /** The section's heading, or the file's name for a title with no heading. */
  name: string;
  /** Heading level: 0 for the title, 1–6 for headings, 7 and up for bullets past level six. */
  level: number;
  /** Where its heading starts in the Markdown, as a character offset; null for a title with no heading. */
  from: number | null;
  /** Its centre and size, in map units. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0 for the title; 1 right of it, -1 left. */
  side: -1 | 0 | 1;
  /** How many sections are under it, at any depth. */
  under: number;
  /** Folded: the sections under it aren't drawn. */
  folded: boolean;
  /** Two or more down from the title: a one-line pill, as Anur draws deeper sections. */
  pill: boolean;
  /** Its branch's color, as CSS properties for the box and its line; null for the title. */
  tint: Record<"--tint" | "--tint-line", string> | null;
  /** The marks at the end of its heading: status, owner, priority, due date, color. */
  marks: SectionMarks;
};

/** A line from a box to one of its children, as an SVG path. */
export type MapLine = { from: number; to: number; d: string };

export type MapLayout = { boxes: MapBox[]; lines: MapLine[] };

export type LayoutOptions = {
  /** The note's file name, which names a title with no heading. */
  fileName?: string;
  /** Sections whose children aren't drawn, by id. */
  folded?: ReadonlySet<number>;
  /** A box's real size, as drawn; without it, sizes are estimated from the name. */
  size?: (name: string, kind: BoxKind, marks: SectionMarks) => { w: number; h: number };
  /** Lays out only this section and what's under it, with it in the middle. */
  root?: number | null;
};

/** How a box is drawn: the title, a box for a top-level section, or a pill for a deeper one. */
export type BoxKind = "title" | "box" | "pill";

/** A pill's height, as Anur draws one. */
const PILL_H = 26;

/** The title is drawn larger, as Anur draws it: 15px bold, with a thicker border. */
const TITLE_ROOM = { w: 24, h: 6 };

/** A box's size from its name alone, as Anur's layout estimates it. */
export function estimateSize(name: string, kind: BoxKind): { w: number; h: number } {
  const size = boxSize(name, "");
  if (kind === "pill") return { w: Math.round(name.length * 6.8 + 24), h: PILL_H };
  return kind === "title" ? { w: size.w + TITLE_ROOM.w, h: size.h + TITLE_ROOM.h } : size;
}

/** Lays a Markdown note out as Anur's mind map. Pure: no DOM. */
export function mapLayout(markdown: string, options: LayoutOptions = {}): MapLayout {
  return layoutSections(sectionsOf(markdown, options.fileName), options);
}

export type Sections = ReturnType<typeof buildSectionTree>["sections"];

export const sectionsOf = (markdown: string, fileName = "Untitled.md"): Sections =>
  buildSectionTree(markdown, { fileName }).sections;

/** `mapLayout` for a note already read into sections. */
export function layoutSections(sections: Sections, options: LayoutOptions = {}): MapLayout {
  const root = options.root ?? 0;
  if (root === 0 || !sections[root]) return layoutFrom(sections, options, 0);
  // One branch: each box keeps the color it has on the whole map.
  const whole = layoutFrom(sections, { ...options, size: estimateSize }, 0);
  const tints = new Map(whole.boxes.map((b) => [b.id, b.tint]));
  const branch = layoutFrom(sections, options, root);
  const own = tints.get(root) ?? null;
  for (const b of branch.boxes) b.tint = tints.get(b.id) ?? own;
  return branch;
}

function layoutFrom(sections: Sections, options: LayoutOptions, root: number): MapLayout {
  const folded = options.folded ?? new Set<number>();
  const under = new Map<number, number>();
  for (let i = sections.length - 1; i >= 0; i--) {
    const s = sections[i];
    if (!s) continue;
    under.set(
      i,
      s.children.reduce((n, c) => n + 1 + (under.get(c) ?? 0), 0),
    );
  }
  const shown: number[] = [];
  const hiddenBelow = (i: number): boolean => {
    if (i === root) return false;
    for (let p = sections[i]?.parent ?? null; p !== null; p = sections[p]?.parent ?? null) {
      if (folded.has(p) && p !== root) return true;
      if (p === root) return false;
    }
    return true;
  };
  for (let i = 0; i < sections.length; i++) if (!hiddenBelow(i)) shown.push(i);

  const nameOf = (i: number) => sections[i]?.path.at(-1) ?? "";
  const kindOf = (i: number): BoxKind =>
    i === 0 ? "title" : (sections[i]?.path.length ?? 1) - 1 < 2 ? "box" : "pill";
  const sizeOf = options.size ?? estimateSize;
  const nodes: MapNode[] = shown.map((i) => {
    const parent = i === root ? null : (sections[i]?.parent ?? null);
    return {
      id: String(i),
      parent: parent === null ? null : String(parent),
      ...sizeOf(nameOf(i), kindOf(i), sections[i]?.marks ?? {}),
    };
  });
  const placed = mindLayout(nodes);
  const boxes: MapBox[] = [];
  for (const i of shown) {
    const s = sections[i];
    const p = placed.get(String(i));
    if (!s || !p) continue;
    boxes.push({
      id: i,
      parent: i === root ? null : s.parent,
      name: nameOf(i),
      level: i === 0 ? 0 : s.level,
      from: s.headingRange?.from ?? null,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      side: p.side,
      under: under.get(i) ?? 0,
      folded: folded.has(i) && i !== root && (under.get(i) ?? 0) > 0,
      pill: kindOf(i) === "pill",
      tint: null,
      marks: s.marks ?? {},
    });
  }
  // Each of the title's branches in Anur's colors, in turn, or its own from its heading.
  // In the order the layout placed them, as Anur hands out its colors.
  const byId = new Map(boxes.map((b) => [String(b.id), b]));
  const inPlace = [...placed.keys()].flatMap((id) => byId.get(id) ?? []);
  const tints = tintsOf(
    inPlace.map((b) => ({
      id: String(b.id),
      kind: "section",
      side: b.side,
      parent: b.parent === null ? null : String(b.parent),
      marks: { color: sections[b.id]?.marks?.color },
    })),
  );
  for (const b of boxes) {
    const c = tints.get(String(b.id));
    b.tint = c ? tintStyle(c) : null;
  }
  const at = new Map(boxes.map((b) => [b.id, b]));
  const lines: MapLine[] = [];
  for (const b of boxes) {
    const parent = b.parent === null ? undefined : at.get(b.parent);
    if (!parent) continue;
    const fan = parent.id !== root && (sections[parent.id]?.children.length ?? 0) > 1;
    lines.push({ from: parent.id, to: b.id, d: sideways(parent, b, fan) });
  }
  return { boxes, lines };
}
