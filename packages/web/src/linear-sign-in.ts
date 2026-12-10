/**
 * Linear's sign-in on the web map: its page opens in a window of its own and
 * comes back to /linear-callback.html on this site, where this page reads the code.
 */
import type { SignIn } from "../../../plugins/linear/src/tracker.ts";

export const CALLBACK_PATH = "/linear-callback.html";
const WAIT_MS = 5 * 60_000;
/** The channel the callback page says its address on. */
const CHANNEL = "anur-linear";

/** Thrown when the browser kept the sign-in window from opening. */
export const BLOCKED =
  "Your browser blocked Linear's sign-in window. Allow pop-ups for this page and try again.";

/** The code in a callback address, when its state is the one sent. */
export function codeFrom(href: string, origin: string, state: string): string | null | undefined {
  const at = new URL(href);
  // Still on Linear's page, or on its way back: keep waiting.
  if (at.origin !== origin || at.pathname !== CALLBACK_PATH) return undefined;
  return at.searchParams.get("state") === state ? at.searchParams.get("code") : null;
}

/**
 * Opens Linear's sign-in in a window of its own; the callback page on this
 * site says the address it came back to on a channel this page hears. The
 * window itself isn't watched: a sign-in through Google cuts it off from here.
 */
export function popupSignIn(win: Window = window): SignIn {
  const origin = win.location.origin;
  return {
    redirect: `${origin}${CALLBACK_PATH}`,
    wait: (url, state) =>
      new Promise((resolve, reject) => {
        const heard = new BroadcastChannel(CHANNEL);
        const popup = win.open(url, "anur-linear", "popup,width=560,height=760");
        if (!popup) {
          heard.close();
          reject(new Error(BLOCKED));
          return;
        }
        const finish = (code: string | null) => {
          win.clearTimeout(timer);
          heard.close();
          resolve(code);
        };
        const timer = win.setTimeout(() => {
          finish(null);
        }, WAIT_MS);
        heard.onmessage = (e: MessageEvent) => {
          if (typeof e.data !== "string") return;
          // An earlier sign-in's window, still open: not this one's answer.
          if (new URL(e.data).searchParams.get("state") !== state) return;
          const code = codeFrom(e.data, origin, state);
          if (code !== undefined) finish(code);
        };
      }),
  };
}
