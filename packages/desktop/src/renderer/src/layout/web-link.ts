/** A website opened in an Anur tab: its address is what the tab holds, as a doc's path is. */
export const isWebLink = (p: string) => /^https?:\/\//i.test(p);

/** A website tab's name: its host, without "www.". */
export function webTitle(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "") || url;
  } catch {
    return url;
  }
}

/** Asks the window to open a website in a new tab; App listens. */
export const OPEN_WEB_EVENT = "anur:open-web";

/**
 * What the person typed in New URL, as an address to open: whole http(s) as it
 * is, a bare domain such as linear.app/team with https:// before it; null for
 * anything else, so words never turn into a page nobody meant.
 */
export function addressOf(typed: string): string | null {
  const t = typed.trim();
  if (!t || /\s/.test(t)) return null;
  const whole = /^https?:\/\//i.test(t)
    ? t
    : /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#].*)?$/i.test(t)
      ? `https://${t}`
      : null;
  if (!whole) return null;
  try {
    return new URL(whole).href;
  } catch {
    return null;
  }
}
