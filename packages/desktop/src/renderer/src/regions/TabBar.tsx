import { usePlanSays } from "../layout/task-run.ts";
import { Fragment, useEffect, useRef, useState, type PointerEvent } from "react";
import type { MenuEntry } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import {
  GROUP_COLORS,
  close,
  closeGroup,
  closeMany,
  closeOthers,
  closeToLeft,
  closeToRight,
  duplicate,
  joinGroupMany,
  moveGroup,
  newGroupOf,
  setPinnedMany,
  docOf,
  foldGroup,
  groupOf,
  isShown,
  joinGroup,
  leaveGroup,
  move,
  newGroup,
  newTabInGroup,
  setPinned,
  titleOf,
  iconOf,
  ungroup,
  updateGroup,
  type Group,
  type Tab,
  type Tabs,
} from "../layout/tabs.ts";
import {
  ChevronDownIcon,
  CloseIcon,
  DocIcon,
  GlobeIcon,
  MapViewIcon,
  PageViewIcon,
  AnurIcon,
  GitHubIcon,
} from "./Icons.tsx";
import { REPO_URL } from "../layout/github.ts";
import { keyLabel, modHeld } from "../keys.ts";
import { NewTabButton } from "./NewTabButton.tsx";
import { isWebLink } from "../layout/web-link.ts";
import { SYSTEM_TAB } from "../layout/system-levels.ts";
import { onMac } from "../web-host.ts";
import smallMark from "../../../../../../brand/mark-small.svg";

const COLOR_NAMES: Record<Group["color"], string> = {
  blue: "Blue",
  green: "Green",
  amber: "Amber",
  red: "Red",
  slate: "Slate",
};

/** A drag under way: the tab (or a group, by its name), how far it has moved, and the tab it would land before. */
type Drag = {
  id: string;
  /** A whole group, dragged by its name; `id` is the group's. */
  group?: boolean;
  /** It would land among the pins. */
  pin: boolean;
  startX: number;
  dx: number;
  before: string | null;
  /** The group under the dragged tab, null over an ungrouped tab, undefined in a gap. */
  over: string | null | undefined;
  moved: boolean;
};

/**
 * 3. Tab bar: the files toggle, tabs, then Map and Page (Map first, as docs open
 * in it by default). Tabs drag to move, pin to the left, and gather in groups.
 */
