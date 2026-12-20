/**
 * Tabs (task 2.15): each tab shows one doc at a time and keeps the docs it
 * has shown, so back and forward move within the tab. Which tabs are open is
 * remembered per folder, on this device, in the page's own storage.
 * Tabs move by dragging, pin to the left, and gather in named groups that fold.
 * Closed tabs can be reopened (⌘⇧T) where they were, with their group.
 */

import { SPACE_VIEWS, SPACE_VIEW_TITLES, isSpaceView, type SpaceView } from "./space-views.ts";
import { isWebLink, webTitle } from "./web-link.ts";
import type { MenuEntry } from "../../../shared/ipc-contract.ts";
import { SYSTEM_TAB } from "./system-levels.ts";

export type Tab = {
  id: string;
  history: string[];
  index: number;
  pinned?: boolean | undefined;
  group?: string | undefined;
};
export const GROUP_COLORS = ["blue", "green", "amber", "red", "slate"] as const;
export type GroupColor = (typeof GROUP_COLORS)[number];
export type Group = {
  id: string;
  name: string;
  color: GroupColor;
  folded: boolean;
  /** The chat whose agent opened this group's pages (`anur_web_open`): they join it, as in Claude in Chrome. */
  thread?: string | undefined;
  /** The name is still the chat's, so it follows the chat's; renaming the group by hand stops that. */
  auto?: boolean | undefined;
};
/** The chat an agent's page comes from: its id, which keeps its group, and its name for it. */
export type OpenedBy = { thread: string; name: string };
export type Tabs = {
  tabs: Tab[];
  active: string | null;
  groups: Group[];
  /**
   * A tab just opened from another, and that one: closing it straight away
   * goes back there, as in a browser. Switching to any tab forgets it.
   */
  opener?: { tab: string; from: string } | null | undefined;
  /** What was closed, the latest last, for ⌘⇧T; this session only. */
  closed?: Closed[] | undefined;
};
/** One close: every tab it took, each with where it stood, and the groups they were in. */
export type Closed = { tabs: { tab: Tab; at: number }[]; groups: Group[] };

export const noTabs: Tabs = { tabs: [], active: null, groups: [], opener: null };
const KEEP_CLOSED = 25;

let counter = 0;
const newId = (prefix = "t") => `${prefix}${String(Date.now())}-${String(++counter)}`;

export const groupOf = (t: Tabs, tab: Tab | null | undefined) =>
  tab?.group ? (t.groups.find((g) => g.id === tab.group) ?? null) : null;

/** Tabs on show: those in a folded group are hidden behind its name. */
export const isShown = (t: Tabs, tab: Tab) => !groupOf(t, tab)?.folded;

/**
 * Pins first, then each group's tabs together where its first tab was; a
 * pinned tab has no group, and a group with no tabs goes.
 */
export function tidy(t: Tabs): Tabs {
  const known = new Set(t.groups.map((g) => g.id));
  const all = t.tabs.map((tab) =>
    tab.pinned
      ? { ...tab, group: undefined }
      : tab.group && !known.has(tab.group)
        ? { ...tab, group: undefined }
        : tab,
  );
  const rest = all.filter((x) => !x.pinned);
  const ordered: Tab[] = all.filter((x) => x.pinned);
  const placed = new Set<string>();
  for (const tab of rest) {
    if (!tab.group) ordered.push(tab);
    else if (!placed.has(tab.group)) {
      placed.add(tab.group);
      ordered.push(...rest.filter((x) => x.group === tab.group));
    }
  }
  return { ...t, tabs: ordered, groups: t.groups.filter((g) => placed.has(g.id)) };
}

export const activeTab = (t: Tabs) => t.tabs.find((x) => x.id === t.active) ?? null;

/** The doc a tab shows, or null for a new, empty tab. */
export const docOf = (tab: Tab | null) => (tab ? (tab.history[tab.index] ?? null) : null);

