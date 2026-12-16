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

/**
 * Reads the feed while a Connect that can update itself is connected: at once, then hourly,
 * so Update shows as soon as a release is out, not when Connect's own six-hourly check sees it.
 * Returns the link with that release on it; `changed` runs when a read changes it.
 */
export function watchRelease(
  link: { get: () => Link; subscribe: (fn: () => void) => unknown },
  changed: () => void,
  read: () => Promise<string | null> = latestConnect,
  every = EVERY_MS,
): () => Link {
  let latest: string | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const watch = (l: Link) => l.kind === "on" && l.updates && l.app !== null;
  const check = () => {
    void read().then((v) => {
      if (v === latest || timer === null) return;
      latest = v;
      changed();
    });
  };
  const follow = () => {
    const on = watch(link.get());
    if (on && timer === null) {
      timer = setInterval(check, every);
      check();
    } else if (!on && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
  link.subscribe(follow);
  follow();
  return () => withRelease(link.get(), latest);
}
