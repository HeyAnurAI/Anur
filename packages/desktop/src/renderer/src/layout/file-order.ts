/**
 * How the files panel orders a folder: its sort, and the order files were
 * dragged into ("Custom"). Both are looks, kept per folder on this device.
 */
import { useMemo, useSyncExternalStore } from "react";
import type { Move } from "./file-history.ts";
import { SORTS, type FileOrder, type Sort, type TreeNode } from "./file-tree.ts";

export type FileLooks = { sort: Sort; order: FileOrder };

const dirOf = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
const baseOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** The file names among a folder's rows, in the order shown. */
export const fileNames = (rows: readonly TreeNode[]): string[] =>
  rows.filter((n) => n.kind !== "folder").map((n) => baseOf(n.path));

/**
 * The names a drop is placed among: a folder's own order when it has one, even
 * under another sort, so a sort picked by mistake and then a drag never loses
 * it. Files it doesn't have yet go last, as Custom shows them.
 */
export function placedAmong(
  shown: readonly string[],
  order: FileOrder,
  dir: string,
): readonly string[] {
  const own = Object.hasOwn(order, dir) ? (order[dir] ?? []) : [];
  return [...own.filter((n) => shown.includes(n)), ...shown.filter((n) => !own.includes(n))];
}

/** `names` with `moving` put just before or after `target`; names new to the folder join it there. */
export function placed(
  names: readonly string[],
  moving: readonly string[],
  target: string,
  after: boolean,
): string[] {
  const gone = new Set(moving);
  const at = names.indexOf(target) + (after ? 1 : 0);
  const before = names.slice(0, at).filter((n) => !gone.has(n));
  const rest = names.slice(at).filter((n) => !gone.has(n));
  return [...before, ...moving, ...rest];
}

/**
 * The looks once a folder's files are dragged into `names`: the sort becomes
 * Custom, and every other folder stays as `shown` has it, unless it has an
 * order of its own from before.
 */
export function arranged(
  was: FileLooks,
  dir: string,
  names: readonly string[],
  shown: readonly TreeNode[],
): FileLooks {
  const order: Record<string, readonly string[]> = {};
  // By name is how a folder with no order is shown, so only other sorts need writing down.
  if (was.sort !== "custom" && was.sort !== "name") {
    const keep = (at: string, rows: readonly TreeNode[]) => {
      const files = fileNames(rows);
      if (files.length > 1) order[at] = files;
      for (const n of rows) if (n.kind === "folder") keep(n.path, n.children);
    };
    keep("", shown);
  }
  return { sort: "custom", order: { ...order, ...was.order, [dir]: names } };
}

/**
 * The order after files or folders are renamed or moved: a renamed file keeps
 * its place, and a folder takes its order along. A file moved out leaves its
 * name behind, which shows nothing, so undoing the move puts it back in place.
 */
export function movedOrder(order: FileOrder, moves: readonly Move[]): FileOrder {
  let now: Record<string, readonly string[]> = { ...order };
  for (const { from, to } of moves) {
    now = Object.fromEntries(
      Object.entries(now).map(([dir, names]) => {
        if (dir === from || dir.startsWith(`${from}/`)) return [to + dir.slice(from.length), names];
        if (dir !== dirOf(from) || dir !== dirOf(to) || !names.includes(baseOf(from)))
          return [dir, names];
        return [
          dir,
          names.filter((n) => n !== baseOf(to)).map((n) => (n === baseOf(from) ? baseOf(to) : n)),
        ];
      }),
    );
  }
  return now;
}

/** The order kept on this device, or none when it can't be read. */
export function parseOrder(raw: string | null): FileOrder {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        (e): e is [string, string[]] =>
          Array.isArray(e[1]) && e[1].every((n) => typeof n === "string"),
      ),
    );
  } catch {
    return {};
  }
}

const sortKey = (folder: string) => `anur.sort:${folder}`;
const orderKey = (folder: string) => `anur.order:${folder}`;
const listeners = new Set<() => void>();

function rawOf(key: string | null): string | null {
  if (!key) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

const looksOf = (sort: string | null, order: string | null): FileLooks => ({
  sort: SORTS.find((s) => s === sort) ?? "name",
  order: parseOrder(order),
});

function subscribe(changed: () => void): () => void {
  listeners.add(changed);
  // Another window on the same folder.
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("storage", changed);
  };
}

export const fileLooks = {
  get: (folder: string): FileLooks => looksOf(rawOf(sortKey(folder)), rawOf(orderKey(folder))),
  set(folder: string, looks: FileLooks): void {
    try {
      window.localStorage.setItem(orderKey(folder), JSON.stringify(looks.order));
      window.localStorage.setItem(sortKey(folder), looks.sort);
    } catch {
      // Storage blocked: the order just isn't remembered.
    }
    for (const changed of listeners) changed();
  },
};

export function useFileLooks(folder: string | null): FileLooks {
  const sort = useSyncExternalStore(subscribe, () => rawOf(folder && sortKey(folder)));
  const order = useSyncExternalStore(subscribe, () => rawOf(folder && orderKey(folder)));
  return useMemo(() => looksOf(sort, order), [sort, order]);
}