export const currentDoc = (t: Tabs) => docOf(activeTab(t));

/** A tab's title: its doc's name, without the folder, ".md" or a drawing's ".excalidraw". */
export function titleOf(tab: Tab): string {
  const path = docOf(tab);
  if (!path) return "New tab";
  if (path === SYSTEM_TAB) return "Repos";
  if (isSpaceView(path)) return SPACE_VIEW_TITLES[path];
  if (path.startsWith("anur:task/")) return "Task";
  if (path === WEB_NEW) return "New tab";
  if (isWebLink(path)) return webTitle(path);
  return (path.split("/").pop() ?? path).replace(/(\.excalidraw)?(\.md)?$/i, "");
}

/** A web tab with no page yet, as New URL opens it: its address bar waits to be typed in. */
export const WEB_NEW = "anur:web-new";

/** The tab in front goes to `path` in place: an empty web tab's address, typed. */
export function replaceCurrent(t: Tabs, path: string): Tabs {
  const tab = activeTab(t);
  if (!tab || tab.index < 0) return newTab(t, path);
  const history = tab.history.map((p, i) => (i === tab.index ? path : p));
  return replaceTab(t, { ...tab, history });
}

/**
 * The icon a tab shows before its name, if any: only websites have one for now.
 * Pins keep their letter, which tells them apart.
 */
export type TabIconKind = "web";
export function iconOf(tab: Tab): TabIconKind | null {
  const path = docOf(tab);
  return path && (isWebLink(path) || path === WEB_NEW) ? "web" : null;
}

const replaceTab = (t: Tabs, tab: Tab): Tabs => ({
  ...t,
  tabs: t.tabs.map((x) => (x.id === tab.id ? tab : x)),
});

/** A new, empty tab after the active one, in its group, which it becomes. */
export function newTab(t: Tabs, path: string | null = null): Tabs {
  const current = activeTab(t);
  const group = current && !current.pinned && isShown(t, current) ? current.group : undefined;
  const tab: Tab = { id: newId(), history: path ? [path] : [], index: path ? 0 : -1, group };
  const at = t.tabs.findIndex((x) => x.id === t.active);
  const tabs = [...t.tabs.slice(0, at + 1), tab, ...t.tabs.slice(at + 1)];
  const opener = t.active ? { tab: tab.id, from: t.active } : null;
  return tidy({ ...t, tabs, active: tab.id, opener });
}

/**
 * Open `path`: in a new tab when asked, when there is none, or when the active
 * tab is pinned (it keeps its doc); otherwise in the active tab, where it
 * becomes the next step of the tab's history.
 */
export function open(t: Tabs, path: string, inNewTab = false): Tabs {
  const tab = activeTab(t);
  if (tab && docOf(tab) === path) return t;
  if (inNewTab || !tab || (tab.pinned && docOf(tab) !== null)) return newTab(t, path);
  const history = [...tab.history.slice(0, tab.index + 1), path];
  return replaceTab(t, { ...tab, history, index: history.length - 1 });
}

/**
 * An agent's page, in a new tab that leaves the one in front where it is: a run
 * never moves the person (threads.md). Its chat's pages share a group named for
 * the chat, in a colour of its own, made with its first page; a page already in
 * that group isn't opened twice. With no tab open, it is the one in front.
 */
