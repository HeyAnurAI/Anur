import { useSyncExternalStore } from "react";
import type { Queued } from "../regions/think-parts.tsx";

/**
 * Each chat's messages written while its agent worked, sent in order once it's
 * done. Held here, not in the chat panel, so a tab switch that remounts the
 * panel doesn't drop them: they wait until the chat is shown and done.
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
export function queue(thread: string, text: string, files: Queued["files"]): void {
  setQueued((q) => ({ ...q, [thread]: [...(q[thread] ?? []), { id: ++n, text, files }] }));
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
