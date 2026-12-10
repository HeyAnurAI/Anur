import { useEffect, useRef, useState } from "react";
import { anur } from "../bridge.ts";
import { keepPlace, placeOf } from "../layout/view-places.ts";

type PagePlace = { x: number; y: number };

/**
 * An HTML file from the files panel, shown as the page it is. Its frame has
 * none of Anur and reaches nothing outside the folder (main's web-page.ts);
 * scripts run, so a mock's own switches work.
 */
export function WebPageView({ path, placeKey }: { path: string; placeKey: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  // The page tells its scroll as it moves (main's page:place sets that up); kept for the tab.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const at = (e.data as { anurPlace?: unknown } | null)?.anurPlace;
      if (Array.isArray(at) && at.length === 2 && at.every((n) => typeof n === "number"))
        keepPlace("page", placeKey, path, { x: at[0] as number, y: at[1] as number });
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, [placeKey, path]);
  const [shown, setShown] = useState<{ path: string; src: string | null; reason: string | null }>({
    path,
    src: null,
    reason: null,
  });
  useEffect(() => {
    let current = true;
    const load = () => {
      void anur.call("page:open", { path }).then((r) => {
        if (!current) return;
        // The same address until the file changes: the frame loads again only then.
        const next =
          r.kind === "page"
            ? { path, src: `${r.url}?at=${String(Math.round(r.changed))}`, reason: null }
            : { path, src: null, reason: r.reason };
        setShown((was) =>
          was.path === next.path && was.src === next.src && was.reason === next.reason ? was : next,
        );
      });
    };
    load();
    // Read again when the window comes back, so an edit made elsewhere shows.
    window.addEventListener("focus", load);
    return () => {
      current = false;
      window.removeEventListener("focus", load);
    };
  }, [path]);
  // Sent away by one of its own links, which Anur stops: shown again from its start.
  // A page that leaves by itself as it opens would do so each time: after two in a row it rests.
  const [again, setAgain] = useState(0);
  const [leaves, setLeaves] = useState(false);
  const left = useRef<number[]>([]);
  useEffect(() => {
    left.current = [];
    setLeaves(false);
    return anur.on("page:left", () => {
      const now = Date.now();
      left.current = [...left.current.filter((t) => now - t < 4000), now];
      if (left.current.length > 2) setLeaves(true);
      else setAgain((n) => n + 1);
    });
  }, [path]);
  const name = path.split("/").pop() ?? path;
  return (
    <div className="web-page-view">
      {leaves ? (
        <p className="quiet">This page goes to a website by itself, which Anur doesn't follow.</p>
      ) : shown.path === path && shown.src ? (
        <iframe
          ref={frame}
          key={`${shown.src} ${String(again)}`}
          src={shown.src}
          onLoad={(e) => {
            void anur.call("page:place", {
              url: e.currentTarget.src,
              at: (placeOf("page", placeKey, path) as PagePlace | undefined) ?? null,
            });
          }}
          title={name}
          sandbox="allow-scripts"
        />
      ) : shown.path === path && shown.reason ? (
        <p className="quiet">{shown.reason}</p>
      ) : null}
    </div>
  );
}