export function openBehind(t: Tabs, path: string, by?: OpenedBy): Tabs {
  if (!by) {
    if (t.tabs.some((x) => docOf(x) === path)) return t;
    if (!t.active) return newTab(t, path);
    return { ...newTab(t, path), active: t.active, opener: null };
  }
  const name = by.name.trim().slice(0, 60);
  const named = (x: Tabs, id: string) => ({
    ...x,
    groups: x.groups.map((g) => (g.id === id && g.auto && name ? { ...g, name } : g)),
  });
  const own = t.groups.find((g) => g.thread === by.thread);
  if (own && t.tabs.some((x) => x.group === own.id && docOf(x) === path)) return named(t, own.id);
  const tab: Tab = { id: newId(), history: [path], index: 0 };
  // After the tab in front, past the end of its group, so no group is split.
  const front = activeTab(t);
  const after = front?.group
    ? t.tabs.map((x) => x.group).lastIndexOf(front.group)
    : t.tabs.findIndex((x) => x.id === t.active);
  const at = after < 0 ? t.tabs.length : after + 1;
  const placed = { ...t, tabs: [...t.tabs.slice(0, at), tab, ...t.tabs.slice(at)] };
  const keep = (x: Tabs): Tabs => ({ ...x, active: t.active ?? tab.id, opener: null });
  if (own) return keep(named(joinGroup(placed, tab.id, own.id), own.id));
  const made = newGroup(placed, tab.id);
  const group = made.group;
  return keep({
    ...made.tabs,
    groups: made.tabs.groups.map((g) =>
      g.id === group ? { ...g, name, thread: by.thread, auto: true } : g,
    ),
  });
}

/**
 * A chat started on a website's tab is about that page: the tab joins the chat's
 * group, as if its agent had opened it, so the agent can read and use it. A tab
 * already in another group, or pinned, stays where the person put it.
 */
export function handToChat(t: Tabs, id: string, by: OpenedBy): Tabs {
  const tab = t.tabs.find((x) => x.id === id);
  if (!tab || tab.pinned) return t;
  const own = t.groups.find((g) => g.thread === by.thread);
  if (tab.group) return t;
  if (own) return joinGroup(t, id, own.id);
  const made = newGroup(t, id);
  const group = made.group;
  if (!group) return t;
  const name = by.name.trim().slice(0, 60);
  return {
    ...made.tabs,
    active: t.active,
    groups: made.tabs.groups.map((g) =>
      g.id === group ? { ...g, name, thread: by.thread, auto: true } : g,
    ),
  };
}

/** The system tab: the one already open, else a new one. */
export function showSystem(t: Tabs): Tabs {
  const there = t.tabs.find((x) => docOf(x) === SYSTEM_TAB);
  return there ? select(t, there.id) : newTab(t, SYSTEM_TAB);
}

/**
 * A doc opened from outside Anur, as an anur:// link or a file from Finder: its
 * tab if one shows it, else the empty tab in front, else a new tab. As a browser
 * opens a link from another app, it never takes the place of what's in front.
 */
export function openFromOutside(t: Tabs, path: string): Tabs {
  const there = t.tabs.find((x) => docOf(x) === path);
  if (there) return select(t, there.id);
  const front = activeTab(t);
  return front && front.index < 0 ? open(t, path) : newTab(t, path);
}

/** One of the rail's space views: its tab if one is open, else a new one. */
export function showView(t: Tabs, path: SpaceView): Tabs {
  // One tab for the three: the rail switches it in place, as a sidebar does, never a new tab each.
  const there = t.tabs.find((x) => isSpaceView(docOf(x)));
  if (!there) return newTab(t, path);
  const shown = select(t, there.id);
  return docOf(there) === path ? shown : replaceCurrent(shown, path);
}

/** Show a tab; a folded group it is in unfolds. */
export function select(t: Tabs, id: string): Tabs {
  const tab = t.tabs.find((x) => x.id === id);
  if (!tab) return t;
  const groups = t.groups.map((g) =>
    g.id === tab.group && g.folded ? { ...g, folded: false } : g,
  );
  return { ...t, active: id, groups, opener: id === t.active ? t.opener : null };
}

/** A new tab at the end of a group, unfolding it. */
export function newTabInGroup(t: Tabs, group: string): Tabs {
  const last = [...t.tabs].reverse().find((x) => x.group === group);
  if (!last) return t;
  return newTab(select(t, last.id));
}

