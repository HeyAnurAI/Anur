import type { Link } from "./connection.ts";

/**
 * What the interface's Settings shows on the web (web-host.ts): read afresh each time it
 * draws, and drawn again whenever the link to Anur Connect changes. Connect answers a
 * switch with its agents as they stand; with nothing listening, the switch showed on only
 * after a reload (2026-12-24).
 */
export function settingsHost<T>(
  session: { get: () => { link: Link }; subscribe: (listen: () => void) => () => void },
  of: (link: Link) => T,
): {
  readonly settings: T;
  changes: { subscribe: (changed: () => void) => () => void; stamp: () => string };
} {
  return {
    get settings() {
      return of(session.get().link);
    },
    changes: {
      subscribe: (changed) => session.subscribe(changed),
      // The link alone: the session also changes for every word of a reply, which isn't Settings'.
      stamp: () => JSON.stringify(session.get().link),
    },
  };
}
