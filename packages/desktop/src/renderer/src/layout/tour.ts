/**
 * The tour (30.51): three tips, each shown as the person reaches what it's
 * about and pointing at that thing alone. Nothing is dimmed or blocked: the
 * person does the step itself, or presses Next.
 */
export type Side = "above" | "below" | "left" | "right";

export type TourStep = {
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
    title: "Pick what fits",
    text: "These are ways you could go. Add the ones you like to your map.",
    // On the map; in a window too small to show one, its row in the open thread.
    targets: [".map-option:not(.not-picked):not(.edit)", ".right-sidebar .think-offer:not(.used)"],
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
    title: "Ask the next question here",
    text: "It builds on what's already on your map.",
    targets: [".right-sidebar .think-composer"],
    sides: ["left", "above"],
    panel: "right",
  },
  {
    title: "Read it as a page",
    text: "The same map, as text. It's saved as a file you own.",
    targets: ['.segmented[aria-label="View"]'],
    sides: ["below", "left"],
  },
];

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
