import { useEffect, useState } from "react";
import { atLeast } from "../../desktop/src/shared/version.ts";
import type { Link } from "./connection.ts";

/** The Anur Connect release feed its updater reads (mac/Updater.swift). */
export const CONNECT_FEED = "https://apps.heyanur.ai/apps/Anur-Connect.json";
/** How often an open page reads it again; Connect itself reads it every six hours. */
const EVERY_MS = 60 * 60 * 1000;

/** The version the feed names, or null when it can't be read. */
export async function latestConnect(get: typeof fetch = fetch): Promise<string | null> {
  try {
    const r = await get(CONNECT_FEED, { cache: "no-store" });
    if (!r.ok) return null;
    const { version } = (await r.json()) as { version?: unknown };
    return typeof version === "string" && /^\d+(\.\d+){0,2}$/.test(version) ? version : null;
  } catch {
    return null;
  }
}

/** The link, with a release newer than the connected Connect as `newer` before its own check sees it. */
export function withRelease(link: Link, latest: string | null): Link {
  if (link.kind !== "on" || link.newer || !latest || !link.app) return link;
  return atLeast(link.app, latest) ? link : { ...link, newer: latest };
}

/** Reads the feed while a Connect that can update itself is connected: at once, then hourly. */
export function useConnectRelease(link: Link): Link {
  const [latest, setLatest] = useState<string | null>(null);
  const watch = link.kind === "on" && link.updates && link.app !== null;
  useEffect(() => {
    if (!watch) return;
    let live = true;
    const read = () => {
      void latestConnect().then((v) => {
        if (live) setLatest(v);
      });
    };
    read();
    const timer = setInterval(read, EVERY_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [watch]);
  return withRelease(link, latest);
}