/** The shown tab nearest `at` (an index in t.tabs), looking right first. */
function nearestShown(t: Tabs, at: number, skip: (tab: Tab) => boolean): string | null {
  const ok = (x: Tab | undefined): x is Tab => x !== undefined && !skip(x) && isShown(t, x);
  const right = t.tabs.slice(at).find(ok);
  const left = t.tabs.slice(0, at).reverse().find(ok);
  return (right ?? left)?.id ?? null;
}

/**
 * Close tabs; if the active one goes, the tab it was opened from takes focus
 * when nothing else was shown since, else the nearest on show to its right,
 * else to its left.
 */
export function closeWhere(t: Tabs, gone: (tab: Tab) => boolean): Tabs {
  const at = t.tabs.findIndex((x) => x.id === t.active);
  const closing = at >= 0 && gone(t.tabs[at] as Tab);
  // Just opened from another tab, and closed before going anywhere else: back to that tab.
  const back =
    closing && t.opener?.tab === t.active
      ? t.tabs.find((x) => x.id === t.opener?.from && !gone(x) && isShown(t, x))
      : undefined;
  const active = closing ? (back?.id ?? nearestShown(t, at, gone)) : t.active;
  return tidy({
    ...t,
    tabs: t.tabs.filter((x) => !gone(x)),
    active,
    opener: closing ? null : t.opener,
  });
}

/** Close tabs as a person does: one entry ⌘⇧T can bring back. */
function closeRemembered(t: Tabs, gone: (tab: Tab) => boolean): Tabs {
  const tabs = t.tabs.flatMap((tab, at) => (gone(tab) ? [{ tab, at }] : []));
  if (tabs.length === 0) return t;
  const ids = new Set(tabs.map((x) => x.tab.group));
  const entry: Closed = { tabs, groups: t.groups.filter((g) => ids.has(g.id)) };
  return { ...closeWhere(t, gone), closed: [...(t.closed ?? []), entry].slice(-KEEP_CLOSED) };
}

/** Close a tab; focus goes as `closeWhere` says. */
export function close(t: Tabs, id: string): Tabs {
  return closeRemembered(t, (x) => x.id === id);
}

/** Close these tabs, as one step to reopen. */
export function closeMany(t: Tabs, ids: readonly string[]): Tabs {
  const set = new Set(ids);
  return closeRemembered(t, (x) => set.has(x.id));
}

/** Close every tab but this one and the pinned ones. */
export function closeOthers(t: Tabs, id: string): Tabs {
  return { ...closeRemembered(t, (x) => x.id !== id && !x.pinned), active: id };
}

/** Close the unpinned tabs to the right of this one. */
export function closeToRight(t: Tabs, id: string): Tabs {
  const at = t.tabs.findIndex((x) => x.id === id);
  if (at < 0) return t;
  const right = new Set(t.tabs.slice(at + 1).map((x) => x.id));
  return closeRemembered(t, (x) => right.has(x.id) && !x.pinned);
}

/** Close the unpinned tabs to the left of this one. */
export function closeToLeft(t: Tabs, id: string): Tabs {
  const at = t.tabs.findIndex((x) => x.id === id);
  if (at < 0) return t;
  const left = new Set(t.tabs.slice(0, at).map((x) => x.id));
  return closeRemembered(t, (x) => left.has(x.id) && !x.pinned);
}

/**
 * Bring back the last close: its tabs where they stood, pinned or in their
 * group (made again if it went), the last of them shown.
 */
export function reopen(t: Tabs): Tabs {
  const last = t.closed?.at(-1);
  if (!last) return t;
  const closed = t.closed?.slice(0, -1);
  const groups = [...t.groups, ...last.groups.filter((g) => !t.groups.some((x) => x.id === g.id))];
  const tabs = [...t.tabs];
  let shown = "";
  for (const { tab, at } of last.tabs) {
    const back = { ...tab, id: tabs.some((x) => x.id === tab.id) ? newId() : tab.id };
    tabs.splice(Math.min(at, tabs.length), 0, back);
    shown = back.id;
  }
  return select(tidy({ ...t, tabs, groups, closed }), shown);
}

