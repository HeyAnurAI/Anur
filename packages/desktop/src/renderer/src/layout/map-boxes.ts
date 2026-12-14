/**
 * The doc map's boxes (task 7; Mock 3), worked out from the doc, its threads
 * and the person's moves: pure, so MapView only draws what this returns.
 */
import {
  boxSize,
  keptSides,
  mindLayout,
  resolveWiki,
  samePath,
  webLinks,
  withoutHeading,
  type MapNode,
  type SectionTree,
  dueLabel,
} from "@anur/core";
import { workingOnMap } from "./working.ts";
import type { PreviewView, ThreadView } from "../../../shared/ipc-contract.ts";

import type { BoxStatus } from "./box-status.ts";
import { checkState } from "./check-state.ts";
import { checkFixes, sourceLabel, type CheckFix } from "./check-fixes.ts";
import { taskService } from "../icons/services/index.tsx";
import { changedWords, changeSummary } from "./change-summary.ts";
import { offsetsOf } from "./map-moves.ts";
import { lineY } from "./map-lines.ts";
import { sidesSeen, withNames } from "./map-sides.ts";
import type { Marks } from "./marks.tsx";
import { issueKey } from "@anur/core";
import { PICTURE, PICTURE_ROOM, visualsIn, type BoxVisual } from "./box-picture.ts";

