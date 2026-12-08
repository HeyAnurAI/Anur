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

export const bookmarksKey = (folder: string) => `anur.bookmarks:${folder}`;

/** Bookmarks as stored; anything malformed is left out. A group, from before
 * 2026-12-02, gives up its bookmarks in its place, so none are lost. */
export function parseBookmarks(raw: string | null): Bookmark[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list
      .flatMap((e: unknown) =>
        e && typeof e === "object" && Array.isArray((e as { items?: unknown }).items)
          ? (e as { items: unknown[] }).items
          : [e],
      )
      .filter(isBookmark);
  } catch {
    return [];
  }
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

/** Added last, or taken out if it's there. */
export function toggled(list: readonly Bookmark[], mark: Bookmark): Bookmark[] {
  return list.some((b) => sameBookmark(b, mark))
    ? list.filter((b) => !sameBookmark(b, mark))
    : [...list, mark];
}

/** After docs moved or were renamed in Anur. */
export function movedDocs(
  list: readonly Bookmark[],
  moves: readonly { from: string; to: string }[],
): Bookmark[] {
  const to = new Map(moves.map((m) => [m.from, m.to]));
  return list.map((b) => ({ ...b, path: to.get(b.path) ?? b.path }));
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
  list: readonly Bookmark[],
  doc: string,
  sections: readonly { path: string[] }[],
  ids: readonly string[],
): Bookmark[] {
  return list.map((b) => {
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
