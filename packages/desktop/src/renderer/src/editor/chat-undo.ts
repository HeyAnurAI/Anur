/**
 * On the Mac, ⌘Z or ⇧⌘Z reaching a chat's act (map-history.ts) tells the thread, so it
 * shows what the page now holds: an option picked or not, an agent's edit landed or
 * taken back. A proposed edit open again or used is the page's own (Page.tsx).
 */
import { anur } from "../bridge.ts";
import type { ChatStepEvent } from "./map-history.ts";

export function chatFollows(e: ChatStepEvent): void {
  const { act, done, text } = e;
  if (act.type === "option") {
    const at = { thread: act.thread, path: act.path, text, option: act.option };
    void (done
      ? anur.call("thread:use-option", { ...at, how: act.how })
      : anur.call("thread:unuse-option", at));
  } else if (act.type === "step-off") {
    void anur.call("thread:skip-option", {
      thread: act.thread,
      path: act.path,
      text,
      option: act.action,
      skip: done === act.off,
    });
  } else if (act.type === "closed") {
    void anur.call("thread:close", { thread: act.thread, path: act.path, text, closed: done });
  } else if (act.type === "landed") {
    void (done
      ? anur.call("thread:auto-used", {
          thread: act.thread,
          path: act.path,
          text,
          section: act.section,
        })
      : anur.call("thread:auto-taken-back", {
          thread: act.thread,
          doc: act.path,
          sections: [act.section],
        }));
  }
}

let listening = false;
/** Once per window: the page's history tells the thread of each chat act it undoes or redoes. */
export function listenForChatSteps(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("anur:chat-step", (e) => {
    chatFollows((e as CustomEvent<ChatStepEvent>).detail);
  });
}
