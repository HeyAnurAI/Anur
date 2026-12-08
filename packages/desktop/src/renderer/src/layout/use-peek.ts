import { useCallback, useEffect, useRef, useState } from "react";

export type PeekState = "off" | "on" | "leaving";

/**
 * An undocked panel floating over the page while hovered: it slides in on
 * hover, stays while held (a drag or a resize) or typed in, and slides away
 * a moment after the pointer leaves. `panel` is the floating panel's selector.
 */
export function usePeek(panel: string) {
  const [state, setState] = useState<PeekState>("off");
  const hover = useRef(false);
  const hold = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const leave = useCallback(() => {
    // It slides away, then goes; a hover meanwhile brings it back.
    setState("leaving");
    timer.current = setTimeout(() => {
      setState("off");
    }, 180);
  }, []);
  const check = useCallback(() => {
    clearTimeout(timer.current);
    if (hover.current) {
      setState("on");
      return;
    }
    if (hold.current) return;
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
  }, [panel, leave]);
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
  }, []);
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
