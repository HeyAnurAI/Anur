/**
 * Bookmarks at the files panel's foot, laid out as Obsidian's (Duy, 2026-11-28):
 * a row of tools, then bookmarks and groups that fold. Also the store the
 * right-click menus add to and take out of.
 */
import { anur } from "../bridge.ts";
import {
  BookmarkIcon,
  ChevronDownIcon,
  CollapseAllIcon,
  DocIcon,
  NewFolderIcon,
  SearchIcon,
} from "./Icons.tsx";
import { useLeftDivider } from "./left-divider.tsx";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  type Bookmark,
  type BookmarkDrop,
  type BookmarkEntry,
  bookmarkName,
  bookmarksKey,
  flatBookmarks,
  isGroup,
  movedBookmark,
  parseBookmarks,
  renamedGroup,
  sameBookmark,
  toggled,
  ungrouped,
  withGroup,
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
    flatBookmarks(parseBookmarks(rawOf(folder))).some((b) => sameBookmark(b, mark)),
  change(folder: string | null, next: (list: BookmarkEntry[]) => BookmarkEntry[]): void {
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

/** Groups folded, per folder, kept on this Mac. */
const foldedKey = (folder: string) => `anur.bookmarks-folded:${folder}`;

function loadFolded(folder: string): Set<string> {
  try {
    const list: unknown = JSON.parse(window.localStorage.getItem(foldedKey(folder)) ?? "[]");
    return new Set(Array.isArray(list) ? list.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

const keyOf = (b: Bookmark) => `${b.path}#${b.box ? (b.box.id ?? b.box.path.join("\u0000")) : ""}`;

const DRAG = "application/x-anur-bookmark";

export function Bookmarks({
  folder,
  docs,
  selected,
}: {
  folder: string;
  docs: readonly string[];
  /** The open doc, which the first tool bookmarks. */
  selected: string | null;
}) {
  const raw = useSyncExternalStore(subscribe, () => rawOf(folder));
  const [query, setQuery] = useState<string | null>(null);
  const [folded, setFolded] = useState(() => loadFolded(folder));
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<string | null>(null);
  const dragged = useRef<Bookmark | null>(null);
  const { height, divider } = useLeftDivider("bookmarks");

  const entries = useMemo(() => {
    const here = new Set(docs);
    const q = query?.trim().toLowerCase() ?? "";
    const hit = (b: Bookmark) => !q || bookmarkName(b).toLowerCase().includes(q);
    return parseBookmarks(raw).flatMap((e): BookmarkEntry[] => {
      if (!isGroup(e)) return here.has(e.path) && hit(e) ? [e] : [];
      const items = e.items.filter((b) => here.has(b.path));
      if (!q || e.name.toLowerCase().includes(q)) return [{ ...e, items }];
      const found = items.filter(hit);
      return found.length ? [{ ...e, items: found }] : [];
    });
  }, [raw, docs, query]);

  // Shown even while empty, as Obsidian's is, so there's a place to find (Duy, 2026-11-28).
  const page = selected && docs.includes(selected) ? { path: selected, box: null } : null;
  const marked = !!page && flatBookmarks(entries).some((b) => sameBookmark(b, page));
  const groups = parseBookmarks(raw).filter(isGroup);
  const anyOpen = groups.some((g) => !folded.has(g.group));

  const keepFolded = (next: Set<string>) => {
    setFolded(next);
    try {
      window.localStorage.setItem(foldedKey(folder), JSON.stringify([...next]));
    } catch {
      // A remembered fold is a nicety.
    }
  };
  const fold = (group: string) => {
    const next = new Set(folded);
    if (next.has(group)) next.delete(group);
    else next.add(group);
    keepFolded(next);
  };

  const drop = (to: BookmarkDrop) => {
    const mark = dragged.current;
    dragged.current = null;
    setDropAt(null);
    if (mark) bookmarks.change(folder, (list) => movedBookmark(list, mark, to));
  };
  const dropZone = (id: string, to: BookmarkDrop) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragged.current) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      setDropAt(id);
    },
    onDragLeave: () => {
      setDropAt((at) => (at === id ? null : at));
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      drop(to);
    },
  });

  const row = (b: Bookmark) => {
    const name = bookmarkName(b);
    const id = `b:${keyOf(b)}`;
    return (
      <li key={keyOf(b)}>
        <button
          type="button"
          className={`tree-row bookmark-row${dropAt === id ? " drop-before" : ""}`}
          title={b.box ? `${b.path} › ${b.box.path.join(" › ")}` : b.path}
          draggable
          onDragStart={(e) => {
            dragged.current = b;
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData(DRAG, keyOf(b));
          }}
          onDragEnd={() => {
            dragged.current = null;
            setDropAt(null);
          }}
          {...dropZone(id, { before: b })}
          onClick={() => {
            window.dispatchEvent(new CustomEvent("anur:open-bookmark", { detail: b }));
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            void anur
              .call("menu:popup", { items: [{ id: "remove", label: "Remove Bookmark" }] })
              .then(({ id: picked }) => {
                if (picked === "remove") bookmarks.toggle(folder, b);
              });
          }}
        >
          <DocIcon />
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
  };

  return (
    <>
      {divider}
      <section
        className="left-bookmarks"
        aria-label="Bookmarks"
        style={height !== null ? { height, maxHeight: "none" } : undefined}
        {...dropZone("end", { end: true })}
      >
        <div className="left-bookmarks-tools">
          <button
            type="button"
            className="icon-button"
            aria-pressed={marked}
            disabled={!page}
            title={marked ? "Remove bookmark" : "Bookmark this doc"}
            aria-label={marked ? "Remove bookmark" : "Bookmark this doc"}
            onClick={() => {
              if (page) bookmarks.toggle(folder, page);
            }}
          >
            <BookmarkIcon filled={marked} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="New group"
            title="New group"
            onClick={() => {
              const group = `g${Date.now().toString(36)}`;
              bookmarks.change(folder, (list) =>
                withGroup(list, { group, name: "New group", items: [] }),
              );
              setQuery(null);
              setRenaming(group);
            }}
          >
            <NewFolderIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={anyOpen ? "Collapse all" : "Expand all"}
            title={anyOpen ? "Collapse all" : "Expand all"}
            disabled={groups.length === 0}
            onClick={() => {
              keepFolded(anyOpen ? new Set(groups.map((g) => g.group)) : new Set());
            }}
          >
            <CollapseAllIcon />
          </button>
          <button
            type="button"
            className="icon-button bookmark-search"
            aria-label="Search bookmarks"
            aria-pressed={query !== null}
            title="Search bookmarks"
            onClick={() => {
              setQuery((q) => (q === null ? "" : null));
            }}
          >
            <SearchIcon />
          </button>
        </div>
        {query !== null ? (
          <input
            className="left-bookmarks-search"
            type="search"
            placeholder="Search bookmarks"
            aria-label="Search bookmarks"
            value={query}
            autoFocus
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery(null);
            }}
          />
        ) : null}
        <ul>
          {entries.map((e) => {
            if (!isGroup(e)) return row(e);
            const open = query?.trim() ? true : !folded.has(e.group);
            const id = `g:${e.group}`;
            return (
              <li key={e.group} className="bookmark-group">
                {renaming === e.group ? (
                  <div className="tree-row bookmark-group-row">
                    <ChevronDownIcon />
                    <input
                      className="tree-rename"
                      aria-label="Group name"
                      defaultValue={e.name}
                      autoFocus
                      onFocus={(ev) => {
                        ev.currentTarget.select();
                      }}
                      onKeyDown={(ev) => {
                        if (ev.key === "Enter") ev.currentTarget.blur();
                        if (ev.key === "Escape") setRenaming(null);
                      }}
                      onBlur={(ev) => {
                        const name = ev.currentTarget.value.trim();
                        if (name)
                          bookmarks.change(folder, (list) => renamedGroup(list, e.group, name));
                        setRenaming(null);
                      }}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`tree-row bookmark-group-row${open ? "" : " folded"}${dropAt === id ? " drop-into" : ""}`}
                    aria-expanded={open}
                    {...dropZone(id, { into: e.group })}
                    onClick={() => {
                      fold(e.group);
                    }}
                    onDoubleClick={() => {
                      setRenaming(e.group);
                    }}
                    onContextMenu={(ev) => {
                      ev.preventDefault();
                      void anur
                        .call("menu:popup", {
                          items: [
                            { id: "rename", label: "Rename" },
                            { id: "delete", label: "Delete Group" },
                          ],
                        })
                        .then(({ id: picked }) => {
                          if (picked === "rename") setRenaming(e.group);
                          // Its bookmarks stay, where the group was.
                          if (picked === "delete")
                            bookmarks.change(folder, (list) => ungrouped(list, e.group));
                        });
                    }}
                  >
                    <ChevronDownIcon />
                    <span className="truncate">{e.name}</span>
                  </button>
                )}
                {open && e.items.length > 0 ? (
                  <ul className="bookmark-group-items">{e.items.map(row)}</ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
