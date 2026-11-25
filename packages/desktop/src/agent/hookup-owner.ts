import { stat } from "node:fs/promises";

/**
 * Who a hookup in the person's own settings belongs to. The released app
 * always points them at itself; a dev build takes only an empty or stale
 * one, or its own, and leaves a working Anur's alone.
 */
export async function leftToAnother(
  named: string | null,
  self: string,
  release: boolean,
): Promise<boolean> {
  if (release || !named || named === self) return false;
  return stat(named).then(
    () => true,
    () => false,
  );
}

/** A single-quoted shell word, as Anur writes a path, read back. */
export const unquoted = (word: string) => word.replace(/'\\''/g, "'");

/** The app an Anur script runs as Node, or null. */
export function appRunBy(script: string): string | null {
  const m = /ELECTRON_RUN_AS_NODE=1 exec '((?:[^']|'\\'')*)' /.exec(script);
  return m?.[1] === undefined ? null : unquoted(m[1]);
}
