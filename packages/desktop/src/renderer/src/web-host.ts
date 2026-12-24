import { useSyncExternalStore, type ComponentType } from "react";
import type { WebSettings } from "./regions/Settings.tsx";

/**
 * On the web, the agent runs through Anur Connect: until one answers, ready, what to do
 * stands where the Mac app says its agent isn't connected (Harshit, 2026-12-16).
 */
export type WebConnect = {
  subscribe: (changed: () => void) => () => void;
  /** No agent ready through Connect: not installed, not open, too old, or not signed in. */
  needed: () => boolean;
  /** In the right panel, in place of the message box. */
  Panel: ComponentType;
  /** In the status bar, in place of the agent's state. */
  Status: ComponentType;
  /** On Open a space, in place of its buttons: map in the browser, or get Connect. */
  Start: ComponentType;
};

/**
 * Where the Mac app's interface runs on the web map (Design - Web Spaces), what the
 * web puts in place of the Mac app's own: set once by the web page before it starts
 * the interface, and null in the Mac app. A screen that differs on the web reads it.
 */
export type WebHost = {
  /** Settings shows only what means something on the web, with these in place of the Mac's. */
  settings: WebSettings;
  /**
   * When what `settings` reads has changed, such as Anur Connect's agents after a switch:
   * `stamp` differs then, and Settings is drawn again. Without it the switch only showed
   * after a reload (2026-12-24).
   */
  changes?: { subscribe: (changed: () => void) => () => void; stamp: () => string };
  connect?: WebConnect;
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

const never = () => () => undefined;
const none = () => "";
/** What Settings shows on the web, read again whenever the web says it changed; undefined in the Mac app. */
export function useWebSettings(): WebSettings | undefined {
  const changes = host?.changes;
  useSyncExternalStore(changes ? changes.subscribe : never, changes ? changes.stamp : none);
  return host?.settings;
}
/** The web's way to its agent while none is ready through Connect; null in the Mac app, or once one is. */
export function useWebConnect(): WebConnect | null {
  const connect = host?.connect ?? null;
  const needed = useSyncExternalStore(
    connect ? connect.subscribe : never,
    connect ? connect.needed : () => false,
  );
  return connect && needed ? connect : null;
}
