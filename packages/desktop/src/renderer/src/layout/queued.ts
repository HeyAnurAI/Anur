import { useSyncExternalStore } from "react";
import type { Queued } from "../regions/think-parts.tsx";

/**
 * Each chat's messages written while its agent worked, sent in order once it's
 * done. Held here, not in the chat panel, so a tab switch doesn't drop them; a
 * chat whose doc isn't shown sends from queued-send.ts, to that chat, whichever
 * doc is in front.
 */
export type QueuedByThread = Readonly<Record<string, readonly Queued[]>>;

let queued: QueuedByThread = {};
let n = 0;
const heard = new Set<() => void>();

export function queuedNow(): QueuedByThread {
  return queued;
}

export function setQueued(next: (q: QueuedByThread) => QueuedByThread): void {
  const was = queued;
  queued = next(queued);
  if (queued !== was) for (const tell of heard) tell();
}

/** A new message in a chat's queue, at its end. */
export function queue(
  thread: string,
  text: string,
  files: Queued["files"],
  command?: string,
): void {
  setQueued((q) => ({
    ...q,
    [thread]: [...(q[thread] ?? []), { id: ++n, text, files, ...(command ? { command } : {}) }],
  }));
}

/** Chats whose next queued message is on its way, so it goes once, however often the panel renders. */
export const sendingQueued = new Set<string>();

export function useQueued(): QueuedByThread {
  return useSyncExternalStore((tell) => {
    heard.add(tell);
    return () => {
      heard.delete(tell);
    };
  }, queuedNow);
}

/** Docs a chat panel shows, each with how many panels: their chats send from the panel, with the page's text. */
const shownDocs = new Map<string, number>();

export function shownDocsNow(): ReadonlyMap<string, number> {
  return shownDocs;
}

/** A panel shows this doc's chats until the returned function is called. */
export function showDoc(path: string): () => void {
  shownDocs.set(path, (shownDocs.get(path) ?? 0) + 1);
  return () => {
    const left = (shownDocs.get(path) ?? 1) - 1;
    if (left > 0) shownDocs.set(path, left);
    else shownDocs.delete(path);
  };
}

/**
 * The message to send now for a chat main says has changed: its next queued one
 * when it's done and no panel shows its doc (a shown one sends from the panel).
 */
export function sendsAway(
  e: { path: string; thread: { id: string; busy: boolean } },
  q: QueuedByThread,
  shown: ReadonlyMap<string, number>,
  sending: ReadonlySet<string>,
): Queued | null {
  if (e.thread.busy || shown.has(e.path) || sending.has(e.thread.id)) return null;
  return q[e.thread.id]?.[0] ?? null;
}
