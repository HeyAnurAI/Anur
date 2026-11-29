/**
 * What Anur Dev was built from. Anur Dev's own version is always 0.0.0:
 * only a release names one.
 */
export interface DevVersion {
  /** Commits on the branch it was built from: goes up with every change. */
  count: number;
  commit: string;
  /** The newest commit's title. */
  subject: string;
  branch: string;
}

/** Set by electron.vite.config.ts at build time; null outside a git checkout. */
declare const __ANUR_BUILD__: DevVersion | null | undefined;

export function devVersion(): DevVersion | null {
  return typeof __ANUR_BUILD__ === "object" ? __ANUR_BUILD__ : null;
}
