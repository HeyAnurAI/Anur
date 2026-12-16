import { randomBytes } from "node:crypto";

/** One of the app's actions an agent asked for (`anur_run_action`), boxes by their headings. */
export type ActionCall = {
  action: string;
  value: string | null;
  text: string | null;
  boxes: string[];
};
export type ActionDone = { ok: boolean; says: string };

/**
 * Actions an agent asked a page to run, each waiting on the page's `actions:done`. The Mac
 * app asks its window; Anur Connect asks the web page with the folder open. No Electron.
 */
export function actionAsker(waitMs = 5000) {
  const asked = new Map<string, (r: ActionDone) => void>();
  return {
    /** Hands the action to `send`, which says whether a page took it, and waits for the answer. */
    ask(
      send: (ask: ActionCall & { id: string }) => boolean,
      call: ActionCall,
    ): Promise<ActionDone> {
      return new Promise((resolve) => {
        const id = randomBytes(8).toString("hex");
        const timer = setTimeout(() => {
          asked.delete(id);
          resolve({ ok: false, says: "The app didn't answer." });
        }, waitMs);
        asked.set(id, (r) => {
          clearTimeout(timer);
          resolve(r);
        });
        if (!send({ id, ...call }))
          asked.get(id)?.({ ok: false, says: "The app has no window open on this folder." });
      });
    },
    /** The page's answer (`actions:done`). */
    done(id: string, r: ActionDone): void {
      asked.get(id)?.(r);
      asked.delete(id);
    },
  };
}
