/**
 * A check run's chat message (`ANUR_SCREENSHOT_SAY`): the script the page runs
 * to send it as a person would, wait for the reply to finish, and hand it back.
 * It reads the page only by what a person sees: the chat's box, its Stop
 * button while the agent works, and the agent's messages.
 */
export type Said = { reply: string | null; why: string | null };

/** How long a reply may take before the check gives up, unless told otherwise. */
export const SAY_TIMEOUT_MS = 180_000;

export function sayScript(text: string, timeoutMs: number = SAY_TIMEOUT_MS): string {
  return `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const side = () => document.querySelector("aside.right-sidebar");
  const replies = () => [...document.querySelectorAll("aside.right-sidebar .think-message.agent")];
  const until = async (ok, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (ok()) return true;
      await wait(250);
    }
    return ok();
  };
  const box = () => [...document.querySelectorAll("aside.right-sidebar textarea")].pop();
  // The box is there once the folder's agent has been looked for.
  if (!(await until(() => box() && !box().disabled, 30000)))
    return { reply: null, why: "No chat box to type in: " + (side()?.innerText ?? "no chat panel").trim().slice(0, 300) };
  const before = replies().length;
  const working = () => document.querySelector("aside.right-sidebar .think-stop") !== null;
  const text = ${JSON.stringify(text)};
  // Typed and sent again until it takes: the box is remade while the folder settles.
  const sent = await until(() => {
    if (working() || replies().length > before) return true;
    const el = box();
    if (!el || el.disabled) return false;
    if (el.value !== text) {
      el.focus();
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, text);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else if (document.querySelector("aside.right-sidebar .think-send.ready"))
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
    return false;
  }, 30000);
  if (!sent)
    return { reply: null, why: "The message didn't send: " + (side()?.innerText ?? "").trim().slice(-300) };
  // Done: a new reply is on the page and the agent has stopped, for a second and a half.
  let quiet = 0;
  const done = () => {
    quiet = replies().length > before && !working() ? quiet + 1 : 0;
    return quiet >= 6;
  };
  if (!(await until(done, ${String(timeoutMs)})))
    return { reply: replies().length > before ? replies().pop().innerText.trim() : null, why: "The reply didn't finish in ${String(Math.round(timeoutMs / 1000))} s: " + (side()?.innerText ?? "").trim().slice(-300) };
  return { reply: replies().pop().innerText.trim(), why: null };
})()`;
}
