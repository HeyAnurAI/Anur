import type { UsageEvents } from "./events.ts";

type ErrorEvent = UsageEvents["$exception"];

/**
 * An error's text with nothing of the person's in it: paths become `<path>`,
 * quoted text `"…"`, and email addresses `<email>`.
 */
export function scrub(text: string): string {
  return text
    .replace(/(?<![\w.+-])[\w.+-]+@[\w-]+\.[\w.+-]+/g, "<email>")
    .replace(/file:\/\/\/[^\s)'"]+?(?=:\d+:\d+|[\s)'"]|$)/g, (m) => appPath(m))
    .replace(
      /(?:\/(?:Users|home|private|var|Volumes)\/|[A-Za-z]:\\)[^\s)'"]*?(?=:\d+:\d+|[\s)'"]|$)/g,
      (m) => appPath(m),
    )
    .replace(/(["'`])(?:(?!\1)[^\n]){1,400}\1/g, '"…"');
}

/** A path inside Anur's own code keeps its part from the app on; any other is `<path>`. */
function appPath(path: string): string {
  const at = path.search(/app\.asar\/|\/out\/(?:main|renderer|preload)\/|\/assets\//);
  return at >= 0 ? path.slice(at).replace(/^\//, "") : "<path>";
}

/** The error as the event carries it: its kind, scrubbed message and stack, and where. */
export function errorEvent(e: unknown, where: ErrorEvent["where"]): ErrorEvent {
  const err = e instanceof Error ? e : null;
  const type = (err?.name || (typeof e === "object" && e ? "Object" : typeof e)).slice(0, 80);
  const message = scrub(err ? err.message : String(e)).slice(0, 300);
  const stack = err?.stack ? scrub(err.stack).slice(0, 4000) : undefined;
  return { type, message, where, ...(stack ? { stack } : {}) };
}

/** At most 3 of the same error and 30 in all for one run, so a loop can't flood PostHog. */
export function errorLimit(): (e: ErrorEvent) => boolean {
  const seen = new Map<string, number>();
  let all = 0;
  return (e) => {
    const key = `${e.type}:${e.message}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (n > 3 || all >= 30) return false;
    all++;
    return true;
  };
}

/** A stack's frames as PostHog's error tracking reads them, innermost last. */
export function framesOf(stack: string | undefined) {
  if (!stack) return [];
  const frames = [];
  for (const line of stack.split("\n").slice(1)) {
    // "at name (file:line:column)", or "at file:line:column".
    const at = /^\s*at /.exec(line);
    const place = /:(\d+):(\d+)\)?$/.exec(line);
    if (!at || !place) continue;
    const said = line.slice(at[0].length, place.index);
    const cut = said.indexOf(" (", 1);
    const named = cut > 0 && cut + 2 < said.length;
    const file = named ? said.slice(cut + 2) : said;
    if (!file) continue;
    frames.push({
      platform: "web:javascript",
      function: named ? said.slice(0, cut) : "?",
      filename: file,
      lineno: Number(place[1]),
      colno: Number(place[2]),
      in_app: !file.includes("node_modules"),
    });
  }
  return frames.reverse();
}
