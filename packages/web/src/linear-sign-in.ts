/**
 * Linear's sign-in on the web map: its page opens in a window of its own and
 * comes back to /linear-callback.html on this site, where this page reads the code.
 */
import type { SignIn } from "../../../plugins/linear/src/tracker.ts";

export const CALLBACK_PATH = "/linear-callback.html";
const WAIT_MS = 5 * 60_000;
const LOOK_MS = 300;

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

export function popupSignIn(win: Window = window): SignIn {
  const origin = win.location.origin;
  return {
    redirect: `${origin}${CALLBACK_PATH}`,
    wait: (url, state) =>
      new Promise((resolve, reject) => {
        const popup = win.open(url, "anur-linear", "popup,width=560,height=760");
        if (!popup) {
          reject(new Error(BLOCKED));
          return;
        }
        const started = Date.now();
        const look = win.setInterval(() => {
          if (popup.closed || Date.now() - started > WAIT_MS) {
            finish(null);
            return;
          }
          let href: string;
          try {
            href = popup.location.href;
          } catch {
            // Linear's own page: another site, unreadable until it sends the window back.
            return;
          }
          const code = codeFrom(href, origin, state);
          if (code !== undefined) finish(code);
        }, LOOK_MS);
        const finish = (code: string | null) => {
          win.clearInterval(look);
          if (!popup.closed) popup.close();
          resolve(code);
        };
      }),
  };
}
