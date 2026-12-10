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
