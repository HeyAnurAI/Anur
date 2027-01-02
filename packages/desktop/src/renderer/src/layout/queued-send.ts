import { anur } from "../bridge.ts";
import { saveOpenDocs } from "../editor/Page.tsx";
import { queuedNow, sendingQueued, sendsAway, setQueued, shownDocsNow } from "./queued.ts";

let listening = false;

/** Sends each chat's next queued message when it's done and no panel shows its doc. Once per window. */
export function sendQueuedAway(): void {
  if (listening) return;
  listening = true;
  anur.on("thread:event", (e) => {
    if (e.kind !== "thread") return;
    const next = sendsAway(e, queuedNow(), shownDocsNow(), sendingQueued);
    if (!next) return;
    const id = e.thread.id;
    sendingQueued.add(id);
    setQueued((q) => ({ ...q, [id]: (q[id] ?? []).slice(1) }));
    // Refused, as for a chat on the whole space with no panel to give its text: back in line.
    const putBack = () => {
      setQueued((q) => ({ ...q, [id]: [next, ...(q[id] ?? [])] }));
    };
    void saveOpenDocs()
      .then(() =>
        anur.call("thread:send", {
          thread: id,
          path: e.path,
          message: next.text,
          ...(next.command ? { command: next.command } : {}),
          ...(next.files.length ? { files: next.files.map((a) => a.path) } : {}),
        }),
      )
      .then((r) => {
        if (r.kind === "refused") putBack();
      }, putBack)
      .finally(() => {
        sendingQueued.delete(id);
      });
  });
}
