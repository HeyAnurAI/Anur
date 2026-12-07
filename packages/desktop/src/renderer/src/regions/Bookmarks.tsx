/**
 * Bookmarks at the files panel's foot, on the map and the page, and the
 * store the right-click menus add to and take out of.
 */
import { useLeftDivider } from "./left-divider.tsx";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  type Bookmark,
  bookmarkName,
  bookmarksKey,
  parseBookmarks,
  sameBookmark,
  toggled,
} from "../layout/bookmarks.ts";

const listeners = new Set<() => void>();

function rawOf(folder: string | null): string | null {
  if (!folder) return null;
  try {
    return window.localStorage.getItem(bookmarksKey(folder));
  } catch {
    return null;
  }
}

function subscribe(changed: () => void): () => void {
  listeners.add(changed);
  // Another window on the same folder.
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("storage", changed);
  };
}

export const bookmarks = {
  has: (folder: string | null, mark: Bookmark): boolean =>
    parseBookmarks(rawOf(folder)).some((b) => sameBookmark(b, mark)),
  change(folder: string | null, next: (list: Bookmark[]) => Bookmark[]): void {
    if (!folder) return;
    const was = rawOf(folder);
    const now = JSON.stringify(next(parseBookmarks(was)));
    if (now === (was ?? "[]")) return;
    try {
      window.localStorage.setItem(bookmarksKey(folder), now);
    } catch {
      return; // Storage blocked: nothing to show as kept.
    }
    for (const changed of listeners) changed();
  },
  toggle(folder: string | null, mark: Bookmark): void {
    bookmarks.change(folder, (list) => toggled(list, mark));
  },
};

/** Folded or open as last left, as the Outline is. */
const FOLD = "anur.bookmarks-fold";

export function Bookmarks({ folder, docs }: { folder: string; docs: readonly string[] }) {
  const raw = useSyncExternalStore(subscribe, () => rawOf(folder));
  const shown = useMemo(() => {
    const here = new Set(docs);
    return parseBookmarks(raw).filter((b) => here.has(b.path));
  }, [raw, docs]);
  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem(FOLD) !== "closed";
    } catch {
      return true;
    }
  });
  const { height, divider } = useLeftDivider("bookmarks");
  if (shown.length === 0) return null;
  return (
    <>
      {divider}
      <details
        className="left-bookmarks"
        aria-label="Bookmarks"
        open={open}
        style={open && height !== null ? { height, maxHeight: "none" } : undefined}
        onToggle={(e) => {
          const now = e.currentTarget.open;
          setOpen(now);
          try {
            window.localStorage.setItem(FOLD, now ? "open" : "closed");
          } catch {
            // A remembered fold is a nicety.
          }
        }}
      >
        <summary className="left-bookmarks-head">Bookmarks</summary>
        <ul>
          {shown.map((b) => {
            const name = bookmarkName(b);
            return (
              <li key={`${b.path}#${b.box ? (b.box.id ?? b.box.path.join("\u0000")) : ""}`}>
                <button
                  type="button"
                  className="tree-row bookmark-row"
                  title={b.box ? `${b.path} › ${b.box.path.join(" › ")}` : b.path}
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent("anur:open-bookmark", { detail: b }));
                  }}
                >
                  <span className="truncate">{name}</span>
                </button>
                <button
                  type="button"
                  className="bookmark-remove"
                  aria-label={`Remove bookmark ${name}`}
                  title="Remove bookmark"
                  onClick={() => {
                    bookmarks.toggle(folder, b);
                  }}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      </details>
    </>
  );
}