export function TabBar({
  tabs,
  onChange,
  onSelectTab,
  onNewTab,
  onNewUrl,
  onListTabs,
  view,
  onView,
  mapOnly = false,
  space = true,
  onAsk,
}: {
  tabs: Tabs;
  onChange: (change: (t: Tabs) => Tabs) => void;
  onSelectTab: (id: string) => void;
  onNewTab: () => void;
  /** New URL on +'s menu: a new web tab with its address bar waiting. */
  onNewUrl: () => void;
  onListTabs: () => void;
  /** Page or Map; null while no doc is open. */
  view: "page" | "map" | null;
  /** A tab that is only a map, such as the system: Page is shown but can't be picked. */
  mapOnly?: boolean;
  /** A space is open: with none, there are no tabs to show or make. */
  space?: boolean;
  onView: (view: "page" | "map") => void;
  /** Ask, the whole-doc thread (4.8); null with no doc open. */
  onAsk: (() => void) | null;
}) {
  // A doc whose plan waits on the person: its tab in amber (Design - Several Plans, frame 3).
  const said = usePlanSays();
  const needsYou = new Set(said.flatMap((p) => (p.needsYou && !p.ended && p.doc ? [p.doc] : [])));
  const active = tabs.active;
  // ⌄ shows once the tabs no longer fit.
  const strip = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  // Tabs picked with ⌘-click or ⇧-click, as in Chrome, for the menu to act on together.
  const [picked, setPicked] = useState<readonly string[]>([]);
  const pickedNow = picked.filter((id) => tabs.tabs.some((x) => x.id === id));
  // A group just dragged by its name: the click that ends the drag doesn't fold it.
  const justDragged = useRef(false);
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const check = () => {
      setOverflowing(el.scrollWidth > el.clientWidth + 1);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [tabs.tabs.length, tabs.groups]);
  // The active tab scrolls into view, as after ⌃Tab or picking from ⌄.
  useEffect(() => {
    strip.current
      ?.querySelector(".tab.active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);

  const startDrag = (e: PointerEvent<HTMLDivElement>, id: string) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(".tab-close")) return;
    const pin = Boolean(tabs.tabs.find((x) => x.id === id)?.pinned);
    setDrag({ id, startX: e.clientX, dx: 0, before: null, over: undefined, moved: false, pin });
  };
  const startGroupDrag = (e: PointerEvent<HTMLElement>, group: string) => {
    if (e.button !== 0) return;
    setDrag({
      id: group,
      group: true,
      startX: e.clientX,
      dx: 0,
      before: null,
      over: undefined,
      moved: false,
      pin: false,
    });
  };
  const dragMove = (e: PointerEvent<HTMLElement>) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < 4) return;
    // Captured only once it moves, so a plain click still reaches the title.
    if (!drag.moved) e.currentTarget.setPointerCapture(e.pointerId);
    const node = e.currentTarget.getBoundingClientRect();
    // The tab's resting centre plus how far it has moved.
    const centre = node.left - drag.dx + dx + node.width / 2;
    const all = [...(strip.current?.querySelectorAll<HTMLElement>(".tab") ?? [])];
    const tabOf = (n: HTMLElement) => tabs.tabs.find((x) => x.id === n.dataset.id);
    if (drag.group) {
      // A group lands between tabs past the pins, never among its own.
      const others = all.filter((n) => !tabOf(n)?.pinned && tabOf(n)?.group !== drag.id);
      const before = others.find((n) => {
        const r = n.getBoundingClientRect();
        return centre < r.left + r.width / 2;
      });
      setDrag({ ...drag, dx, moved: true, before: before?.dataset.id ?? null });
      return;
    }
    // Over the pins it pins, past them it unpins, as in Chrome.
    const pins = all.filter((n) => n.dataset.id !== drag.id && tabOf(n)?.pinned);
    const self = tabs.tabs.find((x) => x.id === drag.id);
    const pinEnd = pins.length
      ? (pins.at(-1)?.getBoundingClientRect().right ?? 0)
      : self?.pinned
        ? node.left - drag.dx + node.width
        : null;
    const pin = pinEnd !== null && centre < pinEnd;
    const others = all.filter((n) => n.dataset.id !== drag.id && Boolean(tabOf(n)?.pinned) === pin);
    const before = others.find((n) => {
      const r = n.getBoundingClientRect();
      return centre < r.left + r.width / 2;
    });
    // What sits under the dragged tab's centre decides its group.
    const hit = [...(strip.current?.querySelectorAll<HTMLElement>(".tab, .group-chip") ?? [])].find(
      (n) => {
        if (n.dataset.id === drag.id) return false;
        const r = n.getBoundingClientRect();
        return centre >= r.left && centre <= r.right;
      },
    );
    const over = pin ? null : hit ? (hit.dataset.group ?? null) : undefined;
    setDrag({ ...drag, dx, moved: true, before: before?.dataset.id ?? null, over, pin });
  };
  const endDrag = () => {
    if (!drag) return;
    setDrag(null);
    if (!drag.moved) return;
    if (drag.group) {
      justDragged.current = true;
      setTimeout(() => {
        justDragged.current = false;
      }, 0);
      onChange((t) => moveGroup(t, drag.id, drag.before));
      return;
    }
    onChange((t) => move(t, drag.id, drag.before, drag.over, drag.pin));
    onSelectTab(drag.id);
  };

  // ⌘-click adds a tab to the picked ones, ⇧-click picks the run from the active tab.
  const clickTab = (e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }, id: string) => {
    if (modHeld(e) || e.shiftKey) {
      const base = pickedNow.length ? pickedNow : active ? [active] : [];
      if (e.shiftKey && active) {
        const shown = tabs.tabs.filter((x) => isShown(tabs, x)).map((x) => x.id);
        const [a, b] = [shown.indexOf(active), shown.indexOf(id)].sort((x, y) => x - y);
        setPicked(a === undefined || b === undefined || a < 0 ? [id] : shown.slice(a, b + 1));
      } else {
        setPicked(base.includes(id) ? base.filter((x) => x !== id) : [...base, id]);
      }
      return;
    }
    setPicked([]);
    onSelectTab(id);
  };

  /** Duplicate, copy and reveal: what a tab's doc offers, by what it is. */
  const docItems = (tab: Tab): MenuEntry[] => {
    const doc = docOf(tab);
    if (!doc || doc === SYSTEM_TAB || doc.startsWith("anur:")) return [];
    if (isWebLink(doc)) return [{ id: "copy-link", label: "Copy link" }];
    return [
      { id: "copy-path", label: "Copy path" },
      // Named as the files panel names it; Finder is the Mac's, so not on the web.
      ...(onMac() ? [{ id: "reveal", label: "Reveal in Finder" }] : []),
    ];
  };

  /** The menu for several picked tabs: it acts on all of them. */
  const pickedMenu = (ids: readonly string[]) => {
    const chosen = tabs.tabs.filter((x) => ids.includes(x.id));
    const allPinned = chosen.every((x) => x.pinned);
    const n = String(chosen.length);
    const items: MenuEntry[] = [
      { id: "pin", label: allPinned ? `Unpin ${n} tabs` : `Pin ${n} tabs` },
      { separator: true },
      ...(allPinned
        ? []
        : [
            { id: "new-group", label: `Add ${n} tabs to new group` },
            ...(tabs.groups.length
              ? [
                  {
                    label: `Add ${n} tabs to group`,
                    submenu: tabs.groups.map((g) => ({
                      id: `join:${g.id}`,
                      label: g.name || `${COLOR_NAMES[g.color]} group`,
                    })),
                  },
                ]
              : []),
            { separator: true as const },
          ]),
      { id: "close", label: `Close ${n} tabs` },
    ];
    void anur.call("menu:popup", { items }).then(({ id }) => {
      if (!id) return;
      setPicked([]);
      if (id === "pin") onChange((t) => setPinnedMany(t, ids, !allPinned));
      else if (id === "new-group") {
        const made = newGroupOf(tabs, ids);
        onChange(() => made.tabs);
        setNaming(made.group);
      } else if (id.startsWith("join:")) onChange((t) => joinGroupMany(t, ids, id.slice(5)));
      else if (id === "close") onChange((t) => closeMany(t, ids));
    });
  };

  const tabMenu = (tab: Tab) => {
    if (pickedNow.length > 1 && pickedNow.includes(tab.id)) {
      pickedMenu(pickedNow);
      return;
    }
    setPicked([]);
    const others = tabs.groups.filter((g) => g.id !== tab.group);
    const extra = docItems(tab);
    const items: MenuEntry[] = [
      { id: "pin", label: tab.pinned ? "Unpin tab" : "Pin tab" },
      { id: "duplicate", label: "Duplicate tab" },
      { separator: true },
      ...(tab.pinned
        ? []
        : [
            { id: "new-group", label: "Add to new group" },
            ...(others.length
              ? [
                  {
                    label: "Add to group",
                    submenu: others.map((g) => ({
                      id: `join:${g.id}`,
                      label: g.name || `${COLOR_NAMES[g.color]} group`,
                    })),
                  },
                ]
              : []),
          ]),
      ...(tab.group ? [{ id: "leave", label: "Remove from group" }] : []),
      ...(tab.pinned ? [] : [{ separator: true as const }]),
      { id: "close", label: "Close tab" },
      { id: "close-others", label: "Close other tabs" },
      { id: "close-left", label: "Close tabs to the left" },
      { id: "close-right", label: "Close tabs to the right" },
      ...(extra.length ? [{ separator: true as const }, ...extra] : []),
    ];
    void anur.call("menu:popup", { items }).then(({ id }) => {
      const doc = docOf(tab);
      if (id === "pin") onChange((t) => setPinned(t, tab.id, !tab.pinned));
      else if (id === "duplicate") onChange((t) => duplicate(t, tab.id));
      else if (id === "close-left") onChange((t) => closeToLeft(t, tab.id));
      else if ((id === "copy-path" || id === "copy-link") && doc)
        void anur.call("clipboard:write", { text: doc });
      else if (id === "reveal" && doc) void anur.call("doc:reveal", { path: doc, how: "finder" });
      else if (id === "new-group") {
        const made = newGroup(tabs, tab.id);
        onChange(() => made.tabs);
        setNaming(made.group);
      } else if (id?.startsWith("join:")) onChange((t) => joinGroup(t, tab.id, id.slice(5)));
      else if (id === "leave") onChange((t) => leaveGroup(t, tab.id));
      else if (id === "close") onChange((t) => close(t, tab.id));
      else if (id === "close-others") onChange((t) => closeOthers(t, tab.id));
      else if (id === "close-right") onChange((t) => closeToRight(t, tab.id));
    });
  };

  const groupMenu = (group: Group) => {
    const items: MenuEntry[] = [
      { id: "rename", label: group.name ? "Rename group" : "Name group" },
      {
        label: "Colour",
        submenu: GROUP_COLORS.map((c) => ({
          id: `color:${c}`,
          label: COLOR_NAMES[c],
          checked: c === group.color,
        })),
      },
      { separator: true },
      { id: "new-tab", label: "New tab in group" },
      { id: "fold", label: group.folded ? "Show group" : "Fold group" },
      { id: "ungroup", label: "Ungroup" },
      { id: "close", label: "Close group" },
    ];
    void anur.call("menu:popup", { items }).then(({ id }) => {
      if (id === "rename") setNaming(group.id);
      else if (id?.startsWith("color:")) {
        const color = GROUP_COLORS.find((c) => c === id.slice(6));
        if (color) onChange((t) => updateGroup(t, group.id, { color }));
      } else if (id === "new-tab") onChange((t) => newTabInGroup(t, group.id));
      else if (id === "fold") onChange((t) => foldGroup(t, group.id, !group.folded));
      else if (id === "ungroup") onChange((t) => ungroup(t, group.id));
      else if (id === "close") onChange((t) => closeGroup(t, group.id));
    });
  };

  const firstUnpinned = tabs.tabs.find((x) => !x.pinned)?.id;
  return (
    <header className={onMac() ? "tab-bar" : "tab-bar on-web"} aria-label="Tabs">
      {/* On the web, Anur's small logo, the black disc, where the Mac's window buttons sit. */}
      {onMac() ? null : (
        <img className="tab-bar-mark" src={smallMark} alt="Anur" width={22} height={22} />
      )}
      <div className="tabs" role="tablist" aria-label="Open docs" hidden={!space}>
        <div className="tab-strip" ref={strip}>
          {tabs.tabs.map((t, i) => {
            const prev = tabs.tabs[i - 1];
            const next = tabs.tabs[i + 1];
            const group = groupOf(tabs, t);
            const startsGroup = group && prev?.group !== t.group;
            const endsGroup = group && next?.group !== t.group;
            const title = titleOf(t);
            const dropHere =
              drag?.moved &&
              (drag.group
                ? drag.before === t.id
                : (drag.before === t.id && drag.pin === Boolean(t.pinned)) ||
                  // Last among the pins: the line goes where the pins end.
                  (drag.pin && drag.before === null && t.id === firstUnpinned));
            const groupDragged = Boolean(drag?.moved && drag.group && t.group === drag.id);
            return (
              <Fragment key={t.id}>
                {prev?.pinned && !t.pinned ? <span className="pin-rule" /> : null}
                {startsGroup ? (
                  <GroupChip
                    group={group}
                    count={tabs.tabs.filter((x) => x.group === group.id).length}
                    naming={naming === group.id}
                    target={Boolean(drag?.moved && !drag.group && drag.over === group.id)}
                    shift={drag?.moved && drag.group && drag.id === group.id ? drag.dx : null}
                    onPointerDown={(e) => {
                      startGroupDrag(e, group.id);
                    }}
                    onPointerMove={dragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={() => {
                      setDrag(null);
                    }}
                    onToggle={() => {
                      if (justDragged.current) return;
                      onChange((x) => foldGroup(x, group.id, !group.folded));
                    }}
                    onMenu={() => {
                      groupMenu(group);
                    }}
                    onName={(name) => {
                      onChange((x) => updateGroup(x, group.id, { name }));
                    }}
                    onNamed={() => {
                      setNaming(null);
                    }}
                  />
                ) : null}
                {isShown(tabs, t) ? (
                  <div
                    role="tab"
                    data-id={t.id}
                    data-group={t.group}
                    aria-selected={t.id === active}
                    className={[
                      "tab",
                      t.id === active ? "active" : "",
                      pickedNow.length > 1 && pickedNow.includes(t.id) ? "picked" : "",
                      t.pinned ? "pinned" : "",
                      group ? `in-group group-${group.color}` : "",
                      endsGroup ? "group-end" : "",
                      (drag?.moved && !drag.group && drag.id === t.id) || groupDragged
                        ? "dragging"
                        : "",
                      dropHere ? "drop-before" : "",
                      needsYou.has(docOf(t) ?? "") ? "needs-you" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={
                      (drag?.moved && !drag.group && drag.id === t.id) || groupDragged
                        ? { transform: `translateX(${String(drag?.dx ?? 0)}px)` }
                        : undefined
                    }
                    title={t.pinned ? `${title} (pinned)` : (docOf(t) ?? "New tab")}
                    onPointerDown={(e) => {
                      startDrag(e, t.id);
                    }}
                    onPointerMove={dragMove}
                    onPointerUp={endDrag}
                    onPointerCancel={() => {
                      setDrag(null);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      tabMenu(t);
                    }}
                    onMouseDown={(e) => {
                      // Middle-click closes, as in a browser.
                      if (e.button === 1) {
                        e.preventDefault();
                        onChange((x) => close(x, t.id));
                      }
                    }}
                  >
                    {t.pinned ? <PinMark tab={t} /> : <TabIcon tab={t} />}
                    <button
                      type="button"
                      className="tab-title truncate"
                      aria-label={t.pinned ? title : undefined}
                      onClick={(e) => {
                        clickTab(e, t.id);
                      }}
                    >
                      {t.pinned ? null : title}
                    </button>
                    {t.pinned ? null : (
                      <button
                        type="button"
                        className="tab-close"
                        aria-label={`Close ${title}`}
                        title={keyLabel("Close tab (⌘W)")}
                        onClick={() => {
                          onChange((x) => close(x, t.id));
                        }}
                      >
                        <CloseIcon />
                      </button>
                    )}
                  </div>
                ) : null}
              </Fragment>
            );
          })}
          {drag?.moved && drag.before === null && !drag.pin ? <span className="drop-end" /> : null}
        </div>
        <NewTabButton onNewTab={onNewTab} onNewUrl={onNewUrl} />
        {overflowing ? (
          <button
            className="icon-button"
            type="button"
            aria-label="List all tabs"
            title="List all tabs"
            onClick={onListTabs}
          >
            <ChevronDownIcon />
          </button>
        ) : null}
      </div>
      {space ? (
        // A file with no map or page (a drawing, an image) hides the toggle, keeping its room so nothing beside it moves.
        <div
          className="segmented view-switch"
          role="radiogroup"
          aria-label="View"
          aria-hidden={view === null}
          style={view === null ? { visibility: "hidden" } : undefined}
        >
          {(["map", "page"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              className={view === v ? "segment selected" : "segment"}
              disabled={view === null || (v === "page" && mapOnly)}
              title={
                v === "page" && mapOnly
                  ? "The system has no page: it's a map"
                  : v === "page"
                    ? keyLabel("Page (⇧⌘M)")
                    : keyLabel("Map (⇧⌘M)")
              }
              onClick={() => {
                onView(v);
              }}
            >
              {/* Only the view showing carries its icon. */}
              {view !== v ? null : v === "page" ? <PageViewIcon /> : <MapViewIcon />}
              {v === "page" ? "Page" : "Map"}
            </button>
          ))}
        </div>
      ) : null}
      <button
        className="icon-button"
        type="button"
        aria-label="Anur on GitHub"
        title="Anur on GitHub"
        onClick={() => {
          void anur.call("link:open-external", { url: REPO_URL });
        }}
      >
        <GitHubIcon />
      </button>
      {space ? (
        <>
          <button
            className="icon-button tab-ask"
            type="button"
            disabled={!onAsk}
            aria-label="Ask about the whole space"
            title="Ask about the whole space"
            onClick={() => {
              onAsk?.();
            }}
          >
            <AnurIcon />
          </button>
        </>
      ) : null}
    </header>
  );
}

/** A group's name: a click folds or shows its tabs; folded, it shows how many. */
function GroupChip({
  group,
  count,
  naming,
  target,
  shift,
  onToggle,
  onMenu,
  onName,
  onNamed,
  ...drag
}: {
  group: Group;
  count: number;
  naming: boolean;
  /** A dragged tab would join this group. */
  target: boolean;
  /** Dragged by its name: how far it has moved. */
  shift: number | null;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onToggle: () => void;
  onMenu: () => void;
  onName: (name: string) => void;
  onNamed: () => void;
}) {
  const className = `group-chip group-${group.color}${group.name ? "" : " unnamed"}${target ? " drop-target" : ""}`;
  if (naming) {
    return (
      <input
        autoComplete="off"
        className={`${className} naming`}
        aria-label="Group name"
        placeholder="Name"
        maxLength={60}
        autoFocus
        defaultValue={group.name}
        size={Math.max(4, group.name.length + 1)}
        onChange={(e) => {
          e.currentTarget.size = Math.max(4, e.currentTarget.value.length + 1);
        }}
        // The old name is picked, so typing replaces it, as in Chrome.
        onFocus={(e) => {
          e.currentTarget.select();
        }}
        onBlur={(e) => {
          onName(e.currentTarget.value.trim());
          onNamed();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== "Escape") return;
          // Kept here: blurring mid-key let Return reach the map, which added a box.
          e.preventDefault();
          e.stopPropagation();
          // Esc puts the old name back first: closing the field still blurs it, which saves.
          if (e.key === "Escape") e.currentTarget.value = group.name;
          onName(e.currentTarget.value.trim());
          onNamed();
        }}
      />
    );
  }
  const label = group.name || `${COLOR_NAMES[group.color]} group`;
  return (
    <button
      type="button"
      data-group={group.id}
      className={`${className}${group.folded ? " folded" : ""}${shift === null ? "" : " dragging"}`}
      style={shift === null ? undefined : { transform: `translateX(${String(shift)}px)` }}
      {...drag}
      aria-expanded={!group.folded}
      aria-label={`${label}, ${String(count)} ${count === 1 ? "tab" : "tabs"}`}
      title={group.folded ? "Show this group; drag to move it" : "Fold this group; drag to move it"}
      onClick={onToggle}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu();
      }}
    >
      {group.name}
      {group.folded ? <span className="group-count">{count}</span> : null}
    </button>
  );
}

/** The optional icon before a tab's name: a globe on a website, none on a doc. */
function TabIcon({ tab }: { tab: Tab }) {
  return iconOf(tab) === "web" ? (
    <span className="tab-icon" aria-hidden="true">
      <GlobeIcon />
    </span>
  ) : null;
}

/**
 * A pinned tab's mark: its name's first letter on a colour picked from the
 * name, so pins tell apart as Chrome's favicons do; an empty tab shows a doc.
 */
function PinMark({ tab }: { tab: Tab }) {
  if (!docOf(tab)) return <DocIcon />;
  const title = titleOf(tab);
  const letter = /[\p{L}\p{N}]/u.exec(title)?.[0]?.toUpperCase() ?? "•";
  let hash = 0;
  for (const ch of title) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  const color = GROUP_COLORS[hash % GROUP_COLORS.length] ?? "blue";
  return (
    <span className={`pin-mark group-${color}`} aria-hidden="true">
      {letter}
    </span>
  );
}