/** ⌘1 to ⌘8: that tab on show; ⌘9: the last, as in Chrome. */
export function goTo(t: Tabs, n: number): Tabs {
  const shown = t.tabs.filter((x) => isShown(t, x));
  const tab = n >= 9 ? shown.at(-1) : shown[n - 1];
  return tab ? select(t, tab.id) : t;
}

/** The same doc, with its back and forward, in a new tab just after this one. */
export function duplicate(t: Tabs, id: string): Tabs {
  const at = t.tabs.findIndex((x) => x.id === id);
  const tab = t.tabs[at];
  if (!tab) return t;
  const copy: Tab = { ...tab, id: newId(), history: [...tab.history] };
  return select(
    tidy({ ...t, tabs: [...t.tabs.slice(0, at + 1), copy, ...t.tabs.slice(at + 1)] }),
    copy.id,
  );
}

/**
 * Move a tab to just before `before`, or to the end of its zone (pins or the
 * rest) when null. `over` is the group under the dragged tab when dropped:
 * it joins that group, and null means no group. Without it, a drop between
 * two tabs of one group joins it. A group's only tab takes the group along.
 */
export function move(
  t: Tabs,
  id: string,
  before: string | null,
  over?: string | null,
  /** Dropped among the pins (true) or past them (false): it pins or unpins, as in Chrome. */
  pin?: boolean,
): Tabs {
  const found = t.tabs.find((x) => x.id === id);
  if (!found || before === id) return t;
  const tab =
    pin === undefined || pin === Boolean(found.pinned)
      ? found
      : { ...found, pinned: pin || undefined, group: pin ? undefined : found.group };
  const rest = t.tabs.filter((x) => x.id !== id);
  const zoneEnd = tab.pinned ? rest.filter((x) => x.pinned).length : rest.length;
  const target = before === null ? -1 : rest.findIndex((x) => x.id === before);
  const firstUnpinned = rest.filter((x) => x.pinned).length;
  let at = target < 0 ? zoneEnd : target;
  at = tab.pinned ? Math.min(at, firstUnpinned) : Math.max(at, firstUnpinned);
  let group = tab.group;
  if (!tab.pinned) {
    const left = rest[at - 1]?.pinned ? undefined : rest[at - 1]?.group;
    const right = rest[at]?.group;
    const alone = Boolean(tab.group) && !rest.some((x) => x.group === tab.group);
    if (over && t.groups.some((g) => g.id === over)) group = over;
    else if (alone) group = tab.group;
    else if (over === null) group = undefined;
    else if (left && left === right) group = left;
    else if (group !== left && group !== right) group = undefined;
  }
  rest.splice(at, 0, { ...tab, group });
  return tidy({ ...t, tabs: rest });
}

/** Pin a tab to the left end, or unpin it to just after the pins. */
export function setPinned(t: Tabs, id: string, pinned: boolean): Tabs {
  const tab = t.tabs.find((x) => x.id === id);
  if (!tab || Boolean(tab.pinned) === pinned) return t;
  const rest = t.tabs.filter((x) => x.id !== id);
  const pins = rest.filter((x) => x.pinned).length;
  rest.splice(pins, 0, { ...tab, pinned: pinned || undefined, group: undefined });
  return tidy({ ...t, tabs: rest });
}

/** Move a whole group, dragged by its name, to just before `before` (null: the end). */
export function moveGroup(t: Tabs, group: string, before: string | null): Tabs {
  const members = t.tabs.filter((x) => x.group === group);
  if (members.length === 0 || members.some((x) => x.id === before)) return t;
  const rest = t.tabs.filter((x) => x.group !== group);
  const pins = rest.filter((x) => x.pinned).length;
  let at = before === null ? rest.length : rest.findIndex((x) => x.id === before);
  if (at < 0) at = rest.length;
  at = Math.max(at, pins);
  // Never inside another group: past its end.
  const inside = rest[at]?.group;
  while (inside && rest[at - 1]?.group === inside && rest[at]?.group === inside) at++;
  rest.splice(at, 0, ...members);
  return tidy({ ...t, tabs: rest });
}

