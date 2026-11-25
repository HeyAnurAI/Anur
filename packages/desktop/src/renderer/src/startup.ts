import { anur } from "./bridge.ts";

/** A step of launch this window reached, timed in Anur's log (main/startup-marks.ts). */
export function startupMark(name: string): void {
  void anur.call("app:startup-mark", { name }).catch(() => undefined);
}

/** Launch, for the window's own timings: past it, only what's slow enough to notice. */
const LAUNCH_MS = 180_000;

function slow(text: string): void {
  void anur.call("app:slow", { text: text.slice(0, 200) }).catch(() => undefined);
}

/**
 * Frames held up, with the script that held them when Chromium says, in
 * Anur's log: over 200 ms in the window's first minutes, a second or more
 * after, all session.
 */
export function watchLongTasks(): void {
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const launch = e.startTime <= LAUNCH_MS;
        if (e.duration < (launch ? 200 : 1000)) continue;
        type Script = { sourceFunctionName?: string; invoker?: string; sourceURL?: string };
        const first = (e as PerformanceEntry & { scripts?: Script[] }).scripts?.[0];
        const file = first?.sourceURL?.split("/").pop() ?? "";
        const by = [first?.sourceFunctionName || first?.invoker, file].filter(Boolean).join(" in ");
        const held = `held up ${String(Math.round(e.duration))} ms`;
        if (launch)
          startupMark(
            `${held} at ${String(Math.round(e.startTime))} ms${by ? ` by ${by.slice(0, 40)}` : ""}`,
          );
        else slow(`window ${held}${by ? ` by ${by.slice(0, 60)}` : ""}`);
      }
    }).observe({ type: "long-animation-frame", buffered: true });
  } catch {
    // No frame timing here: nothing to watch.
  }
  watchSlowInput();
  watchPaint();
}

/** A frame asked for and not drawn in this long, while the window is in front, is a stall. */
const STALL_MS = 3000;

/**
 * A window that stops drawing while its code still runs, logged as it
 * happens: slow clicks are only reported once the window draws again, so a
 * freeze that ends in a force quit would leave nothing. Once a second this
 * asks for one frame; none within 3 s, with the window in front, is a stall,
 * and the frame that finally comes says how long it lasted.
 */
function watchPaint(): void {
  let asked: number | null = null;
  let stalled = false;
  let ticked = performance.now();
  setInterval(() => {
    const now = performance.now();
    // This timer itself came late: Chromium slows timers in a window behind
    // others, so no frame isn't a stall. Start the clock again.
    const late = now - ticked > 2500;
    ticked = now;
    if (late && asked !== null && !stalled) asked = now;
    if (asked === null) {
      asked = now;
      requestAnimationFrame(() => {
        const waited = performance.now() - (asked ?? 0);
        if (stalled) slow(`window drew again after ${String(Math.round(waited / 1000))} s`);
        asked = null;
        stalled = false;
      });
      return;
    }
    const inFront = document.visibilityState === "visible" && document.hasFocus();
    // Behind other windows, frames wait by design: the clock starts again in front.
    if (!inFront && !stalled) asked = now;
    else if (!stalled && now - asked >= STALL_MS) {
      stalled = true;
      slow(
        `window hasn't drawn for ${String(Math.round((now - asked) / 1000))} s; its code still runs`,
      );
    }
  }, 1000);
}

/** What a click or key landed on, in a few words: its label or text, else its class. */
function what(el: Element | null): string {
  if (!el) return "the window";
  const named =
    el.getAttribute("aria-label") ??
    (el.closest("[aria-label]")?.getAttribute("aria-label") || null) ??
    (el as HTMLElement).innerText.trim().split("\n")[0];
  const cls = typeof el.className === "string" ? el.className.split(" ")[0] : "";
  return (
    (named ? `"${named.slice(0, 40)}"` : "") + (cls ? ` (${cls})` : "") || el.tagName.toLowerCase()
  );
}

/**
 * A click or key that took half a second or more to show its result, all
 * session: what it landed on, and how long it waited before it could even
 * start, the sign of a window busy with something else.
 */
function watchSlowInput(): void {
  // When the page last went hidden or visible: a click while Chromium thinks
  // the window is hidden is never drawn, though macOS shows the window.
  const changes: { at: number; hidden: boolean }[] = [];
  document.addEventListener("visibilitychange", () => {
    changes.push({ at: performance.now(), hidden: document.visibilityState === "hidden" });
    if (changes.length > 20) changes.shift();
  });
  const hiddenAt = (t: number) =>
    changes.filter((c) => c.at <= t).at(-1)?.hidden ?? document.visibilityState === "hidden";
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & {
        processingStart: number;
        target?: Element | null;
        interactionId?: number;
      })[]) {
        if (!e.interactionId || e.duration < 500) continue;
        const waited = Math.round(e.processingStart - e.startTime);
        slow(
          `${e.name} on ${what(e.target ?? null)} took ${String(Math.round(e.duration))} ms${waited >= 100 ? `, ${String(waited)} ms before it could start` : ""}${hiddenAt(e.startTime) ? ", page hidden" : ""}`,
        );
      }
    }).observe({
      type: "event",
      durationThreshold: 500,
      buffered: false,
    } as PerformanceObserverInit);
  } catch {
    // No event timing here: nothing to watch.
  }
}
