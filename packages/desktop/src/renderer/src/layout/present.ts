import { splitMarks } from "@anur/core";

/**
 * Presenting a map (36.2): the whole map first, then one branch of the title at a
 * time, in the doc's order, each framed in the view with the rest faded. Only the
 * doc's own sections take part: chats and options stay off the screen.
 */

type Laid = {
  id: string;
  kind: string;
  side: number;
  index: number;
  parent?: string | null | undefined;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type PresentStep = {
  /** The branch's box, or null for the whole map. */
  id: string | null;
  /** What the bar says: the branch's name, or the map's title. */
  name: string;
  /** The boxes drawn in full on this step. */
  shown: ReadonlySet<string>;
};

/** The steps of presenting: the whole map, then each branch of the title. */
export function presentSteps(boxes: readonly Laid[], nameOf: (b: Laid) => string): PresentStep[] {
  const sections = boxes.filter((b) => b.kind === "section");
  const title = sections.find((b) => b.side === 0);
  if (!title) return [];
  const under = new Map<string, Laid[]>();
  for (const b of sections) if (b.parent) under.set(b.parent, [...(under.get(b.parent) ?? []), b]);
  const branch = (b: Laid): string[] => {
    const out = [b.id];
    for (let i = 0; i < out.length; i++)
      for (const c of under.get(out[i] ?? "") ?? []) if (!out.includes(c.id)) out.push(c.id);
    return out;
  };
  const tops = (under.get(title.id) ?? []).slice().sort((a, b) => a.index - b.index);
  return [
    { id: null, name: nameOf(title), shown: new Set(sections.map((b) => b.id)) },
    ...tops.map((b) => ({ id: b.id, name: nameOf(b), shown: new Set(branch(b)) })),
  ];
}

/** Room left around a framed branch, in screen pixels: the bar sits in the bottom one. */
const PAD = { x: 96, top: 72, bottom: 120 };
/** Never larger than this, so a small branch isn't blown up. */
const MOST = 1.6;

/** The view that frames `ids`, centred in a `width` by `height` screen. */
export function frameOf(
  boxes: readonly Laid[],
  ids: ReadonlySet<string>,
  width: number,
  height: number,
): { x: number; y: number; z: number } | null {
  const these = boxes.filter((b) => ids.has(b.id));
  if (!these.length) return null;
  const left = Math.min(...these.map((b) => b.x - b.w / 2));
  const right = Math.max(...these.map((b) => b.x + b.w / 2));
  const top = Math.min(...these.map((b) => b.y - b.h / 2));
  const bottom = Math.max(...these.map((b) => b.y + b.h / 2));
  const roomW = Math.max(width - 2 * PAD.x, 1);
  const roomH = Math.max(height - PAD.top - PAD.bottom, 1);
  const z = Math.min(MOST, roomW / Math.max(right - left, 1), roomH / Math.max(bottom - top, 1));
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  return { x: width / 2 - cx * z, y: PAD.top + roomH / 2 - cy * z, z };
}

/** A piece of a branch's text as the presenting card shows it: a heading under it, a paragraph or a list item. */
export type PresentLine = { kind: "h" | "p" | "li"; text: string };

/**
 * A branch's text under its heading, as plain lines for the presenting card: its
 * subsections' headings, paragraphs and list items (a task is one), with links,
 * emphasis, code marks and a heading's or task's marks (◌ @sam 📅 …) taken off.
 * Never HTML, so nothing in a doc runs.
 */
export function presentText(markdown: string): PresentLine[] {
  const plain = (s: string) =>
    s
      .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__|\*|_|`|~~)(\S(?:.*?\S)?)\1/g, "$2")
      .trim();
  const out: PresentLine[] = [];
  let para: string[] = [];
  const flush = () => {
    const t = plain(para.join(" "));
    if (t) out.push({ kind: "p", text: t });
    para = [];
  };
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    const item = /^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*?)\s*#*$/.exec(line);
    if (!line || line.startsWith("```") || line.startsWith(">")) {
      flush();
      if (line.startsWith(">")) {
        const t = plain(line.replace(/^>\s?/, ""));
        if (t) out.push({ kind: "p", text: t });
      }
    } else if (heading) {
      flush();
      const t = plain(splitMarks(heading[1] ?? "").words);
      if (t) out.push({ kind: "h", text: t });
    } else if (item) {
      flush();
      const t = plain(splitMarks(item[1] ?? "").words);
      if (t) out.push({ kind: "li", text: t });
    } else para.push(line);
  }
  flush();
  return out;
}
