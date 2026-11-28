/**
 * Bookmarks (30.x; feedback 2026-11-20 #5): docs and boxes to come back to,
 * the person's own, kept on this Mac per folder. A box is kept by its ID as
 * well as its heading path, so a rename doesn't lose it.
 */
export type Bookmark = {
  path: string;
  /** The box; null for the doc itself. `id` is null until the box has one. */
  box: { id: string | null; path: string[] } | null;
};

/** A named group of bookmarks, as Obsidian's (Duy, 2026-11-28); one level deep. */
export type BookmarkGroup = { group: string; name: string; items: Bookmark[] };

/** What the list holds: bookmarks and groups, in the person's order. */
export type BookmarkEntry = Bookmark | BookmarkGroup;

export const isGroup = (e: BookmarkEntry): e is BookmarkGroup => "group" in e;

export const bookmarksKey = (folder: string) => `anur.bookmarks:${folder}`;

/** Bookmarks and groups as stored; anything malformed is left out. */
export function parseBookmarks(raw: string | null): BookmarkEntry[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list.flatMap((e): BookmarkEntry[] => {
      if (isBookmark(e)) return [e];
      if (!e || typeof e !== "object") return [];
      const { group, name, items } = e as { group?: unknown; name?: unknown; items?: unknown };
      if (typeof group !== "string" || typeof name !== "string" || !Array.isArray(items)) return [];
      return [{ group, name, items: items.filter(isBookmark) }];
    });
  } catch {
    return [];
  }
}

/** Every bookmark, groups opened out. */
export function flatBookmarks(list: readonly BookmarkEntry[]): Bookmark[] {
  return list.flatMap((e) => (isGroup(e) ? e.items : [e]));
}

/** The same change on every bookmark, in or out of a group. */
function eachBookmark(
  list: readonly BookmarkEntry[],
  f: (b: Bookmark) => Bookmark,
): BookmarkEntry[] {
  return list.map((e) => (isGroup(e) ? { ...e, items: e.items.map(f) } : f(e)));
}

function isBookmark(value: unknown): value is Bookmark {
  if (!value || typeof value !== "object") return false;
  const { path, box } = value as { path?: unknown; box?: unknown };
  if (typeof path !== "string") return false;
  if (box === null) return true;
  if (!box || typeof box !== "object") return false;
  const { id, path: at } = box as { id?: unknown; path?: unknown };
  return (
    (id === null || typeof id === "string") &&
    Array.isArray(at) &&
    at.length > 0 &&
    at.every((h) => typeof h === "string")
  );
}

export function sameBookmark(a: Bookmark, b: Bookmark): boolean {
  if (a.path !== b.path) return false;
  if (!a.box || !b.box) return a.box === b.box;
  if (a.box.id && b.box.id) return a.box.id === b.box.id;
  return a.box.path.join("\u0000") === b.box.path.join("\u0000");
}

/** Taken out wherever it is. */
export function without(list: readonly BookmarkEntry[], mark: Bookmark): BookmarkEntry[] {
  return list.flatMap((e): BookmarkEntry[] => {
    if (isGroup(e)) return [{ ...e, items: e.items.filter((b) => !sameBookmark(b, mark)) }];
    return sameBookmark(e, mark) ? [] : [e];
  });
}

/** Added last, outside any group, or taken out wherever it is. */
export function toggled(list: readonly BookmarkEntry[], mark: Bookmark): BookmarkEntry[] {
  return flatBookmarks(list).some((b) => sameBookmark(b, mark))
    ? without(list, mark)
    : [...list, mark];
}

/** A new, empty group at the end. */
export function withGroup(list: readonly BookmarkEntry[], group: BookmarkGroup): BookmarkEntry[] {
  return [...list, group];
}

export function renamedGroup(
  list: readonly BookmarkEntry[],
  group: string,
  name: string,
): BookmarkEntry[] {
  return list.map((e) => (isGroup(e) && e.group === group ? { ...e, name } : e));
}

/** A group taken away; its bookmarks stay, where the group was. */
export function ungrouped(list: readonly BookmarkEntry[], group: string): BookmarkEntry[] {
  return list.flatMap((e) => (isGroup(e) && e.group === group ? e.items : [e]));
}

/** Where a dragged bookmark lands: into a group, last; or before a bookmark, beside it. */
export type BookmarkDrop = { into: string } | { before: Bookmark } | { end: true };

/** A bookmark dragged to a new place; dropped on itself, nothing moves. */
export function movedBookmark(
  list: readonly BookmarkEntry[],
  mark: Bookmark,
  to: BookmarkDrop,
): BookmarkEntry[] {
  if ("before" in to && sameBookmark(to.before, mark)) return [...list];
  const rest = without(list, mark);
  if ("into" in to)
    return rest.map((e) =>
      isGroup(e) && e.group === to.into ? { ...e, items: [...e.items, mark] } : e,
    );
  if ("end" in to) return [...rest, mark];
  const before = to.before;
  const at = rest.findIndex((e) => !isGroup(e) && sameBookmark(e, before));
  if (at >= 0) return [...rest.slice(0, at), mark, ...rest.slice(at)];
  return rest.map((e) => {
    if (!isGroup(e)) return e;
    const i = e.items.findIndex((b) => sameBookmark(b, before));
    return i < 0 ? e : { ...e, items: [...e.items.slice(0, i), mark, ...e.items.slice(i)] };
  });
}

/** After docs moved or were renamed in Anur. */
export function movedDocs(
  list: readonly BookmarkEntry[],
  moves: readonly { from: string; to: string }[],
): BookmarkEntry[] {
  const to = new Map(moves.map((m) => [m.from, m.to]));
  return eachBookmark(list, (b) => ({ ...b, path: to.get(b.path) ?? b.path }));
}

/** Where a bookmarked box is now: by its ID, else by its heading path; -1 when it's gone. */
export function boxIndex(
  box: NonNullable<Bookmark["box"]>,
  sections: readonly { path: string[] }[],
  ids: readonly string[],
): number {
  const byId = box.id ? ids.indexOf(box.id) : -1;
  if (byId >= 0 && byId < sections.length) return byId;
  const want = box.path.join("\u0000");
  return sections.findIndex((s) => s.path.join("\u0000") === want);
}

/** A doc's bookmarked boxes with their names and IDs as they are now. */
export function refreshed(
  list: readonly BookmarkEntry[],
  doc: string,
  sections: readonly { path: string[] }[],
  ids: readonly string[],
): BookmarkEntry[] {
  return eachBookmark(list, (b) => {
    if (b.path !== doc || !b.box) return b;
    const at = boxIndex(b.box, sections, ids);
    const now = sections[at];
    return now ? { path: b.path, box: { id: ids[at] ?? b.box.id, path: now.path } } : b;
  });
}

/** "Launch Plan › Pricing", or the doc's name alone. */
export function bookmarkName(b: Bookmark): string {
  const file = b.path.split("/").pop() ?? b.path;
  const doc = file.replace(/\.md$/i, "");
  return b.box ? `${doc} › ${b.box.path.at(-1) ?? ""}` : doc;
}
