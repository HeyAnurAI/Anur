import { anur } from "../bridge.ts";

/** What Use all asks the page in front; the page marks it taken, so main isn't asked too. */
export type UseAllAsk = { thread: string; taken: boolean };

/**
 * Use all (9.4): the page in front uses its doc's edits, then main the other
 * docs'. With no page in front (a web page, the space, the system map), main
 * uses every doc's, in its file, so the button never waits on a page that isn't there.
 */
export async function useAll(thread: string, target: EventTarget = window): Promise<void> {
  const ask: UseAllAsk = { thread, taken: false };
  target.dispatchEvent(new CustomEvent("anur:use-all", { detail: ask }));
  if (ask.taken) return;
  try {
    await anur.call("thread:use-all", { thread, open: null });
  } finally {
    target.dispatchEvent(new CustomEvent("anur:use-all-done", { detail: { thread } }));
  }
}
