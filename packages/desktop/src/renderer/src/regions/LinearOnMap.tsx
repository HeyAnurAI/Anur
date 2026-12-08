/**
 * Linear on the map: a box linked to an issue shows Linear's mark and the
 * issue's number after its name; a click on it opens the issue's card. The
 * box's status follows the issue's. The link is a mark, kept in `.anur` with
 * the box's other marks (`linear` in core's marks).
 */
import { useCallback, useEffect, useState } from "react";
import { linearIssueId, type SectionStatus } from "@anur/core";
import type { Response } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { ServiceIcon, serviceByKey } from "../icons/services/index.tsx";
import { StatusIcon } from "../layout/marks.tsx";

export type LinearState = Response<"linear:state">;
export type LinearIssue = Response<"linear:issues">["issues"][number];

const LINEAR = serviceByKey("linear");
/** How often linked issues are read again while the map is open. */
const EVERY_MS = 5 * 60_000;

/**
 * The Mac's Linear connection, one for every map in the window: connected from
 * one box's menu, every map knows. A window that wasn't connected asks again
 * when it comes forward, in case another window connected.
 */
let shared: LinearState | null = null;
const listeners = new Set<(s: LinearState) => void>();
function publish(s: LinearState) {
  shared = s;
  for (const on of listeners) on(s);
}
function askState() {
  void anur.call("linear:state", {}).then(publish);
}

/** Linear's sign-in in the browser; every map and Settings hear how it went. */
export async function connectLinear(): Promise<LinearState> {
  const s = await anur.call("linear:connect", {});
  publish(s);
  return s;
}

/** Signs this Mac out of Linear; linked boxes keep their numbers. */
export async function disconnectLinear(): Promise<void> {
  await anur.call("linear:disconnect", {});
  askState();
}

/** The Mac's Linear connection, asked for when `on` (the Linear switch in Core plugins). */
export function useLinearState(on: boolean): LinearState | null {
  const [state, setState] = useState<LinearState | null>(shared);
  useEffect(() => {
    if (!on) return;
    listeners.add(setState);
    if (!shared) askState();
    else setState(shared);
    return () => {
      listeners.delete(setState);
    };
  }, [on]);
  return on ? state : null;
}

/**
 * The Mac's Linear connection, and the issues linked on this map by number,
 * read on open, every five minutes and when the window comes forward.
 */
export function useLinear(urls: readonly string[], on: boolean) {
  const state = useLinearState(on);
  const [issues, setIssues] = useState<ReadonlyMap<string, LinearIssue>>(new Map());
  const [read, setRead] = useState(false);
  const ids = [...new Set(urls.map(linearIssueId).filter((x): x is string => x !== null))].sort();
  const key = ids.join(",");

  useEffect(() => {
    if (!on) return;
    const back = () => {
      if (shared?.ready && !shared.connected) askState();
    };
    window.addEventListener("focus", back);
    return () => {
      window.removeEventListener("focus", back);
    };
  }, [on]);

  const reread = useCallback(() => {
    const want = key && on ? key.split(",") : [];
    if (!want.length) return;
    void anur.call("linear:issues", { ids: want }).then((r) => {
      setIssues(new Map(r.issues.map((i) => [i.id, i])));
      setRead(r.connected);
      if (!r.connected && shared?.connected) publish({ ...shared, connected: false });
    });
  }, [key, on]);

  useEffect(() => {
    reread();
    const t = setInterval(reread, EVERY_MS);
    window.addEventListener("focus", reread);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", reread);
    };
  }, [reread]);

  const connect = useCallback(async () => {
    const s = await connectLinear();
    if (s.connected) reread();
    return s;
  }, [reread]);

  /** A new issue named as the box is; its address, or null. */
  const create = useCallback(async (title: string, team: string) => {
    const { url } = await anur.call("linear:create", { title, team });
    if (url) {
      const id = linearIssueId(url);
      if (id)
        setIssues((m) =>
          new Map(m).set(id, {
            id,
            url,
            title,
            state: "Todo",
            status: "pending",
            assignee: null,
            updatedAt: new Date().toISOString(),
          }),
        );
    }
    return url;
  }, []);

  /** The linked issue's status, set on the map: shown at once, then sent to Linear. */
  const setStatus = useCallback((id: string, status: SectionStatus) => {
    setIssues((m) => {
      const was = m.get(id);
      return was ? new Map(m).set(id, { ...was, status }) : m;
    });
    void anur.call("linear:set-status", { id, status });
  }, []);

  /** Each linked issue's status by its address, for boxes whose issue was read. */
  const statusOf = (url: string | undefined): SectionStatus | null => {
    if (!on) return null;
    const id = linearIssueId(url);
    return id ? (issues.get(id)?.status ?? null) : null;
  };

  return { state, issues, read, connect, create, setStatus, statusOf };
}

/** Linear's mark and the issue's number, after the box's name. */
export function LinearTag({
  url,
  open,
  offline,
  gone,
  onOpen,
}: {
  url: string;
  open: boolean;
  offline: boolean;
  gone: boolean;
  onOpen: () => void;
}) {
  const id = linearIssueId(url) ?? "";
  return (
    <button
      type="button"
      className={`map-linear${open ? " open" : ""}${offline ? " offline" : ""}${gone ? " gone" : ""}`}
      aria-label={`Linear issue ${id}`}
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
      <ServiceIcon service={LINEAR} />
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
export function LinearCard({
  url,
  issue,
  connected,
  read,
  up,
  onConnect,
  onUnlink,
}: {
  url: string;
  issue: LinearIssue | undefined;
  connected: boolean;
  read: boolean;
  up: boolean;
  onConnect: () => void;
  onUnlink: () => void;
}) {
  const id = linearIssueId(url) ?? "";
  const open = () => {
    void anur.call("link:open-external", { url: issue?.url ?? url });
  };
  return (
    <div
      className={`map-linear-card${up ? " up" : ""}`}
      role="dialog"
      aria-label={`Linear issue ${id}`}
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
      <div className="map-linear-card-top">
        <ServiceIcon service={LINEAR} />
        <span>{id} · Linear</span>
      </div>
      {issue ? (
        <>
          <p className="map-linear-card-title">{issue.title}</p>
          <dl className="map-linear-card-meta">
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
      {!connected ? (
        <p className="map-linear-card-note">Linear isn’t connected on this Mac.</p>
      ) : read && !issue ? (
        <p className="map-linear-card-note gone">
          {id} was deleted in Linear, or you can’t see it.
        </p>
      ) : null}
      <div className="map-linear-card-acts">
        {!connected ? (
          <button type="button" className="map-linear-card-btn primary" onClick={onConnect}>
            Connect Linear
          </button>
        ) : (
          <button type="button" className="map-linear-card-btn primary" onClick={open}>
            Open in Linear
          </button>
        )}
        <button type="button" className="map-linear-card-btn" onClick={onUnlink}>
          Unlink
        </button>
      </div>
    </div>
  );
}