/** Pin or unpin several tabs, keeping their order. */
export function setPinnedMany(t: Tabs, ids: readonly string[], pinned: boolean): Tabs {
  const ordered = t.tabs.filter((x) => ids.includes(x.id)).map((x) => x.id);
  return (pinned ? ordered : ordered.reverse()).reduce((acc, id) => setPinned(acc, id, pinned), t);
}

/** Put several tabs in one new group, in their order; pinned ones stay pinned. */
export function newGroupOf(t: Tabs, ids: readonly string[]): { tabs: Tabs; group: string | null } {
  const ordered = t.tabs.filter((x) => ids.includes(x.id) && !x.pinned).map((x) => x.id);
  const [first, ...rest] = ordered;
  if (!first) return { tabs: t, group: null };
  const made = newGroup(t, first);
  const group = made.group;
  if (!group) return made;
  return { tabs: rest.reduce((acc, id) => joinGroup(acc, id, group), made.tabs), group };
}

/** Add several tabs to the end of a group, in their order. */
export function joinGroupMany(t: Tabs, ids: readonly string[], group: string): Tabs {
  const ordered = t.tabs.filter((x) => ids.includes(x.id)).map((x) => x.id);
  return ordered.reduce((acc, id) => joinGroup(acc, id, group), t);
}

/** Put a tab in a new group with the next free colour; returns the group's id too. */
export function newGroup(t: Tabs, id: string): { tabs: Tabs; group: string | null } {
  const tab = t.tabs.find((x) => x.id === id);
  if (!tab || tab.pinned) return { tabs: t, group: null };
  const used = new Set(t.groups.map((g) => g.color));
  const color = GROUP_COLORS.find((c) => !used.has(c)) ?? GROUP_COLORS[t.groups.length % 5];
  const group: Group = { id: newId("g"), name: "", color: color ?? "blue", folded: false };
  // Leaving an old group in the middle moves the tab out after it.
  const left = leaveGroup(t, id);
  const tabs = left.tabs.map((x) => (x.id === id ? { ...x, group: group.id } : x));
  return { tabs: tidy({ ...left, tabs, groups: [...left.groups, group] }), group: group.id };
}

/** Add a tab to the end of a group. */
export function joinGroup(t: Tabs, id: string, group: string): Tabs {
  const tab = t.tabs.find((x) => x.id === id);
  if (!tab || tab.pinned || !t.groups.some((g) => g.id === group)) return t;
  const rest = t.tabs.filter((x) => x.id !== id);
  const last = rest.map((x) => x.group).lastIndexOf(group);
  rest.splice(last + 1, 0, { ...tab, group });
  return tidy({ ...t, tabs: rest });
}

/** Take a tab out of its group, to just after it. */
export function leaveGroup(t: Tabs, id: string): Tabs {
  const tab = t.tabs.find((x) => x.id === id);
  if (!tab?.group) return t;
  const rest = t.tabs.filter((x) => x.id !== id);
  const last = rest.map((x) => x.group).lastIndexOf(tab.group);
  rest.splice(last < 0 ? t.tabs.indexOf(tab) : last + 1, 0, { ...tab, group: undefined });
  return tidy({ ...t, tabs: rest });
}

export function updateGroup(
  t: Tabs,
  group: string,
  change: Partial<Pick<Group, "name" | "color">>,
): Tabs {
  // A name typed by the person is theirs: the chat's no longer replaces it.
  const own = change.name === undefined ? {} : { auto: undefined };
  return {
    ...t,
    groups: t.groups.map((g) => (g.id === group ? { ...g, ...change, ...own } : g)),
  };
}

