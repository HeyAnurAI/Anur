import { errorEvent, errorLimit } from "@anur/services/usage-events";
import { track } from "./usage.ts";

/** Errors nothing caught in this window or page go to PostHog's error tracking, scrubbed. */
export function reportErrors(where: "window" | "web"): void {
  const allow = errorLimit();
  const send = (e: unknown) => {
    const event = errorEvent(e, where);
    if (allow(event)) track("$exception", event);
  };
  window.addEventListener("error", (e) => {
    send(e.error ?? e.message);
  });
  window.addEventListener("unhandledrejection", (e) => {
    send(e.reason);
  });
}