/** Who set an option aside, and when, for its fold's card (31.2): "Dropped by you, 3 Dec". */
export function foldNote(
  how: "dropped" | "passed",
  d: { at: string; by: string | null } | undefined,
  kept: string | null = null,
): string {
  const what = how === "dropped" ? "Dropped" : kept ? `Not picked: “${kept}” kept` : "Not picked";
  if (!d) return what;
  const when = new Date(d.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return `${what}, by ${d.by ?? "you"}, ${when}`;
}

export type Pos = { x: number; y: number };
export type Box = {
  id: string;
  kind: "section" | "thread" | "option" | "edit" | "link";
  /** A link from this section to another doc's section (8.6). */
  link?: { doc: string | null; heading: string | null; written: string };
  index: number;
  thread?: ThreadView;
  /** One of a check's fixes, waiting (31.9): the change it makes and its source. */
  fix?: CheckFix;
  /** A proposed edit's change, drawn as a fix is: the words it replaces struck, then the new ones. */
  change?: { was: string; now: string };
  /** An option a thread offered for this section, not picked yet. */
  option?: {
    id: string;
    title: string;
    text: string;
    task?: boolean | undefined;
  };
  /** The person is exploring this option before picking. */
  explored?: boolean;
  /** The agent is working on this option now. */
  exploring?: boolean;
  /** An option passed over when another was picked: shown when its fold is open. */
  notPicked?: boolean;
  /** One of a set of parts that all belong: Add, not Use, and nothing to explore. */
  several?: boolean;
  /** A part the person skipped, shown when its fold is open. */
  skipped?: boolean;
  /** A section's latest Execute or Fact-check, shown as one mark on its box. */
  run?: {
    state: ActionState;
    purpose: "build" | "check";
    thread: ThreadView;
    /** A Fact-check's claims that don't hold. */
    issues: number;
  };
  /** For a section: threads with nothing drawn off them yet, shown as a 💬 count. */
  chats?: ThreadView[];
  /**
   * For a section: a chat on it is working, as /plan or /deeper does. Its spinner
   * stays in the box from the first word to the last, as the chat's parts arrive.
   */
  working?: boolean;
  /** For a thread's label: it's working and hangs off another chat, so the spinner is its own. */
  spins?: boolean;
  /** For a label naming one of a thread's choices: that choice's heading, shown instead of the thread's title. */
  label?: string;
  /** The chip folding a made choice's other options, and whether it's open. */
  fold?: {
    open: boolean;
    count: number;
    /** What's folded, for its hover card (31.2): each one's name, why, and who set it aside when. */
    items?: { title: string; why: string | null; note: string }[];
  };
  /** The box's second line: what's under it, or what sets it apart. */
  sub?: string;
  /** What happened on a section's box, from its threads (mock 9). */
  status?: BoxStatus | null;
  /** A section's links to other docs (8.6), shown as one badge with a list. */
  outLinks?: { doc: string | null; heading: string | null; label: string }[];
  /** A branch moved to its own page: the doc its only text links to, which one click opens. */
  page?: string;
  /** Links to outside addresses in a section's own text, shown as one mark with a card on hover. */
  webLinks?: { label: string; url: string }[];
  /** Moved off the layout by a drag: its lines go back to curves. */
  shifted?: boolean;
  /** A heading below the first level, or a task at any level: text on its line, not a box. */
  textual?: boolean;
  /** A heading below the first level, or a task at any level, drawn as a pill where the map's shape is pills. */
  pill?: boolean;
  /** The first image, drawing or diagram its own text holds (36.4): a thumbnail under its name. */
  visual?: BoxVisual;
  /** Every one its own text holds, the first among them: the rest show as "+2" on it. */
  visuals?: BoxVisual[];
  /** The chip standing for done and cancelled boxes View hides under its parent. */
  closed?: boolean;
  /** Closed just now under View's Hide: it fades, then goes into its parent's chip. */
  leaving?: boolean;
  /** A section with something under it: folded or not, and how many sit right under it. */
  branch?: { folded: boolean; hidden: number };
  /** A heading's status and its owner (map marks). */
  marks?: Marks;
  heading: string;
  x: number;
  y: number;
  w: number;
  h: number;
  side: -1 | 0 | 1;
  parent: string | null;
};

/** A thread's pill: as wide as its name needs, within bounds. */
/** Room a linked issue's number takes after a box's name: the gap, its tracker's mark and its 11px digits. */
export const issueRoom = (url: string | undefined): number => {
  const id = issueKey(url);
  return id ? Math.round(38 + id.length * 6.6) : 0;
};

export const pill = (title: string, marks = 0) => ({
  w: Math.max(150, Math.min(320, Math.round(title.length * 7.8 + 44 + marks * 18))),
  h: 36,
});
let measurer: CanvasRenderingContext2D | null = null;
/** The hand-drawn map's handwriting (styles/map-hand-font.css): one weight, a size up. */
export const HAND_FONT = '"Anur Hand"';
/** Names are measured in the font they're drawn in: set as a layout starts. */
let handNow = false;
const nameFont = (clean: string, hand: string) => {
  if (handNow) return `400 ${hand} ${HAND_FONT}, sans-serif`;
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font-ui").trim();
  return `${clean} ${font || "sans-serif"}`;
};
/**
 * A thread is italic text on its line (Mock 11): its slot is as wide as its
 * words, so the lines meet them instead of stopping short of a guessed width.
 */
/**
 * How much nearer its box a chat's name sits than a box would: as near as it can without its
 * text under the box's + on hover (the − at 6–22px out, the + at 26–42px; the name's text
 * starts 6px into it), 4px clear.
 */
export const LABEL_CLOSER = 12;

export const labelWidth = (title: string) => {
  if (typeof document === "undefined") return pill(title).w;
  // Measured as drawn: a canvas can't apply the serif's optical size at 13px, so it came out
  // narrower and the text ran into the right padding.
  labelProbe ??= Object.assign(document.createElement("span"), { ariaHidden: "true" });
  if (!labelProbe.isConnected) {
    Object.assign(labelProbe.style, {
      position: "absolute",
      visibility: "hidden",
      whiteSpace: "nowrap",
      font: "italic 13px var(--font-doc, serif)",
      left: "-9999px",
      top: "0",
    });
    document.body.append(labelProbe);
  }
  labelProbe.textContent = title;
  // The label's padding (6px a side), and a pixel so the last letter never wraps.
  return Math.min(360, Math.ceil(labelProbe.getBoundingClientRect().width) + 13);
};
let labelProbe: HTMLSpanElement | null = null;
/**
 * Room a heading's mark takes beside its name: the owner's 16px initials or the
 * 16px status icon, each with the 8px gap of `.map-box-head` before it.
 * The name is measured to the pixel, so a pixel short wraps it mid-word.
 */
export const OWNER_ROOM = 16 + 8;
export const STATUS_ROOM = 16 + 8;
/** A spinner before a chat's label while it works, with the gap after it. */
const SPIN_ROOM = 14 + 6;
/** Room for a task's tool icon after its name (31.3). */
const TOOL_ROOM = 13 + 6 + 8 + 6;
/** A priority flag, left of a heading's name with its owner and status, with the head's 8px gap. */
export const LOOK_ROOM = 16 + 8;
/** A due date after a heading's name (35.4): its label at the chip's 10.5px, its padding and the gap. */
export const dueRoom = (label: string) => Math.ceil(label.length * 6.4) + 10 + 8;
/** A box's link mark, right of its name, with the head's 8px gap. */
export const LINK_ROOM = 16 + 8;
/** A section box's name as drawn: measured in the app's font, else about 7.4px a letter. */
const nameWidth = (heading: string, title: boolean) => {
  const guess = Math.round(heading.length * (title ? 8.8 : 7.4));
  if (typeof document === "undefined") return guess;
  measurer ??= document.createElement("canvas").getContext("2d");
  if (!measurer) return guess;
  measurer.font = title ? nameFont("700 15px", "18px") : nameFont("600 13px", "15px");
  // A pixel more, so the last letter never wraps.
  return Math.ceil(measurer.measureText(heading).width) + 1;
};
/**
 * A section box's size: room for its name beside the links badge, and for
 * the status chip beside the thread count on one line, so neither wraps a
 * word in two. The layout's height is an estimate; the box draws at its own.
 */
export const sectionSize = (
  heading: string,
  status: BoxStatus | null,
  sub: string,
  links: number,
  title = false,
) => {
  const base = boxSize(heading, sub);
  // The title's name is 15px bold with 16px of padding a side; the rest 13px semibold, 12px;
  // a 1px border each side. Measured, so the room right of the name matches the left.
  const name = nameWidth(heading, title) + (title ? 34 : 26) + linksRoom(links);
  const line = Math.round(
    26 + (status ? status.label.length * 6.6 + 24 : 0) + (sub ? sub.length * 6.8 + 8 : 0),
  );
  return {
    w: Math.min(340, Math.max(Math.min(name, 300), line)),
    h: base.h + (status ? 6 : 0) + (title ? 6 : 0),
  };
};

/** A text heading's height: its name on the line, as Miro's are. */
export const TEXT_H = 26;
/** A pill's height, and the room its two rounded ends take beside its name. */
export const PILL_H = 26;
const PILL_PAD = 16;
/** Where a text heading's line meets it, down from its centre: its underline, as `lineY` has it. */
const TEXT_LINE = lineY({ x: 0, y: 0, w: 0, h: TEXT_H, textual: true });
/** A text heading's width: its name at 13px medium, and its links badge. */
/** A check fix's widest (31.9): a long correction ends in "…", its whole text on hover. */
const FIX_MAX = 380;

/**
 * Room the "↗ N" count takes after a box's name: its text at 11.5px (`.map-linkcount`), 4px of
 * padding a side, and the head's 8px gap. Measured, as names are: a fixed 52px, from when the
 * count was drawn larger (#246), left about 20px empty after the name (Harshit, 2026-12-12).
 */
export const linksRoom = (links: number): number => {
  if (links <= 0) return 0;
  const text = `↗ ${String(links)}`;
  let w = text.length * 6.6;
  if (typeof document !== "undefined") {
    measurer ??= document.createElement("canvas").getContext("2d");
    if (measurer) {
      const font = getComputedStyle(document.documentElement).getPropertyValue("--font-ui").trim();
      measurer.font = `500 11.5px ${font || "sans-serif"}`;
      w = measurer.measureText(text).width;
    }
  }
  return Math.ceil(w) + 8 + 8;
};
/** A page's mark in place of the count: its 13px icon, 3px of padding a side, and the 8px gap. */
const PAGE_ROOM = 13 + 6 + 8;
/** How much narrower a page's mark is than the "↗ 1" count the box sizes leave room for. */
const pageNarrower = () => linksRoom(1) - PAGE_ROOM;

export const textWidth = (heading: string, links: number) => {
  const badge = linksRoom(links);
  if (typeof document === "undefined") return Math.round(heading.length * 7.2 + 8 + badge);
  measurer ??= document.createElement("canvas").getContext("2d");
  if (!measurer) return Math.round(heading.length * 7.2 + 8 + badge);
  measurer.font = nameFont("500 13px", "15px");
  return Math.min(340, Math.ceil(measurer.measureText(heading).width) + 8 + badge);
};

export type ActionState = "planned" | "running" | "needs" | "done" | "failed" | "stopped";

/**
 * Whether a section's run shows a mark of its own. An Execute sets the box's
 * status instead; only a run waiting on the person shows beside it. A finished
 * Fact-check doesn't: what it found is in its chat (Harshit, 2026-11-25).
 */
/** A run that wants the person: one waiting on them, or a check with problems still open (31.9). */
export const runMark = (run: Box["run"]) =>
  !!run &&
  (run.state === "needs" || (run.purpose === "check" && run.state === "done" && run.issues > 0));

/** A line of Markdown as plain words, for a box's second line. */
export const plainLine = (text: string) =>
  (text.split("\n").find((l) => l.trim() && !/^\s*(#|\||```)/.test(l)) ?? "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
    .replace(/[*_`[\]]/g, "")
    .trim();
/** A section's text as plain words, every line, for comparing two versions of it. */
export const plainText = (text: string) =>
  text
    .split("\n")
    .filter((l) => l.trim() && !/^\s*(\||```)/.test(l))
    .map((l) =>
      l
        .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+/, "")
        .replace(/[*_`[\]]/g, "")
        .trim(),
    )
    .join(" ");
export const clip = (text: string, n: number) =>
  text.length > n ? `${text.slice(0, n - 1)}…` : text;
/** One key per section: its heading path, and which of its namesakes it is. */
export function keysOf(tree: SectionTree): string[] {
  const seen = new Map<string, number>();
  return tree.sections.map((s) => {
    const path = s.path.join("\u0000");
    const n = seen.get(path) ?? 0;
    seen.set(path, n + 1);
    return `${path}\u0001${String(n)}`;
  });
}

/** What the map is drawn from. */
export type MapInput = {
  tree: SectionTree;
  threads: readonly ThreadView[];
  previews: readonly PreviewView[];
  idOf: (index: number) => string;
  docs: readonly string[];
  docPath: string;
  /** Links to other docs are drawn (the links feature). */
  links: boolean;
  unfolded: ReadonlySet<string>;
  writable: boolean;
  docText: () => string;
  /** The side each branch was on, so a Use never swaps the map round (30.35). */
  sidesKept: ReadonlyMap<string, -1 | 1>;
  /** How far the person moved each box from where the layout puts it. */
  moved: Readonly<Record<string, Pos>>;
  drag: { id: string; dx: number; dy: number } | null;
  /** Hears the sides as drawn now, for the next layout. */
  keepSides: (sides: Map<string, -1 | 1>) => void;
  /** Sections folded, by ID: what's under them isn't drawn. */
  folded?: ReadonlySet<string>;
  /** Each heading's status and its owner, by section ID. */
  marks?: Readonly<Record<string, Marks>>;
  /** Deeper headings, ideas and offered tasks as pills, not text on a line (map-shape-pref.ts). */
  pills?: boolean;
  /** Names in the hand-drawn map's handwriting, so boxes are as wide as their words there. */
  hand?: boolean;
  /** View hides done and cancelled: a closed branch with nothing open under it isn't drawn. */
  hideClosed?: boolean;
  /** Closed a moment ago: these stay, fading, for a beat, so a tick doesn't make a box jump away. */
  closedKept?: ReadonlySet<string>;
  /** The section the map is focused on: only it and what's under it are drawn, it as the centre. */
  focus?: number | null;
};

/** A status that ends a task: View can hide these. */
export const isClosed = (status: string | null | undefined) =>
  status === "done" || status === "cancelled";

/** The chip's ID for the closed boxes hidden under `parent`. */
export const closedChip = (parent: string) => `c:${parent}`;

/** The sections in `focus`'s branch, it included: every one whose parents lead to it. */
export function branchOf(tree: SectionTree, focus: number): Set<number> {
  const inside = new Set<number>();
  for (const s of tree.sections) {
    let at: number | null = s.index;
    while (at !== null && at !== focus) at = tree.sections[at]?.parent ?? null;
    if (at === focus) inside.add(s.index);
  }
  return inside;
}

/** Every box on the map, laid out, with the person's moves applied. */
export function mapBoxes({
  tree,
  threads,
  previews,
  idOf,
  docs,
  docPath,
  links,
  unfolded,
  docText,
  sidesKept,
  moved,
  drag,
  keepSides,
  folded = new Set(),
  marks = {},
  pills = false,
  hand = false,
  hideClosed = false,
  closedKept = new Set(),
  focus = null,
}: MapInput): Box[] {
  handNow = hand;
  // Focused: only that branch, its top as the map's centre. Each box below keeps the
  // shape it has on the whole map, its level counted from the title (2026-12-11).
  const branch = focus === null || !tree.sections[focus] ? null : branchOf(tree, focus);
  const top = branch && focus !== null ? focus : null;
  const isRoot = (s: { index: number; parent: number | null }) =>
    top === null ? s.parent === null : s.index === top;
  const parentOf = (s: { index: number; parent: number | null }) =>
    isRoot(s) || s.parent === null ? null : idOf(s.parent);
  const nodes: MapNode[] = [];
  const info = new Map<string, Omit<Box, "x" | "y" | "w" | "h" | "side">>();
  /** The sections a chat is working on, spinning in their box. */
  const workingOn = new Set<string>();
  let read: string | null = null;
  /** The doc's text, read once however many sections ask. */
  const text = () => (read ??= docText());
  for (const s of tree.sections) {
    if (branch && !branch.has(s.index)) continue;
    const id = idOf(s.index);
    const heading = s.path.at(-1) ?? "";
    const here = threads.filter((t) => samePath(t.path, s.path));
    nodes.push({
      id,
      parent: parentOf(s),
      // Just its name (Mock 10): what hangs off it says what's happening there.
      ...sectionSize(heading, null, "", 0, isRoot(s)),
    });
    info.set(id, {
      id,
      kind: "section",
      index: s.index,
      heading,
      parent: parentOf(s),
    });
    // A branch hangs off the thread it came from (10.5), so each comes after its source.
    const onSection = new Set(here.map((t) => t.id));
    const depth = (t: ThreadView, seen = new Set<string>()): number => {
      const from = t.branchedFrom?.thread;
      if (!from || !onSection.has(from) || seen.has(t.id)) return 0;
      const source = here.find((x) => x.id === from);
      return source ? 1 + depth(source, new Set([...seen, t.id])) : 0;
    };
    // The section's own Execute and Fact-check: the latest shows as one mark on its box.
    let run: ThreadView | undefined;
    /** A chat hung off another chat on this section: its label, not the box, says it's working. */
    const offChat = (t: ThreadView) =>
      !!t.branchedFrom?.thread && onSection.has(t.branchedFrom.thread);
    // Any chat at work on it spins the box, a Check or Execute too: its mark shows only
    // once it waits on the person. An explore spins on its option instead.
    // Working until its result lands, never until its closing reply ends (working.ts).
    if (here.some((t) => workingOnMap(t) && !t.explores && !offChat(t))) workingOn.add(id);
    for (const t of [...here].sort((a, b) => depth(a) - depth(b))) {
      const tid = `t:${t.id}`;
      if (t.purpose && t.action) {
        // The newest run is the box's mark: an older check must not speak for a newer one (31.9).
        if (!run || (t.startedAt ?? "") >= (run.startedAt ?? "")) run = t;
        continue;
      }
      const from = t.branchedFrom?.thread;
      // A thread exploring an option hangs off that option's box (fixed up below if it isn't drawn).
      const parent = t.explores
        ? `o:${t.explores.option}`
        : from && onSection.has(from)
          ? `t:${from}`
          : id;
      // A thread is a label on the line to its choices; one with none is counted on its section below.
      // Working: a spinner before its name takes room too.
      const spins = workingOnMap(t) && parent !== id && !t.explores;
      nodes.push({
        id: tid,
        parent,
        w: labelWidth(t.title) + (spins ? SPIN_ROOM : 0),
        h: 36,
        closer: LABEL_CLOSER,
      });
      info.set(tid, {
        id: tid,
        kind: "thread",
        index: s.index,
        thread: t,
        heading: t.title,
        parent,
        ...(spins ? { spins } : {}),
      });
    }
    // Links to other docs' sections (8.6): one badge on the section, with the list on a click.
    const seen = new Set<string>();
    const outLinks: NonNullable<Box["outLinks"]> = [];
    for (const l of links ? s.linksOut : []) {
      if (l.sameDoc || l.embed) continue;
      const to = resolveWiki(docs, docPath, l.target, l.heading);
      const doc = to.kind === "doc" ? to.path : null;
      const key = `${doc ?? l.target}#${l.heading ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      outLinks.push({
        doc,
        heading: l.heading,
        label: doc
          ? [
              doc.replace(/\.md$/i, "").split("/").pop() ?? doc,
              ...(l.heading ? l.heading.split("#") : []),
            ].join(" › ")
          : `${l.target} (no such doc)`,
      });
    }
    const own = info.get(id);
    // Links to outside addresses in its own text: one mark beside its name.
    const web = webLinks(text().slice(s.headingRange?.to ?? s.ownRange.from, s.ownRange.to)).map(
      (l) => ({ label: l.label, url: l.url }),
    );
    if (own && web.length > 0) own.webLinks = web;
    // Its picture (36.4): the first image, drawing or diagram its own text holds.
    const visuals = visualsIn(text().slice(s.headingRange?.to ?? s.ownRange.from, s.ownRange.to));
    if (own && visuals[0]) {
      own.visual = visuals[0];
      own.visuals = visuals;
    }
    if (own && outLinks.length > 0) {
      own.outLinks = outLinks;
      const only = outLinks[0];
      const ownText = text()
        .slice(s.headingRange?.to ?? s.ownRange.from, s.ownRange.to)
        .trim();
      if (
        s.children.length === 0 &&
        outLinks.length === 1 &&
        only?.doc &&
        !only.heading &&
        /^\[\[[^\]]+\]\]$/.test(ownText)
      )
        own.page = only.doc;
      // Room for the badge beside the name; a page's mark is narrower than "↗ 1".
      const node = nodes.find((n) => n.id === id);
      if (node) {
        const size = sectionSize(heading, null, "", outLinks.length, isRoot(s));
        Object.assign(node, own.page ? { ...size, w: size.w - pageNarrower() } : size);
      }
    }
    if (run?.action && run.purpose) {
      const own = info.get(id);
      if (own) {
        // Still open, against the box's text now: a fix that landed, or a line fixed by hand, closes one (31.9).
        const issues =
          checkState(run, text().slice(s.headingRange?.to ?? s.ownRange.from, s.ownRange.to))
            ?.open ?? 0;
        own.run = { state: run.action.state, purpose: run.purpose, thread: run, issues };
      }
    }
    // Each thread's option sets, one family per choice: a first set and the
    // narrower sets found exploring it. A choice still open shows its
    // options; a choice made folds the rest into a chip that opens again; a
    // set of parts shows those not yet kept or dropped.
    // A set a chat proposed for another box (2026-12-12) is drawn under that box, not its chat's.
    for (const t of threads) {
      const offers = t.items.flatMap((x) =>
        x.kind === "options" && samePath(x.box ?? t.path, s.path) ? [x] : [],
      );
      if (offers.length === 0) continue;
      // From a chat on another box: under this box itself, as no label of that chat is here.
      const elsewhere = !samePath(t.path, s.path);
      type Offer = (typeof offers)[number];
      const familyOf = (x: Offer): Offer => {
        let at = x;
        for (let n = 0; at.within && n < 20; n++) {
          const up = offers.find((y) => y.options.some((o) => o.id === at.within));
          if (!up) break;
          at = up;
        }
        return at;
      };
      const firsts = offers.filter((x) => familyOf(x) === x);
      // A choice asked again replaces the earlier ask: by its heading, or the section's own.
      // Tasks proposed one by one (31.12) add up: each set is its own, never an ask again.
      const keyOf = (x: Offer) =>
        x.options.every((o) => o.task)
          ? `t:${x.options[0]?.id ?? ""}`
          : `${x.several ? "s" : "h"}:${(x.heading ?? "").toLowerCase()}`;
      const latest = new Map(firsts.map((f) => [keyOf(f), f] as const));
      const exploredIds = new Set(offers.flatMap((x) => x.explored));
      const optionBox = (
        o: Offer["options"][number],
        parentId: string,
        extra: { notPicked?: boolean; several?: boolean; skipped?: boolean } = {},
      ) => {
        const oid = `o:${o.id}`;
        // Working on it now: in this thread, or in the thread exploring it (30.32).
        const exploring =
          (t.busy && exploredIds.has(o.id) && !offers.some((x) => x.within === o.id)) ||
          threads.some((th) => th.busy && th.explores?.option === o.id);
        const sub = exploring ? "Exploring…" : clip(o.why ?? plainLine(o.text), 46);
        nodes.push({ id: oid, parent: parentId, ...boxSize(o.title, sub) });
        info.set(oid, {
          id: oid,
          kind: "option",
          index: s.index,
          thread: t,
          option: o,
          sub,
          exploring,
          explored: exploredIds.has(o.id),
          ...(extra.notPicked ? { notPicked: true } : {}),
          ...(extra.several ? { several: true } : {}),
          ...(extra.skipped ? { skipped: true } : {}),
          heading: o.title,
          parent: parentId,
        });
      };
      // Two or more choices in one thread: each hangs under its own name, so
      // "Who we target first" and "What we offer" don't read as one list.
      const named = firsts.filter((f) => !f.several && f.heading).length > 1;
      for (const f of firsts) {
        const family = offers.filter((x) => familyOf(x) === f);
        let tid = elsewhere ? id : `t:${t.id}`;
        // A choice whose subsection is in the doc hangs off that box, under its name.
        const name = f.heading?.trim().toLowerCase();
        // A thread exploring an option keeps its choices under that option.
        const home =
          name && !t.explores
            ? tree.sections.find(
                (x) =>
                  x.path.length > s.path.length &&
                  samePath(x.path.slice(0, s.path.length), s.path) &&
                  x.path.at(-1)?.trim().toLowerCase() === name,
              )
            : undefined;
        // An Execute's thread isn't drawn as a label: its
        // choices still need a line of their own, or they scatter round the section.
        const isRun = Boolean(t.purpose && t.action);
        if (home) {
          // Under its own section, which already names the decision: no label
          // between them, or the thread's title would repeat on every choice.
          tid = idOf(home.index);
        } else if ((f.heading && !f.several && named) || isRun) {
          const did = `d:${t.id}:${f.options[0]?.id ?? f.heading ?? t.id}`;
          const at = isRun ? id : tid;
          const label = f.heading ?? null;
          nodes.push({
            id: did,
            parent: at,
            // A choice's name: the chat's spinner is on its box or its own label.
            w: labelWidth(label ?? t.title),
            h: 36,
            closer: LABEL_CLOSER,
          });
          info.set(did, {
            id: did,
            kind: "thread",
            index: s.index,
            thread: t,
            ...(label ? { label } : {}),
            heading: f.heading ?? t.title,
            parent: at,
          });
          tid = did;
        }
        if (f.several) {
          // Parts asked again, as a rethink, replace the earlier parts with the same name.
          if (latest.get(keyOf(f)) !== f) continue;
          // Parts kept are in the doc; parts dropped are gone, back only with ⌘Z (map-delete.ts).
          for (const o of f.options)
            if (!f.added.includes(o.id) && !f.skipped.includes(o.id))
              optionBox(o, tid, { several: true });
          continue;
        }
        // Picked here, or in a thread exploring one of these options.
        const familyIds = new Set(family.flatMap((x) => x.options.map((o) => o.id)));
        const picked =
          family.some((x) => x.used) ||
          threads.some(
            (th) =>
              th.explores &&
              familyIds.has(th.explores.option) &&
              th.items.some((x) => x.kind === "options" && x.used !== null),
          );
        if (picked) {
          // The rest, folded: a chip that opens to them, still to explore or switch to.
          const rest = family.flatMap((x) => x.options.filter((o) => o.id !== x.used));
          // The pick and any added beside it are in the doc; the rest fold.
          const usedIds = new Set(family.flatMap((x) => [...(x.used ? [x.used] : []), ...x.added]));
          const left = rest.filter((o) => !usedIds.has(o.id));
          if (left.length === 0) continue;
          const fid = `f:${f.options[0]?.id ?? t.id}`;
          const label = `${String(left.length)} not picked`;
          const open = unfolded.has(fid);
          nodes.push({ id: fid, parent: tid, ...boxSize(label, "") });
          info.set(fid, {
            id: fid,
            kind: "option",
            index: s.index,
            thread: t,
            fold: {
              open,
              count: left.length,
              items: left.map((o) => {
                const pick = family.find((x) => x.used);
                const kept = pick?.options.find((p) => p.id === pick.used);
                return {
                  title: o.title,
                  why: o.why ?? null,
                  note: family.some((x) => x.skipped.includes(o.id))
                    ? foldNote("dropped", family.find((x) => x.decided?.[o.id])?.decided?.[o.id])
                    : foldNote(
                        "passed",
                        kept ? pick?.decided?.[kept.id] : undefined,
                        kept?.title ?? null,
                      ),
                };
              }),
            },
            sub: open ? "Hide" : "Show",
            heading: label,
            parent: tid,
          });
          if (open) for (const o of left) optionBox(o, fid, { notPicked: true });
          continue;
        }
        const current = latest.get(keyOf(f)) === f;
        const shownSets = family.filter((x) => x !== f || current);
        const shown = shownSets.flatMap((x) =>
          x === f
            ? x.options.map((o) => ({ o, under: null as string | null }))
            : x.within
              ? x.options.map((o) => ({ o, under: x.within ?? null }))
              : [],
        );
        // An earlier ask of the same choice: only what was explored stays.
        if (!current)
          shown.push(
            ...f.options.filter((o) => exploredIds.has(o.id)).map((o) => ({ o, under: null })),
          );
        // Dropped while still open: gone, back only with ⌘Z (map-delete.ts).
        const dropped = new Set(family.flatMap((x) => x.skipped));
        const open = shown.filter((x) => !dropped.has(x.o.id));
        const shownIds = new Set(open.map((x) => x.o.id));
        for (const { o, under } of open)
          optionBox(o, under && shownIds.has(under) ? `o:${under}` : tid);
      }
    }
    // An edit a thread proposed to this section: a dashed box until it's used or set aside.
    for (const p of previews) {
      const part = p.parts.find((x) => samePath(x.path, s.path));
      const t = threads.find((x) => x.id === p.thread);
      if (!part || !t) continue;
      const eid = `p:${p.thread}`;
      // The change itself ("£5 → £2.99"), not the section's opening words (17.2).
      const before = plainText(
        withoutHeading(docText().slice(s.ownRange.from, s.ownRange.to), s.path.at(-1)),
      );
      const after = plainText(withoutHeading(part.proposed, s.path.at(-1)));
      const firstLine = changeSummary(before, after);
      const change = changedWords(before, after);
      // Under its thread when the thread is on this section; else under the section it edits.
      const under = samePath(t.path, s.path) ? `t:${t.id}` : id;
      // A check's fix waits as one faint line per change, each kept or dropped (31.9).
      const claims = t.purpose === "check" ? checkState(t, null)?.claims : undefined;
      if (claims) {
        for (const fix of checkFixes(part, claims)) {
          const fid = `${eid}:${id}:h${String(fix.hunk)}`;
          const title = fix.now || fix.was;
          nodes.push({ id: fid, parent: under, ...boxSize(title, "") });
          info.set(fid, {
            id: fid,
            kind: "edit",
            index: s.index,
            thread: t,
            fix,
            option: { id: eid, title, text: fix.now },
            heading: "Fix",
            parent: under,
          });
        }
        continue;
      }
      nodes.push({ id: `${eid}:${id}`, parent: under, ...boxSize(firstLine, "") });
      info.set(`${eid}:${id}`, {
        id: `${eid}:${id}`,
        kind: "edit",
        index: s.index,
        thread: t,
        option: {
          id: eid,
          title: "Proposed edit",
          text: withoutHeading(part.proposed, s.path.at(-1)).trim(),
        },
        heading: "Proposed edit",
        sub: firstLine,
        change,
        parent: under,
      });
    }
  }
  // Threads before subsections, so they sit nearest their section.
  const near = (n: MapNode) =>
    Number(
      n.id.startsWith("t:") ||
        n.id.startsWith("d:") ||
        n.id.startsWith("o:") ||
        n.id.startsWith("a:") ||
        n.id.startsWith("p:") ||
        n.id.startsWith("l:"),
    );
  nodes.sort((a, b) => near(b) - near(a));
  // A box whose parent isn't drawn, such as a thread exploring an option now folded away,
  // hangs off its section instead.
  // A thread with nothing drawn off it isn't a box: it's counted on its section as 💬.
  const childOf = () => new Set(nodes.flatMap((n) => (n.parent ? [n.parent] : [])));
  // A choice's name with all its options added has nothing under it: it goes.
  const named = childOf();
  for (let k = nodes.length - 1; k >= 0; k--) {
    const n = nodes[k];
    if (!n?.id.startsWith("d:") || named.has(n.id)) continue;
    nodes.splice(k, 1);
    info.delete(n.id);
  }
  const hasChild = childOf();
  for (let k = nodes.length - 1; k >= 0; k--) {
    const n = nodes[k];
    if (!n?.id.startsWith("t:") || hasChild.has(n.id)) continue;
    const i = info.get(n.id);
    const sec = i ? info.get(idOf(i.index)) : undefined;
    if (i?.thread && sec) sec.chats = [...(sec.chats ?? []), i.thread];
    nodes.splice(k, 1);
    info.delete(n.id);
  }
  const drawn = new Set(nodes.map((n) => n.id));
  const squash = (x: string) => x.replace(/\s+/g, " ").trim().toLowerCase();
  /** The heading a used option became, under the section it was offered on. */
  const headingOf = (t: ThreadView): string | null => {
    if (!t.explores) return null;
    const { thread: from, option } = t.explores;
    const offered = threads.find((x) => x.id === from);
    const set = offered?.items.find(
      (x) => x.kind === "options" && x.options.some((o) => o.id === option),
    );
    const title =
      set?.kind === "options" ? set.options.find((o) => o.id === option)?.title : undefined;
    const at = (set?.kind === "options" ? set.box : undefined) ?? offered?.path;
    if (!title || !at) return null;
    const s = tree.sections.find(
      (x) =>
        x.path.length > at.length &&
        samePath(x.path.slice(0, at.length), at) &&
        squash(x.path.at(-1) ?? "") === squash(title),
    );
    return s ? idOf(s.index) : null;
  };
  for (const n of nodes) {
    if (n.parent === null || drawn.has(n.parent)) continue;
    const i = info.get(n.id);
    // A thread exploring an option that's now a heading hangs off that heading.
    const became = i?.thread ? headingOf(i.thread) : null;
    const section = became && drawn.has(became) ? became : i ? idOf(i.index) : null;
    n.parent = section && section !== n.id ? section : null;
    if (i) i.parent = n.parent;
  }
  // View's Hide: each closed branch leaves, and one chip per parent says how many went.
  const closedOff: string[] = [];
  if (hideClosed) {
    const isSection = (id: string) => info.get(id)?.kind === "section";
    const kids = new Map<string, string[]>();
    for (const n of nodes)
      if (n.parent && isSection(n.id)) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n.id]);
    const kidsOf = (id: string) => kids.get(id) ?? [];
    const openUnder = (id: string): boolean => {
      const st = marks[id]?.status;
      return (!!st && !isClosed(st)) || kidsOf(id).some(openUnder);
    };
    // A closed task with nothing open under it; or a plain section whose every heading is one.
    const closedBy = (keep: boolean) => {
      const closed = (id: string): boolean => {
        if (keep && closedKept.has(id)) return false;
        const st = marks[id]?.status;
        if (st) return isClosed(st) && !kidsOf(id).some(openUnder);
        return kidsOf(id).length > 0 && kidsOf(id).every(closed);
      };
      return closed;
    };
    const closed = closedBy(true);
    const closedOnceGone = closedBy(false);
    const size = (id: string): number => 1 + kidsOf(id).reduce((n, k) => n + size(k), 0);
    const root = nodes.find((n) => n.parent === null)?.id;
    for (const [parent, under] of kids) {
      // Under a closed parent they went with it.
      if (!isSection(parent) || (parent !== root && closed(parent))) continue;
      const gone = under.filter(closed);
      if (gone.length === 0) continue;
      const id = closedChip(parent);
      const open = unfolded.has(id);
      const count = gone.reduce((n, k) => n + size(k), 0);
      const label = open ? `Hide ${String(count)}` : `${String(count)} hidden`;
      nodes.push({ id, parent, ...boxSize(label, "") });
      info.set(id, {
        id,
        kind: "option",
        index: info.get(parent)?.index ?? 0,
        fold: { open, count },
        closed: true,
        heading: label,
        parent,
      });
      if (!open) closedOff.push(...gone);
    }
    // Kept for a beat, a box the chip will take fades on its way there.
    for (const n of nodes) {
      const i = info.get(n.id);
      if (i && n.parent && closedKept.has(n.id) && closedOnceGone(n.id))
        i.leaving = !unfolded.has(closedChip(n.parent));
    }
  }
  const ordered = [
    nodes.find((n) => n.parent === null),
    ...nodes.filter((n) => n.parent !== null),
  ].filter((n): n is MapNode => Boolean(n));
  // Each box keeps the side it was given while the map is open; a new branch
  // takes the side its boxes were on, so a Use never swaps the map round (30.35).
  // A decision's name, on its label or the section a Use of it makes.
  const nameOf = (id: string) => {
    const i = info.get(id);
    if (i?.kind === "section" || id.startsWith("d:")) return i?.heading;
    // A thread's label carries the name of its one named set, if it has one.
    if (id.startsWith("t:") && i?.thread) {
      const sets = i.thread.items.filter((x) => x.kind === "options");
      const only = sets.length === 1 ? sets[0] : undefined;
      return only?.kind === "options" && only.heading ? only.heading : undefined;
    }
    return undefined;
  };
  // Sides come from the whole map at box size: text headings and folded
  // branches are smaller, and mustn't swap a branch to the other side.
  const full = mindLayout(ordered, keptSides(ordered, withNames(ordered, sidesKept, nameOf)));
  keepSides(sidesSeen(full, nameOf));
  const rootId = ordered[0]?.id ?? null;
  const sides = new Map<string, -1 | 1>();
  for (const n of ordered) {
    const side = full.get(n.id)?.side;
    if (n.parent === rootId && side) sides.set(n.id, side);
  }
  const kidsOf = new Map<string, string[]>();
  for (const n of ordered)
    if (n.parent) kidsOf.set(n.parent, [...(kidsOf.get(n.parent) ?? []), n.id]);
  const below = (id: string): string[] => (kidsOf.get(id) ?? []).flatMap((k) => [k, ...below(k)]);
  const hidden = new Set<string>();
  for (const n of ordered) {
    const i = info.get(n.id);
    // A section folds what's under it; a thread's line or a choice's name folds its options.
    if ((i?.kind !== "section" && i?.kind !== "thread") || n.parent === null) continue;
    const under = below(n.id);
    if (under.length === 0) continue;
    // What a folded one says it holds: the headings and choices right under it, not all below those.
    const count = (kidsOf.get(n.id) ?? []).filter(
      (u) => info.get(u)?.kind === "section" || u.startsWith("o:") || u.startsWith("a:"),
    ).length;
    i.branch = { folded: folded.has(n.id), hidden: Math.max(1, count) };
    if (folded.has(n.id)) for (const u of under) hidden.add(u);
  }
  for (const id of closedOff) for (const u of [id, ...below(id)]) hidden.add(u);
  /** Room a heading's marks take beside its name: owner, status and priority on the left, a linked issue's number on the right. */
  const markW = new Map<string, number>();
  const marksRoom = (n: MapNode) => {
    const i = info.get(n.id);
    // Every heading but the title shows its marks, a focused branch's top too.
    const m = i?.kind === "section" && i.index !== 0 ? marks[n.id] : undefined;
    const ran = runMark(i?.run);
    // A task draws no link mark: its links are its text's, read on the page (Harshit, 2026-12-13).
    const linked = !!i?.webLinks && !m?.status;
    // A chat on it working, as /plan or /deeper does: a spinner, for the whole run.
    const working = workingOn.has(n.id);
    if (
      !i ||
      ((!m || (!m.status && !m.owner && !m.priority && !m.due && !m.color && !m.issue)) &&
        !ran &&
        !linked &&
        !working)
    )
      return n;
    if (m) i.marks = m;
    if (working) i.working = true;
    const extra =
      (linked ? LINK_ROOM : 0) +
      (m?.owner ? OWNER_ROOM : 0) +
      (m?.priority ? LOOK_ROOM : 0) +
      (m?.due ? dueRoom(dueLabel(m.due)) : 0) +
      (m?.status ? STATUS_ROOM : 0) +
      issueRoom(m?.issue) +
      // A task's tool, after its name (31.3).
      (m?.status && i.heading && taskService(i.heading) ? TOOL_ROOM : 0) +
      (ran ? STATUS_ROOM : 0) +
      (working ? SPIN_ROOM : 0);
    markW.set(n.id, extra);
    return { ...n, w: n.w + extra };
  };
  const visible = ordered
    .filter((n) => !hidden.has(n.id))
    .map((raw) => {
      const n = marksRoom(raw);
      const i = info.get(n.id);
      // An option is text on a dashed line too: its reason shows on hover.
      // A check's fix is text on a dashed line too: the old words struck, then the new, then its source.
      // A proposed edit too, as a check's fix is drawn (2026-12-08): it was a card with
      // Use and Drop crowding its name, when options and fixes had become lines.
      if (i?.kind === "edit" && !i.fix && i.change) {
        i.textual = true;
        const c = i.change;
        return {
          ...n,
          w: Math.min(
            FIX_MAX,
            (c.was ? textWidth(c.was, 0) : 0) + (c.now ? textWidth(c.now, 0) : 0) ||
              textWidth("No change", 0),
          ),
          h: TEXT_H,
          line: TEXT_LINE,
        };
      }
      if (i?.kind === "edit" && i.fix) {
        i.textual = true;
        const f = i.fix;
        return {
          ...n,
          // As wide as its words, within a box's widest: past that its text ends in "…".
          w: Math.min(
            FIX_MAX,
            textWidth(f.was, 0) +
              (f.now ? textWidth(f.now, 0) : 0) +
              (f.source ? textWidth(sourceLabel(f.source), 0) * 0.85 : 0),
          ),
          h: TEXT_H,
          line: TEXT_LINE,
        };
      }
      if (i?.kind === "option" && i.option && !i.fold) {
        // Being explored: a spinner before its name takes room too.
        const w =
          textWidth(i.option.title, 0) +
          (i.exploring ? 20 : 0) +
          // A task /plan offers (31.7): ◌ before its name, its tool after.
          (i.thread?.plans || i.option.task
            ? STATUS_ROOM + (taskService(i.option.title) ? TOOL_ROOM : 0)
            : 0);
        // Among pills it is one too, dashed while it is only offered.
        if (pills) {
          i.pill = true;
          return { ...n, w: w + PILL_PAD, h: PILL_H };
        }
        i.textual = true;
        return { ...n, w, h: TEXT_H, line: TEXT_LINE };
      }
      // A box with a picture (36.4) is as wide as its thumbnail and tall enough for it,
      // and stays a box however deep it is.
      if (i?.visual)
        return {
          ...n,
          w: Math.max(n.w, PICTURE.w + 24),
          h: n.h + PICTURE_ROOM,
          // Its lines meet its name, not the middle of its picture.
          line: -PICTURE_ROOM / 2,
        };
      const level = i?.kind === "section" ? (tree.sections[i.index]?.path.length ?? 1) - 1 : 0;
      // The centre stays a box, however deep the focused branch's top is. A task is a pill at
      // any level, the first too: one look for every task (Harshit, 2026-12-13).
      if (!i || (level < 2 && !i.marks?.status) || n.parent === null) return n;
      const w =
        textWidth(i.heading, i.outLinks?.length ?? 0) -
        (i.page ? pageNarrower() : 0) +
        (markW.get(n.id) ?? 0);
      // A pill: its name with room at each rounded end, its lines meeting its middle.
      if (pills) {
        i.pill = true;
        return { ...n, w: w + PILL_PAD, h: PILL_H };
      }
      i.textual = true;
      return { ...n, w, h: TEXT_H, line: TEXT_LINE };
    });
  const placed = mindLayout(visible, sides);
  const out: Box[] = [];
  for (const [id, p] of placed) {
    const i = info.get(id);
    if (!i) continue;
    out.push({ ...i, x: p.x, y: p.y, w: p.w, h: p.h, side: p.side });
  }
  // Each box sits where the layout puts it, moved by its own offset and every
  // parent's: a dragged branch carries everything under it.
  const byId = new Map(out.map((b) => [b.id, b]));
  for (const [id, d] of offsetsOf(out, moved, drag)) {
    const box = byId.get(id);
    if (!box) continue;
    box.x += d.dx;
    box.y += d.dy;
    box.shifted = true;
  }
  return out;
}
