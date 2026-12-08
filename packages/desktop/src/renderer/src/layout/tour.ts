/**
 * The tour (30.51): four tips, none at the start. Each waits for the moment the
 * person does the thing that makes it useful (`tipDue`), points at that thing alone,
 * shows once, and never shows to someone who has already done what it teaches.
 * Nothing is dimmed or blocked. Help → Show the Tour Again plays them in turn.
 *
 * Keeping it true: every tip is here, with what it points at and its words; an
 * action's name comes from `ACTION_NAME`, so a rename reaches the tip. `src/tour-targets.test.ts`
 * fails, naming the tip, when what a tip points at is no longer in the app's code,
 * and `pnpm check:ui` plays each moment in the built app. A change to anything a
 * tip points at or names updates the tip in the same change (AGENTS.md).
 */
import { ACTION_NAME, MENU_ORDER } from "./name-command.ts";

export type Side = "above" | "below" | "left" | "right";

export type TipId = "pick" | "actions" | "ask" | "page";

export type TourStep = {
  id: TipId;
  title: string;
  text: string;
  /**
   * What it points at: the first selector with one wholly in sight, else the
   * first with one partly in sight, as on a map too wide for a small window.
   */
  targets: readonly string[];
  /** What those hang off, for a window too small to show even part of one. */
  near?: string;
  /** An answer with no options, or the tour shown again: what to point at, and say, instead. */
  otherwise?: { title: string; text: string; targets: readonly string[] };
  /** The sides to try, the best first. */
  sides: readonly Side[];
  /** The view it needs, for the tour shown again. */
  view?: "page" | "map";
  /** A side panel it points into, opened for it. */
  panel?: "left" | "right";
  /** Using an option is the step itself: the next tip follows. */
  doneOnUse?: boolean;
};

export const TOUR: readonly TourStep[] = [
  {
    id: "pick",
    title: "Pick what fits",
    text: "These are ways you could go. Keep the ones you like on your map.",
    // A faint option on the map, never a planned step; too small to show one, the thread it hangs off.
    targets: [".map-option:not(.not-picked):not(.edit):not(.map-step)"],
    near: ".map-thread",
    otherwise: {
      title: "Start from a box",
      text: "Pick any box to go deeper on it.",
      targets: [".map-box:not(.title)", ".map-box"],
    },
    sides: ["above", "below", "left", "right"],
    view: "map",
    doneOnUse: true,
  },
  {
    id: "actions",
    title: "Press / for what your agent can do here",
    text: `${MENU_ORDER.slice(0, -1)
      .map((r) => ACTION_NAME[r])
      .join(
        ", ",
      )} or ${ACTION_NAME[MENU_ORDER.at(-1) ?? "build"]}. Each one lands back on your map.`,
    // The box the person picked; shown again with none picked, any box will do.
    targets: [".map-box.selected:not(.title)"],
    otherwise: {
      title: "Press / on a box for what your agent can do",
      text: `${MENU_ORDER.slice(0, -1)
        .map((r) => ACTION_NAME[r])
        .join(
          ", ",
        )} or ${ACTION_NAME[MENU_ORDER.at(-1) ?? "build"]}. Each one lands back on your map.`,
      targets: [".map-box:not(.title)", ".map-box"],
    },
    sides: ["above", "below", "right", "left"],
    view: "map",
  },
  {
    id: "ask",
    title: "Ask the next question here",
    text: "It builds on what's already on your map.",
    // The Mac's right panel, or the web map's.
    targets: [".right-sidebar .think-composer", ".web-chat .think-composer"],
    sides: ["left", "above"],
    panel: "right",
  },
  {
    id: "page",
    title: "Read it as a page",
    text: "The same map, as text. It's saved as a file you own.",
    targets: ['.segmented[aria-label="View"]'],
    sides: ["below", "left"],
  },
];

/** What the person has done, as far as the tips care. */
export type TipFacts = {
  /** An answer put ideas on the map that are still to keep or drop. */
  ideas: boolean;
  /** They kept one of them. */
  kept: boolean;
  /** They picked a box on the map, other than its title. */
  pickedBox: boolean;
  /** They pressed / on the map or ran one of the four actions. */
  foundActions: boolean;
  /** An agent's answer has ended here. */
  answered: boolean;
  /** They have looked at the page. */
  openedPage: boolean;
};

/**
 * The tip whose moment has come, if any: the first in the tour's order that is due,
 * hasn't been seen, and doesn't teach what the person already did.
 */
