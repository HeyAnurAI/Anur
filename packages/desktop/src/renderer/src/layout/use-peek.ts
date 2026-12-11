import { useCallback, useEffect, useRef, useState } from "react";

export type PeekState = "off" | "on" | "leaving";

/**
 * How long the pointer rests on what opens a panel before the panel slides out.
 * A pointer only passing by (on its way to Back, a tab, the page's edge) opens
 * nothing. NN/g puts hover intent at 0.3 to 0.5 s, and longer for a panel that
 * covers the page, which this one does (nngroup.com/articles/timing-exposing-content).
 * Duy kept opening the files on his way to Back, 2026-12-11.
 */
export const PEEK_OPEN_WAIT_MS = 500;

/**
 * An undocked panel floating over the page while hovered: it slides in after
 * the pointer rests a moment (PEEK_OPEN_WAIT_MS), stays while held (a drag or a resize) or typed in, and slides away
 * a moment after the pointer leaves. `panel` is the floating panel's selector.
 */
export function usePeek(panel: string) {
  const [state, setStateNow] = useState<PeekState>("off");
  // What's showing, read in timers, where `state` would be the stale one.
  const shown = useRef<PeekState>("off");
  const setState = useCallback((next: PeekState) => {
    shown.current = next;
    setStateNow(next);
  }, []);
  const hover = useRef(false);
  const hold = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const leave = useCallback(() => {
    // It slides away, then goes; a hover meanwhile brings it back.
    setState("leaving");
    timer.current = setTimeout(() => {
      setState("off");
    }, 180);
  }, [setState]);
  const check = useCallback(() => {
    clearTimeout(timer.current);
    if (hover.current) {
      // Showing, or sliding away: it stays or comes back at once.
      if (shown.current !== "off") {
        setState("on");
        return;
      }
      timer.current = setTimeout(() => {
        setState("on");
      }, PEEK_OPEN_WAIT_MS);
      return;
    }
    if (hold.current) return;
    // Passed by before it opened: nothing to close.
    if (shown.current === "off") return;
    // A moment's grace, so passing over the edge doesn't flicker it.
    const close = () => {
      // Still under the pointer, whatever React's leave said: the Style tab is the map's,
      // drawn into the panel through a portal, so moving onto it reads as leaving the
      // panel in React though the pointer never left it (found 2026-12-06).
      if (document.querySelector(panel)?.matches(":hover")) {
        timer.current = setTimeout(close, 300);
        return;
      }
      // Typing in the panel: it stays until the typing ends.
      const at = document.activeElement;
      if (at?.closest(panel) && at.matches("input, textarea, [contenteditable=true]")) {
        timer.current = setTimeout(close, 300);
        return;
      }
      leave();
    };
    timer.current = setTimeout(close, 300);
  }, [panel, leave, setState]);
  const onHover = useCallback(
    (over: boolean) => {
      hover.current = over;
      check();
    },
    [check],
  );
  const onHold = useCallback(
    (held: boolean) => {
      hold.current = held;
      check();
    },
    [check],
  );
  /** Docking or undocking: the float goes at once. */
  const reset = useCallback(() => {
    clearTimeout(timer.current);
    hover.current = false;
    hold.current = false;
    setState("off");
  }, [setState]);
  useEffect(() => {
    if (state !== "on") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || hold.current) return;
      hover.current = false;
      clearTimeout(timer.current);
      leave();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [state, leave]);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  return { state, onHover, onHold, reset };
}
