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

/**
 * How a runtime is told to run a script as Node: Electron's, for the Mac app,
 * unless a host says otherwise (Anur Connect's one-file host is Bun's, 34.9).
 */
export const ELECTRON_AS_NODE: Readonly<Record<string, string>> = { ELECTRON_RUN_AS_NODE: "1" };

/** `NAME=value` words for a script's line, before its `exec`. */
export const envWords = (env: Readonly<Record<string, string>>) =>
  Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");

/** The app an Anur script runs as Node, or null: whatever runtime's variables come first. */
export function appRunBy(script: string): string | null {
  const m = /(?:^|\n)(?:[A-Z_][A-Z0-9_]*=\S+ )+exec '((?:[^']|'\\'')*)' /.exec(script);
  return m?.[1] === undefined ? null : unquoted(m[1]);
}
