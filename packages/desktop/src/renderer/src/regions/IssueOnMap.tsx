/**
 * A task tracker's issue on the map: a box linked to one shows the tracker's
 * mark and the issue's number after its name; a click on it opens the issue's
 * card. The link is a mark at the end of the box's heading (`issue` in core's
 * marks), and the heading's status is kept the same as the issue's by main
 * (`main/trackers`). Which tracker (Linear, later Jira or Asana) is a plugin's
 * business: nothing here knows one from another.
 */
import { openWebLink } from "./open-link.ts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { issueKey, type SectionStatus } from "@anur/core";
import type { Response } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { ServiceIcon, serviceByKey } from "../icons/services/index.tsx";
import { StatusIcon } from "../layout/marks.tsx";

type View = Response<"tracker:view">;
export type TrackerView = View["trackers"][number];
export type IssueLink = View["links"][number];
export type TrackerStatus = NonNullable<IssueLink["issue"]>["status"];

const NONE: View = { trackers: [], links: [] };

/** A heading's status as a tracker takes it: the five, the old steps read as In progress. */
export const trackerStatus = (s: SectionStatus): TrackerStatus =>
  s === "quarter" || s === "three_quarters" ? "in_progress" : s;

/** Where a tracker's new issues go when there are several places, as the map remembers it. */
const placeKey = (plugin: string) => `anur.tracker-place.${plugin}`;
export function rememberedPlace(plugin: string): string | null {
  try {
    return localStorage.getItem(placeKey(plugin));
  } catch {
    return null;
  }
}
export function rememberPlace(plugin: string, place: string) {
  try {
    if (place) localStorage.setItem(placeKey(plugin), place);
    else localStorage.removeItem(placeKey(plugin));
  } catch {
    // Remembering the place is a convenience.
  }
}

/** A tracker's sign-in in the browser; every map and Settings hear how it went. */
export async function connectTracker(plugin: string): Promise<string | null> {
  const r = await anur.call("tracker:connect", { plugin });
  return r.connected ? null : (r.error ?? "It wasn’t connected. Try again.");
}

/** Signs this Mac out of a tracker; linked boxes keep their numbers. */
export async function disconnectTracker(plugin: string): Promise<void> {
  await anur.call("tracker:disconnect", { plugin });
}

/**
 * The folder's task trackers, and the issues behind these addresses: asked
 * for on open, and again whenever main says something changed (a sign-in, a
 * plugin switched on or off, an issue read again).
 */
export function useTrackers(urls: readonly string[]) {
  const [view, setView] = useState<View>(NONE);
  const key = [...new Set(urls)].sort().join("\n");
  const ask = useCallback(() => {
    void anur
      .call("tracker:view", { urls: key ? key.split("\n") : [] })
      .then(setView)
      .catch(() => undefined);
  }, [key]);
  useEffect(() => {
    ask();
    return anur.on("tracker:changed", ask);
  }, [ask]);

  const links = useMemo(() => new Map(view.links.map((l) => [l.url, l])), [view.links]);
  const byPlugin = useMemo(() => new Map(view.trackers.map((t) => [t.plugin, t])), [view.trackers]);

  /** The tracker an issue's address belongs to, when one that's on owns it. */
  const trackerOf = (url: string | undefined): TrackerView | null => {
    const plugin = url ? links.get(url)?.plugin : undefined;
    return plugin ? (byPlugin.get(plugin) ?? null) : null;
  };

  /** A new issue named as the box is; its address, or why it wasn't made. */
  /** `from`: the box's doc, its text as the page has it now, and the box's path, for the issue's description. */
  const create = useCallback(
    async (
      plugin: string,
      title: string,
      place: string,
      from?: { doc: string; text: string; path: string[] },
    ) => {
      const r = await anur.call("tracker:create", {
        plugin,
        title,
        place,
        ...(from ? { from } : {}),
      });
      const made = r.issue;
      if (made)
        setView((v) => ({
          ...v,
          links: [
            ...v.links.filter((l) => l.url !== made.url),
            { url: made.url, plugin, read: true, issue: made },
          ],
        }));
      return { url: made?.url ?? null, error: r.error };
    },
    [],
  );

  /** A linked box's status, set on the map, sent to its issue; why, when it isn't taken. */
  const setStatus = useCallback(async (url: string, status: SectionStatus) => {
    const r = await anur.call("tracker:set-status", { url, status: trackerStatus(status) });
    return r.ok ? null : (r.error ?? "The status wasn’t changed.");
  }, []);

  return { trackers: view.trackers, links, trackerOf, create, setStatus, ask };
}

/** The tracker's mark and the issue's number, after the box's name. */
export function IssueTag({
  url,
  tracker,
  open,
  offline,
  gone,
  onOpen,
}: {
  url: string;
  tracker: TrackerView;
  open: boolean;
  offline: boolean;
  gone: boolean;
  onOpen: () => void;
}) {
  const id = issueKey(url) ?? "";
  return (
    <button
      type="button"
      className={`map-issue${open ? " open" : ""}${offline ? " offline" : ""}${gone ? " gone" : ""}`}
      aria-label={`${tracker.name} issue ${id}`}
      aria-expanded={open}
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      <ServiceIcon service={serviceByKey(tracker.icon)} />
      <span>{id}</span>
    </button>
  );
}

