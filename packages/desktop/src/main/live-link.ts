/**
 * The team's link to its live server (docs/live-typing.md): the server's
 * address and the team's key in one line, `host#key`, which each person
 * pastes once in Settings. Only a server on this Mac goes without a key.
 */

export type LiveLink = { host: string; key: string | null };

/** What Settings says about the link: no link, working, refused by the server, or no answer. */
export type LiveState = "off" | "on" | "refused" | "unreachable";

const HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;
const KEY = /^[A-Za-z0-9_-]{16,200}$/;
const LOCAL = /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/i;

/** The link in what a person pasted, however they copied it; null when it isn't one. */
export function parseLiveLink(text: string): LiveLink | null {
  const t = text.trim().replace(/^(wss?|https?):\/\//i, "");
  const at = t.indexOf("#");
  const host = (at < 0 ? t : t.slice(0, at)).replace(/\/+$/, "").toLowerCase();
  const key = at < 0 ? "" : t.slice(at + 1).trim();
  if (!HOST.test(host)) return null;
  if (key === "") return LOCAL.test(host) ? { host, key: null } : null;
  return KEY.test(key) ? { host, key } : null;
}

/** A saved link read back; anything malformed is no link. */
export function liveLinkFrom(raw: unknown): LiveLink | null {
  if (!raw || typeof raw !== "object") return null;
  const { host, key } = raw as { host?: unknown; key?: unknown };
  if (typeof host !== "string") return null;
  return parseLiveLink(typeof key === "string" && key ? `${host}#${key}` : host);
}

/**
 * May the page open this secure socket? Only to the team's live server: the
 * page's own rules can't name a server each team sets, so main holds the line.
 */
export function allowsSecureSocket(url: string, live: LiveLink | null): boolean {
  try {
    return live !== null && new URL(url).host.toLowerCase() === live.host;
  } catch {
    return false;
  }
}

/** Ask the server whether the link works, before any page uses it. */
export async function liveState(
  link: LiveLink | null,
  get: typeof fetch = fetch,
): Promise<LiveState> {
  if (!link) return "off";
  const key = link.key ? `?key=${encodeURIComponent(link.key)}` : "";
  const url = `${LOCAL.test(link.host) ? "http" : "https"}://${link.host}/check${key}`;
  try {
    const r = await get(url, { signal: AbortSignal.timeout(5000) });
    return r.status === 204 ? "on" : r.status === 401 ? "refused" : "unreachable";
  } catch {
    return "unreachable";
  }
}