/** Fold or unfold a group; folding the active tab's group moves focus out of it. */
export function foldGroup(t: Tabs, group: string, folded: boolean): Tabs {
  const next = { ...t, groups: t.groups.map((g) => (g.id === group ? { ...g, folded } : g)) };
  const tab = activeTab(t);
  if (!folded || tab?.group !== group) return next;
  const end = t.tabs.map((x) => x.group).lastIndexOf(group);
  return { ...next, active: nearestShown(next, end + 1, () => false) ?? t.active };
}

/** Its tabs stay where they are, no longer grouped. */
export function ungroup(t: Tabs, group: string): Tabs {
  return tidy({
    ...t,
    tabs: t.tabs.map((x) => (x.group === group ? { ...x, group: undefined } : x)),
  });
}

export function closeGroup(t: Tabs, group: string): Tabs {
  return closeRemembered(t, (x) => x.group === group);
}

/** The ⌄ list: pins, then each group's tabs under its name, the active one checked. */
export function listItems(t: Tabs): MenuEntry[] {
  const items: MenuEntry[] = [];
  t.tabs.forEach((tab, i) => {
    const prev = t.tabs[i - 1];
    if (prev && (prev.pinned !== tab.pinned || prev.group !== tab.group)) {
      items.push({ separator: true });
    }
    const group = groupOf(t, tab);
    if (group && prev?.group !== tab.group) {
      items.push({ id: `group:${group.id}`, label: group.name || "Unnamed group", enabled: false });
    }
    items.push({ id: tab.id, label: titleOf(tab), checked: tab.id === t.active });
  });
  return items;
}

export const canGoBack = (t: Tabs) => (activeTab(t)?.index ?? 0) > 0;
export const canGoForward = (t: Tabs) => {
  const tab = activeTab(t);
  return tab ? tab.index < tab.history.length - 1 : false;
};

export function back(t: Tabs): Tabs {
  const tab = activeTab(t);
  return tab && canGoBack(t) ? replaceTab(t, { ...tab, index: tab.index - 1 }) : t;
}

export function forward(t: Tabs): Tabs {
  const tab = activeTab(t);
  return tab && canGoForward(t) ? replaceTab(t, { ...tab, index: tab.index + 1 }) : t;
}

/**
 * Back or forward in a new tab, as Chrome's arrows do on a ⌘-click or a middle-click: a copy of
 * the tab with its whole history, one step along, right after it and in its group, never pinned.
 * The tab in front stays in front unless `front` (⌘⇧-click).
 */
export function stepInNewTab(t: Tabs, step: 1 | -1, front = false): Tabs {
  const tab = activeTab(t);
  const index = (tab?.index ?? -1) + step;
  if (!tab || index < 0 || index >= tab.history.length) return t;
  const copy: Tab = { id: newId(), history: [...tab.history], index, group: tab.group };
  const at = t.tabs.findIndex((x) => x.id === tab.id);
  const tabs = tidy({ ...t, tabs: [...t.tabs.slice(0, at + 1), copy, ...t.tabs.slice(at + 1)] });
  return front ? select(tabs, copy.id) : { ...tabs, active: tab.id, opener: null };
}

/** Move to the next or previous tab on show, wrapping round. */
export function cycle(t: Tabs, step: 1 | -1): Tabs {
  const shown = t.tabs.filter((x) => isShown(t, x) || x.id === t.active);
  if (shown.length === 0) return t;
  const at = Math.max(
    0,
    shown.findIndex((x) => x.id === t.active),
  );
  const next = shown[(at + step + shown.length) % shown.length];
  return next ? { ...t, active: next.id } : t;
}

/** Docs renamed or moved in the files panel: every tab's history follows them. */
export function renamePaths(t: Tabs, moves: readonly { from: string; to: string }[]): Tabs {
  if (moves.length === 0) return t;
  const map = new Map(moves.map((m) => [m.from, m.to]));
  return {
    ...t,
    tabs: t.tabs.map((tab) => ({ ...tab, history: tab.history.map((p) => map.get(p) ?? p) })),
  };
}