export function tipDue(
  f: TipFacts,
  seen: ReadonlySet<TipId>,
  /** Tips with nothing to point at here, as the web map has no page. */
  skip: readonly TipId[] = [],
): TipId | null {
  const due: Record<TipId, boolean> = {
    pick: f.ideas && !f.kept,
    actions: f.pickedBox && !f.foundActions,
    ask: f.answered,
    page: f.kept && !f.openedPage,
  };
  return TOUR.find((t) => due[t.id] && !seen.has(t.id) && !skip.includes(t.id))?.id ?? null;
}

/** What is kept about the tips on this Mac: those seen, and what the person has already done. */
export type TipsKept = { seen: TipId[]; kept: boolean; foundActions: boolean; openedPage: boolean };

const TIPS_KEY = "anur.tips";
const NOTHING: TipsKept = { seen: [], kept: false, foundActions: false, openedPage: false };

export function loadTips(storage: Pick<Storage, "getItem"> | undefined): TipsKept {
  try {
    const raw = JSON.parse(storage?.getItem(TIPS_KEY) ?? "null") as Partial<TipsKept> | null;
    const ids = new Set(TOUR.map((t) => t.id));
    return {
      seen: Array.isArray(raw?.seen) ? raw.seen.filter((id) => ids.has(id)) : [],
      kept: raw?.kept === true,
      foundActions: raw?.foundActions === true,
      openedPage: raw?.openedPage === true,
    };
  } catch {
    return NOTHING;
  }
}

export function saveTips(storage: Pick<Storage, "setItem"> | undefined, kept: TipsKept): void {
  try {
    storage?.setItem(TIPS_KEY, JSON.stringify(kept));
  } catch {
    // Storage blocked: a tip may show once more, nothing worse.
  }
}

/** Said where the tour is asked for with no map open. */
export const TOUR_NEEDS_MAP = "Start or open a map first. The tour shows you around it.";

export type Rect = { left: number; top: number; width: number; height: number };

const GAP = 14;
const EDGE = 12;
/** Along a side, how far a tip slides to clear what's there, the least first. */
const SLIDES = [0, -40, 40, -80, 80, -120, 120, -160, 160];

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/** Whether a target is wholly inside what shows it, so a tip never points off screen. */
export function inSight(r: Rect, frame: Rect): boolean {
  return (
    r.width > 0 &&
    r.height > 0 &&
    r.left >= frame.left &&
    r.top >= frame.top &&
    r.left + r.width <= frame.left + frame.width &&
    r.top + r.height <= frame.top + frame.height
  );
}

/** Enough of a target cut off by its frame's edge to point at. */
const PART = 28;

/** The part of a target inside its frame, or null when too little of it is. */
export function partInSight(r: Rect, frame: Rect): Rect | null {
  const left = Math.max(r.left, frame.left);
  const top = Math.max(r.top, frame.top);
  const width = Math.min(r.left + r.width, frame.left + frame.width) - left;
  const height = Math.min(r.top + r.height, frame.top + frame.height) - top;
  return width >= PART && height >= PART ? { left, top, width, height } : null;
}

/**
 * Where a tip goes: beside its target, inside the window, never over the
 * target, and over as little else as it can, earlier sides winning a tie.
 */
export function bubbleAt(
  target: Rect,
  sides: readonly Side[],
  bubble: { width: number; height: number },
  win: { width: number; height: number },
  around: readonly Rect[] = [],
): { left: number; top: number } {
  const clamp = (v: number, size: number, room: number) =>
    Math.max(EDGE, Math.min(v, room - size - EDGE));
  const middle = target.left + target.width / 2 - bubble.width / 2;
  const spot: Record<Side, { left: number; top: number }> = {
    above: { left: middle, top: target.top - bubble.height - GAP },
    below: { left: middle, top: target.top + target.height + GAP },
    // Beside, its foot on the target's, so a tip by a low box stays by it.
    left: {
      left: target.left - bubble.width - GAP,
      top: target.top + target.height - bubble.height,
    },
    right: { left: target.left + target.width + GAP, top: target.top },
  };
  let best = { left: EDGE, top: EDGE };
  let least = Infinity;
  for (const side of [...sides, "below", "above", "left", "right"] as const) {
    const upright = side === "left" || side === "right";
    for (const slide of SLIDES) {
      const at = {
        left: clamp(spot[side].left + (upright ? 0 : slide), bubble.width, win.width),
        top: clamp(spot[side].top + (upright ? slide : 0), bubble.height, win.height),
      };
      const box = { ...at, ...bubble };
      // Over its own target is worst of all.
      const cost =
        overlap(box, target) * 100_000 + around.reduce((sum, r) => sum + overlap(box, r), 0);
      if (cost < least) {
        least = cost;
        best = at;
      }
    }
  }
  return best;
}
