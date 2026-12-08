/**
 * Whether a chat still shows as working on the map: its spinner on a box or
 * a chat's label. The one rule for it, on the Mac app and the web map alike.
 *
 * A run is done, as the person sees it, once its result is on the map: the
 * options /plan, /deeper or a question offered (all of them, not the first
 * still being written), a Check's report, an
 * Execute's reported outcome. The agent then writes its closing reply, which
 * takes 2 to 9 seconds (measured 2026-12-06, usually 5 to 8), and that reply
 * keeps streaming into the chat; the box doesn't wait on it. A chat with no
 * such result, a plain question or a new map being written, works until its
 * turn ends.
 *
 * Don't go back to `thread.busy` for the map's spinner: that brings the wait
 * back on every run (decided 2026-12-06; test in working.test.ts).
 */
import type { ThreadView } from "../../../shared/ipc-contract.ts";

/** The turn running now: the one the person's last message started. */
function turnNow(t: ThreadView): string | null {
  for (let i = t.items.length - 1; i >= 0; i--) {
    const item = t.items[i];
    if (item?.kind === "message" && item.role === "person") return item.turn;
  }
  return null;
}

/** Whether this turn's result is already on the map, before the agent's closing reply. */
export function resultLanded(t: ThreadView): boolean {
  if (t.action?.outcome) return true;
  const turn = turnNow(t);
  if (!turn) return false;
  return t.items.some(
    (i) => ((i.kind === "options" && !i.drafting) || i.kind === "check") && i.turn === turn,
  );
}

/** Whether the map shows this chat as working: busy, and its result not landed yet. */
export function workingOnMap(t: ThreadView): boolean {
  return t.busy && !resultLanded(t);
}