/** "2 hours ago", from an ISO time. */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  const n = (v: number, unit: string) => `${String(v)} ${unit}${v === 1 ? "" : "s"} ago`;
  if (s < 60) return "just now";
  if (s < 3600) return n(Math.floor(s / 60), "minute");
  if (s < 86_400) return n(Math.floor(s / 3600), "hour");
  if (s < 86_400 * 7) return n(Math.floor(s / 86_400), "day");
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** The issue's card, under its number: what it is, where it stands, and the way to it. */
export function IssueCard({
  url,
  tracker,
  link,
  up,
  onConnect,
  onUnlink,
}: {
  url: string;
  tracker: TrackerView;
  link: IssueLink | undefined;
  up: boolean;
  onConnect: () => void;
  onUnlink: () => void;
}) {
  const id = issueKey(url) ?? "";
  const issue = link?.issue ?? undefined;
  const connected = tracker.connected;
  const home = tracker.home;
  const read = link?.read ?? false;
  const open = () => {
    void openWebLink(issue?.url ?? url);
  };
  return (
    <div
      className={`map-issue-card${up ? " up" : ""}`}
      role="dialog"
      aria-label={`${tracker.name} issue ${id}`}
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
      }}
    >
      <div className="map-issue-card-top">
        <ServiceIcon service={serviceByKey(tracker.icon)} />
        <span>
          {id} · {tracker.name}
        </span>
      </div>
      {issue ? (
        <>
          <p className="map-issue-card-title">{issue.title}</p>
          <dl className="map-issue-card-meta">
            <dt>Status</dt>
            <dd>
              <StatusIcon status={issue.status} />
              {issue.state}
            </dd>
            <dt>Assigned</dt>
            <dd>{issue.assignee ?? "No one"}</dd>
            <dt>Changed</dt>
            <dd>{ago(issue.updatedAt)}</dd>
          </dl>
        </>
      ) : null}
      {!tracker.ready ? null : !connected ? (
        <>
          <p className="map-issue-card-title">Connect {tracker.name} to see this issue</p>
          <p className="map-issue-card-note">
            {home
              ? `This space’s tasks are in ${home.name}. Its status follows ${tracker.name} once you’re connected.`
              : `Its status follows ${tracker.name} once you’re connected.`}
          </p>
        </>
      ) : read && !issue ? (
        <p className="map-issue-card-note gone">
          {id} was deleted in {tracker.name}, or you can’t see it.
          {home?.by ? ` Ask ${home.by} to add you to ${home.name} in ${tracker.name}.` : ""}
        </p>
      ) : null}
      <div className="map-issue-card-acts">
        {tracker.ready && !connected ? (
          <>
            <button type="button" className="map-issue-card-btn primary" onClick={onConnect}>
              Connect {tracker.name}
            </button>
            <button type="button" className="map-issue-card-btn" onClick={open}>
              Open in {tracker.name}
            </button>
          </>
        ) : (
          <button type="button" className="map-issue-card-btn primary" onClick={open}>
            Open in {tracker.name}
          </button>
        )}
        <button type="button" className="map-issue-card-btn" onClick={onUnlink}>
          Unlink
        </button>
      </div>
    </div>
  );
}

/**
 * Linking a task to an issue that exists: type its number or words of its
 * title, ↑↓ and ↵ to pick, as the owner list works. The space's place is
 * searched; a pick puts the issue's link at the end of the heading.
 */
export function IssuePicker({
  plugin,
  tracker,
  onPick,
  onClose,
}: {
  plugin: string;
  tracker: string;
  onPick: (url: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<NonNullable<IssueLink["issue"]>[]>([]);
  const [why, setWhy] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setFound([]);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      void anur.call("tracker:search", { plugin, query: q }).then((r) => {
        if (!live) return;
        setFound(r.issues);
        setWhy(r.error);
        setAt(0);
      });
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [plugin, query]);
  const lit = Math.min(at, found.length - 1);
  return (
    <>
      <input
        autoComplete="off"
        className="map-owner-search"
        autoFocus
        value={query}
        placeholder={`${tracker} issue…`}
        aria-label={`Find a ${tracker} issue`}
        onChange={(e) => {
          setQuery(e.target.value);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if ((e.key === "ArrowDown" || e.key === "ArrowUp") && found.length) {
            e.preventDefault();
            const n = found.length;
            setAt((lit + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
          } else if (e.key === "Enter") {
            e.preventDefault();
            const hit = found[lit];
            if (hit) onPick(hit.url);
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
      />
      {why ? <p className="map-issue-pick-note">{why}</p> : null}
      {found.map((issue, i) => (
        <button
          key={issue.url}
          type="button"
          role="menuitem"
          className={`map-issue-pick${i === lit ? " lit" : ""}`}
          onPointerEnter={() => {
            setAt(i);
          }}
          onClick={(e) => {
            e.stopPropagation();
            onPick(issue.url);
          }}
        >
          <StatusIcon status={issue.status} />
          <span className="map-issue-pick-id">{issue.id}</span>
          <span className="map-issue-pick-title">{issue.title}</span>
        </button>
      ))}
    </>
  );
}
