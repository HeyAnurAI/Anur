import path from "node:path";

/** Spaces kept in File → Open Recent, as many as Mac apps show. */
const SHOWN = 10;

/** File → Open Recent's rows: each space by its name, with the folder above it where two share one. */
export function recentRows(spaces: readonly string[]): { label: string; path: string }[] {
  const shown = spaces.slice(0, SHOWN);
  const names = shown.map((p) => path.basename(p));
  return shown.map((p, i) => {
    const name = names[i] ?? p;
    const shared = names.filter((n) => n === name).length > 1;
    return { label: shared ? `${name} (${path.basename(path.dirname(p))})` : name, path: p };
  });
}
