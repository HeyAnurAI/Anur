import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TOUR, bubbleAt, inSight, partInSight, type Rect } from "../layout/tour.ts";

/** How often a tip looks for its target, which moves as the map and panels do. */
const LOOK_MS = 250;

/** What a bubble keeps off: boxes, and the buttons a person would reach for. */
const KEEP_CLEAR =
  ".map-box, .map-option, .map-thread, .map-tool, .think-offer button, .think-composer";

const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
};

/** Whether it's what's drawn there, top to bottom, as an option half under the hint bar isn't. */
function onTop(el: Element, r: Rect): boolean {
  const x = r.left + r.width / 2;
  return [r.top + 6, r.top + r.height / 2, r.top + r.height - 6].every((y) => {
    const top = document.elementsFromPoint(x, y).find((e) => !e.closest(".tour"));
    return !!top && el.contains(top);
  });
}

/** The first match wholly in sight, within the map or panel that holds it; or, `cut`, the part of one that is. */
function visible(selector: string, cut = false): Rect | null {
  const all = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  for (const el of document.querySelectorAll(selector)) {
    if (!el.checkVisibility({ checkVisibilityCSS: true })) continue;
    // The map, the Mac's right panel, or the web map's.
    const frame = el.closest(".map, .right-sidebar, .web-chat");
    const r = rectOf(el);
    const within = frame ? rectOf(frame) : all;
    const shown = cut ? partInSight(r, within) : inSight(r, within) ? r : null;
    if (shown && onTop(el, shown)) return shown;
  }
  return null;
}

type Shown = { title: string; text: string; target: Rect; around: Rect[] };

/**
 * One tip (30.51): a ring on the thing it names and a bubble beside it. It
 * waits until that thing is in sight, takes no focus and blocks no click.
 */
export function Tour({
  step,
  replay,
  running,
  boxWill,
  onGotIt,
  onStep,
  onEnd,
  onShown,
}: {
  step: number;
  /** Shown again on purpose: points at something even with no option about. */
  replay: boolean;
  /** Not shown again: this one tip, whose moment has come. Got it, or a click elsewhere, puts it away. */
  onGotIt: () => void;
  /** A thread here is still answering: options and text are moving, so a tip waits. */
  running: boolean;
  /** An answer is in with no options in it: a box will do for the first tip. */
  boxWill: boolean;
  onStep: (n: number) => void;
  onEnd: () => void;
  /** Whether a tip is on screen, so the corner's offers wait. */
  onShown: (shown: boolean) => void;
}) {
  const s = TOUR[step];
  const bubble = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Shown | null>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    if (!s) return;
    setTip(null);
    if (running && !replay) return;
    let last = "";
    const look = () => {
      let main: Rect | null = null;
      for (const selector of s.targets) main ??= visible(selector);
      for (const selector of s.targets) main ??= visible(selector, true);
      // Only where options are: with none, a box is the better place to start.
      if (s.near && document.querySelector(s.targets[0] ?? s.near)) main ??= visible(s.near);
      const other = !main && (replay || boxWill) ? s.otherwise : undefined;
      let target = main;
      for (const selector of other?.targets ?? []) target ??= visible(selector);
      const next: Shown | null = target
        ? {
            title: other?.title ?? s.title,
            text: other?.text ?? s.text,
            target,
            around: [...document.querySelectorAll(KEEP_CLEAR)].map(rectOf),
          }
        : null;
      const key = JSON.stringify(next);
      if (key === last) return;
      last = key;
      setTip(next);
    };
    look();
    const t = window.setInterval(look, LOOK_MS);
    window.addEventListener("resize", look);
    // A panel scrolled or a map panned takes the ring with it.
    window.addEventListener("scroll", look, true);
    window.addEventListener("wheel", look, { passive: true });
    return () => {
      window.clearInterval(t);
      window.removeEventListener("resize", look);
      window.removeEventListener("scroll", look, true);
      window.removeEventListener("wheel", look);
    };
  }, [s, replay, running, boxWill]);

  useLayoutEffect(() => {
    const b = bubble.current;
    if (!tip || !s || !b) {
      setAt(null);
      return;
    }
    setAt(
      bubbleAt(
        tip.target,
        s.sides,
        { width: b.offsetWidth, height: b.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
        tip.around,
      ),
    );
  }, [tip, s]);

  const showing = tip !== null;
  useEffect(() => {
    onShown(showing);
  }, [showing, onShown]);
  useEffect(
    () => () => {
      onShown(false);
    },
    [onShown],
  );

  // A tip come at its moment has been read or passed over once the person clicks elsewhere.
  useEffect(() => {
    if (replay || !showing) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".tour-bubble")) onGotIt();
    };
    // Not the click that brought it: a moment first.
    const t = window.setTimeout(() => {
      window.addEventListener("pointerdown", away, true);
    }, 800);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", away, true);
    };
  }, [replay, showing, onGotIt]);

  useEffect(() => {
    // Shown again, using an option is the step; at its moment, the app notes what was done.
    if (!replay || !s?.doneOnUse) return;
    const used = () => {
      onStep(step + 1);
    };
    window.addEventListener("anur:option-used", used);
    return () => {
      window.removeEventListener("anur:option-used", used);
    };
  }, [s, step, onStep]);

  if (!s || !tip) return null;
  const last = step === TOUR.length - 1;
  const { target } = tip;
  // Drawn 4 px out, less at the window's edge so the ring isn't cut off there.
  const pad = Math.max(0, Math.min(4, target.top - 4));
  return (
    <div className="tour">
      <div
        className="tour-ring"
        style={{
          left: target.left - pad,
          top: target.top - pad,
          width: target.width + 2 * pad,
          height: target.height + 2 * pad,
        }}
      />
      <div
        ref={bubble}
        className="tour-bubble"
        role="dialog"
        aria-label={tip.title}
        style={at ? { left: at.left, top: at.top } : { visibility: "hidden" }}
      >
        <h4>{tip.title}</h4>
        <p>{tip.text}</p>
        {replay ? (
          <div className="tour-foot">
            <span className="tour-count">{`${String(step + 1)} of ${String(TOUR.length)}`}</span>
            <span className="tour-dots" aria-hidden="true">
              {TOUR.map((_, i) => (
                <i key={i} className={i === step ? "on" : ""} />
              ))}
            </span>
            <span className="tour-grow" />
            {last ? null : (
              <button type="button" className="tour-skip" onClick={onEnd}>
                Skip
              </button>
            )}
            <button
              type="button"
              className="tour-next"
              onClick={() => {
                if (last) onEnd();
                else onStep(step + 1);
              }}
            >
              {last ? "Done" : "Next"}
            </button>
          </div>
        ) : (
          // At its moment a tip stands alone: no count, no next.
          <div className="tour-foot">
            <button type="button" className="tour-skip" onClick={onEnd}>
              No more tips
            </button>
            <span className="tour-grow" />
            <button type="button" className="tour-next" onClick={onGotIt}>
              Got it
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
