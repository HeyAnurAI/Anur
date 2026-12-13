import { useCallback, useEffect, useState } from "react";
import { loadTips, saveTips, tipDue, TOUR, type TipId, type TipsKept } from "./tour.ts";

/** How long a window is left alone before a tip may show. */
const QUIET_MS = 4000;

/**
 * The tip whose moment has come (layout/tour.ts), for the Mac app and the web map
 * alike: it keeps what was seen and done on this Mac or browser, and notes what the
 * person does on the map that a tip waits for or that makes one needless.
 */
export function useTips(o: {
  /** Tips are still to come for this person. */
  on: boolean;
  /** A map is open. */
  ready: boolean;
  /** An answer has put ideas on the map. */
  ideas: boolean;
  /** An agent's answer has ended here. */
  answered: boolean;
  /** The person picked a box on the map, other than its title. */
  pickedBox: boolean;
  /** The page is showing. */
  onPage: boolean;
  /** Tips with nothing to point at here: the web map has no page. */
  skip?: readonly TipId[];
  /** Every tip that applies has been seen. */
  onAllSeen: () => void;
}): { tip: TipId | null; gotIt: () => void } {
  const [tips, setTips] = useState<TipsKept>(() => loadTips(window.localStorage));
  const note = useCallback((change: (k: TipsKept) => TipsKept) => {
    setTips((k) => {
      const next = change(k);
      if (next !== k) saveTips(window.localStorage, next);
      return next;
    });
  }, []);
  // No tip in a window's first seconds.
  const [quiet, setQuiet] = useState(true);
  useEffect(() => {
    if (!o.ready) return;
    const t = window.setTimeout(() => {
      setQuiet(false);
    }, QUIET_MS);
    return () => {
      window.clearTimeout(t);
    };
  }, [o.ready]);
  useEffect(() => {
    if (!o.on) return;
    const kept = () => {
      note((k) =>
        k.kept ? k : { ...k, kept: true, seen: [...new Set([...k.seen, "pick" as const])] },
      );
    };
    const found = () => {
      note((k) => (k.foundActions ? k : { ...k, foundActions: true }));
    };
    const slash = (e: KeyboardEvent) => {
      if (e.key === "/" && (e.target as HTMLElement).closest(".map")) found();
    };
    window.addEventListener("anur:option-used", kept);
    window.addEventListener("anur:map-section-action", found);
    window.addEventListener("keydown", slash, true);
    return () => {
      window.removeEventListener("anur:option-used", kept);
      window.removeEventListener("anur:map-section-action", found);
      window.removeEventListener("keydown", slash, true);
    };
  }, [o.on, note]);
  // The chat panel says when a chat is open in it (regions/Think.tsx), on the Mac and the web map.
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(() => {
    const heard = (e: Event) => {
      setChatOpen((e as CustomEvent<boolean>).detail);
    };
    window.addEventListener("anur:chat-open", heard);
    return () => {
      window.removeEventListener("anur:chat-open", heard);
    };
  }, []);
  const { on, ready, onPage } = o;
  useEffect(() => {
    if (on && ready && onPage) note((k) => (k.openedPage ? k : { ...k, openedPage: true }));
  }, [on, ready, onPage, note]);
  // By its words, so a list written afresh each render is still the same list.
  const skipped = (o.skip ?? []).join(" ");
  const tip =
    o.on && !quiet
      ? tipDue(
          {
            ideas: o.ideas,
            kept: tips.kept,
            pickedBox: o.pickedBox && !o.onPage,
            foundActions: tips.foundActions,
            answered: o.answered,
            chatOpen,
            openedPage: tips.openedPage,
          },
          new Set(tips.seen),
          skipped ? (skipped.split(" ") as TipId[]) : [],
        )
      : null;
  const { onAllSeen } = o;
  const gotIt = useCallback(() => {
    if (!tip) return;
    const seen = [...new Set([...tips.seen, tip])];
    note((k) => ({ ...k, seen }));
    // The last one that applies here seen: the tour is over, as Done ends it.
    const skip = skipped.split(" ");
    if (TOUR.every((t) => seen.includes(t.id) || skip.includes(t.id))) onAllSeen();
  }, [tip, tips.seen, note, onAllSeen, skipped]);
  return { tip, gotIt };
}
