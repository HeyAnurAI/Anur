import type { WebSettings } from "./regions/Settings.tsx";

/**
 * Where the Mac app's interface runs on the web map (Design - Web Spaces), what the
 * web puts in place of the Mac app's own: set once by the web page before it starts
 * the interface, and null in the Mac app. A screen that differs on the web reads it.
 */
export type WebHost = {
  /** Settings shows only what means something on the web, with these in place of the Mac's. */
  settings: WebSettings;
};

/** In the Mac app, not the web map: for what only a Mac has, such as Finder. */
export const onMac = (): boolean => host === null;

/** On the web, every chat is private (Harshit, 2026-12-15): no lock to change it, no setting for it. */
export const chatsAlwaysPrivate = (): boolean => host !== null;

let host: WebHost | null = null;

export function setWebHost(next: WebHost): void {
  host = next;
}

/** The web map's parts, or null in the Mac app. */
export const webHost = (): WebHost | null => host;
