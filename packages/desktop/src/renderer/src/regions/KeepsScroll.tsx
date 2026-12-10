import { useLayoutEffect, useRef, type ReactNode } from "react";
import { keepPlace, placeOf } from "../layout/view-places.ts";

type ScrollPlace = { top: number; left: number };

const scrolls = (e: Element): e is HTMLElement =>
  e instanceof HTMLElement &&
  (e.scrollHeight > e.clientHeight || e.scrollWidth > e.clientWidth) &&
  /auto|scroll/.test(getComputedStyle(e).overflow);

/**
 * A file view in a tab keeps its scroll, whatever the view: what scrolls inside is
 * remembered by tab and file (view-places.ts), and set back when the tab shows it again.
 * A view that moves some other way (a drawing's pan, a page in a frame) keeps its own.
 */
export function KeepsScroll({
  placeKey,
  path,
  children,
}: {
  placeKey: string;
  path: string;
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const at = placeOf("scroll", placeKey, path) as ScrollPlace | undefined;
    if (!at) return;
    // Content can arrive after the tab shows (an image read from disk): try for a while.
    const until = Date.now() + 3000;
    let frame = 0;
    const tryNow = () => {
      const el = host.current ? [...host.current.querySelectorAll("*")].find(scrolls) : undefined;
      if (el) {
        el.scrollTop = at.top;
        el.scrollLeft = at.left;
        if (Math.abs(el.scrollTop - at.top) < 2 && Math.abs(el.scrollLeft - at.left) < 2) return;
      }
      if (Date.now() < until) frame = requestAnimationFrame(tryNow);
    };
    tryNow();
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [placeKey, path]);
  return (
    <div
      className="keeps-scroll"
      ref={host}
      onScrollCapture={(e) => {
        const el = e.target as HTMLElement;
        keepPlace("scroll", placeKey, path, { top: el.scrollTop, left: el.scrollLeft });
      }}
    >
      {children}
    </div>
  );
}