/**
 * Keep only docs the folder still has: a tab's history drops the rest, and a
 * tab whose own doc is gone closes.
 */
export function prune(t: Tabs, docs: readonly string[]): Tabs {
  // The system tab, task tabs and websites are no files, and stay.
  const has = new Set([
    ...docs,
    SYSTEM_TAB,
    ...SPACE_VIEWS,
    ...t.tabs
      .flatMap((x) => x.history)
      .filter((p) => p.startsWith("anur:task/") || isWebLink(p) || p === WEB_NEW),
  ]);
  let result = t;
  for (const tab of t.tabs) {
    const current = docOf(tab);
    if (current !== null && !has.has(current)) {
      // Its doc is gone, so there is nothing to reopen.
      result = closeWhere(result, (x) => x.id === tab.id);
      continue;
    }
    const before = tab.history.slice(0, tab.index).filter((p) => has.has(p));
    const after = tab.history.slice(tab.index + 1).filter((p) => has.has(p));
    const history = current === null ? [] : [...before, current, ...after];
    const pruned = { ...tab, history, index: current === null ? -1 : before.length };
    if (pruned.history.length !== tab.history.length) result = replaceTab(result, pruned);
  }
  return result;
}

const KEY = (folder: string) => `anur.tabs:${folder}`;

export function loadTabs(
  storage: Pick<Storage, "getItem"> | undefined,
  folder: string,
  docs: readonly string[],
): Tabs {
  try {
    const raw = storage?.getItem(KEY(folder));
    if (!raw) return noTabs;
    const parsed = JSON.parse(raw) as { tabs?: unknown; active?: unknown; groups?: unknown };
    const tabs = Array.isArray(parsed.tabs)
      ? parsed.tabs.flatMap((x: unknown): Tab[] => {
          const tab = x as Partial<Tab>;
          if (typeof tab.id !== "string" || !Array.isArray(tab.history)) return [];
          const history = tab.history.filter((p): p is string => typeof p === "string");
          const index = typeof tab.index === "number" ? tab.index : history.length - 1;
          return [
            {
              id: tab.id,
              history,
              index: Math.min(index, history.length - 1),
              pinned: tab.pinned === true || undefined,
              group: typeof tab.group === "string" ? tab.group : undefined,
            },
          ];
        })
      : [];
    const groups = Array.isArray(parsed.groups)
      ? parsed.groups.flatMap((x: unknown): Group[] => {
          const g = x as Partial<Group>;
          if (typeof g.id !== "string") return [];
          const color = GROUP_COLORS.find((c) => c === g.color) ?? "blue";
          const name = typeof g.name === "string" ? g.name.slice(0, 60) : "";
          const thread = typeof g.thread === "string" ? g.thread : undefined;
          return [
            {
              id: g.id,
              name,
              color,
              folded: g.folded === true,
              thread,
              auto: g.auto === true || undefined,
            },
          ];
        })
      : [];
    const tidied = tidy({ tabs, active: null, groups });
    const wanted = tidied.tabs.find((x) => x.id === parsed.active);
    const active =
      wanted && isShown(tidied, wanted)
        ? wanted.id
        : (tidied.tabs.find((x) => isShown(tidied, x))?.id ?? null);
    return prune({ ...tidied, active }, docs);
  } catch {
    return noTabs;
  }
}

export function saveTabs(storage: Pick<Storage, "setItem"> | undefined, folder: string, t: Tabs) {
  try {
    // Each tab keeps its last 50 steps, so remembered history stays small.
    const tabs = t.tabs.map((tab) => {
      const drop = Math.max(0, tab.history.length - 50);
      return { ...tab, history: tab.history.slice(drop), index: tab.index - drop };
    });
    storage?.setItem(KEY(folder), JSON.stringify({ tabs, active: t.active, groups: t.groups }));
  } catch {
    // Storage blocked or full: the tabs just aren't remembered.
  }
}
