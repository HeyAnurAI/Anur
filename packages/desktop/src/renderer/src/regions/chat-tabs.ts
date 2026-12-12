/**
 * The right panel's tabs: several chats open at once, one in front (Mock - Right
 * Panel Tabs). A tab holds a chat, or none: the box's chats with a box to start one,
 * as the panel showed before tabs. A tab is a view: closing it never stops its chat.
 * Kept per doc on this Mac, as the one open chat was.
 */
export type ChatTabs = {
  /** Each tab's chat, or null for the box's chats; never two nulls, never one chat twice. */
  tabs: (string | null)[];
  front: number;
};

export const NO_TABS: ChatTabs = { tabs: [null], front: 0 };

/** The chat in front, or null for the box's chats. */
export const frontChat = (s: ChatTabs): string | null => s.tabs[s.front] ?? null;

/** Whether the strip shows: once any tab holds a chat. One tab of the box's chats is the panel as it was. */
export const stripShown = (s: ChatTabs) => s.tabs.some((t) => t !== null);

/** One null tab at most, `keep` winning; front follows the tab it was on. */
function oneEmpty(tabs: (string | null)[], front: number, keep: number): ChatTabs {
  const empty = tabs[keep] === null ? keep : tabs.indexOf(null);
  const kept = tabs.flatMap((t, i) => (t === null && i !== empty ? [] : [i]));
  if (kept.length === 0) return NO_TABS;
  // A dropped empty front tab hands the front to the one kept.
  const f = kept.indexOf(tabs[front] === null ? empty : front);
  return { tabs: kept.map((i) => tabs[i] ?? null), front: Math.max(0, f) };
}

/**
 * A chat clicked, as before tabs: in this tab. One already in a tab comes to the front
 * there instead, so a chat is never in two; an empty tab left for it goes.
 */
export function openHere(s: ChatTabs, id: string): ChatTabs {
  const at = s.tabs.indexOf(id);
  if (at === s.front) return s;
  if (at >= 0) {
    if (s.tabs[s.front] === null && s.tabs.length > 1) return close({ ...s, front: at }, s.front);
    return { ...s, front: at };
  }
  const tabs = [...s.tabs];
  tabs[s.front] = id;
  return { tabs, front: s.front };
}

/** ← in a chat: this tab goes back to the box's chats; another tab of them goes. */
export function back(s: ChatTabs): ChatTabs {
  if (s.tabs[s.front] === null) return s;
  const tabs = [...s.tabs];
  tabs[s.front] = null;
  return oneEmpty(tabs, s.front, s.front);
}

/** ⌘-click, a Run: a tab at the end, in the order they were opened, the front staying put. */
export function openBehind(s: ChatTabs, id: string): ChatTabs {
  if (s.tabs.includes(id)) return s;
  return { tabs: [...s.tabs, id], front: s.front };
}

/**
 * New chat, the + in the strip: a tab in front. With no chat, it's the box's chats with
 * the box to type in, reusing the one tab of them there may be; an empty front tab is filled.
 */
export function openNew(s: ChatTabs, id: string | null = null): ChatTabs {
  if (id === null) {
    const empty = s.tabs.indexOf(null);
    if (empty >= 0) return { ...s, front: empty };
    const tabs = [...s.tabs];
    tabs.splice(s.front + 1, 0, null);
    return { tabs, front: s.front + 1 };
  }
  const at = s.tabs.indexOf(id);
  if (at >= 0) return { ...s, front: at };
  if (s.tabs[s.front] === null) return openHere(s, id);
  const tabs = [...s.tabs];
  tabs.splice(s.front + 1, 0, id);
  return { tabs, front: s.front + 1 };
}

/** × on a tab: it goes; the front moves to the tab after it, else the one before. */
export function close(s: ChatTabs, i: number): ChatTabs {
  if (i < 0 || i >= s.tabs.length) return s;
  const tabs = s.tabs.filter((_, j) => j !== i);
  if (tabs.length === 0) return NO_TABS;
  const front = i < s.front ? s.front - 1 : i === s.front ? Math.min(i, tabs.length - 1) : s.front;
  return { tabs, front };
}

/** A chat gone (deleted, or never started): its tab goes. */
export function forget(s: ChatTabs, id: string): ChatTabs {
  const at = s.tabs.indexOf(id);
  return at < 0 ? s : close(s, at);
}

/** A chat that became another (a placeholder its real id, a plan's next step), in its tab. */
export function swap(s: ChatTabs, from: string, to: string | null): ChatTabs {
  const at = s.tabs.indexOf(from);
  if (at < 0) return s;
  if (to !== null && s.tabs.includes(to)) return close(s, at);
  const tabs = [...s.tabs];
  tabs[at] = to;
  return to === null ? oneEmpty(tabs, s.front, at) : { tabs, front: s.front };
}

/** ⌘⇧] and ⌘⇧[: the next or previous tab, round the ends. */
export function cycle(s: ChatTabs, by: 1 | -1): ChatTabs {
  const n = s.tabs.length;
  return n < 2 ? s : { ...s, front: (s.front + by + n) % n };
}

/** Tabs whose chat isn't here any more (deleted while closed): gone, starting ones kept. */
export function prune(s: ChatTabs, has: (id: string) => boolean): ChatTabs {
  let out = s;
  for (const t of s.tabs) if (t !== null && !has(t)) out = forget(out, t);
  return out;
}

/** The narrowest a tab gets before the rest go behind the chevron: its mark and a few letters. */
export const TAB_MIN = 80;

/**
 * Which tabs show in a strip `room` px wide, by each one's width, in order; the rest go in
 * the list behind the chevron, `more` px wide. Tabs shrink to `min` first, as a browser's
 * do. The tab in front always shows, in the last place if it would be behind the chevron.
 */
export function fitTabs(
  widths: readonly number[],
  room: number,
  front: number,
  more: number,
  min = TAB_MIN,
  /** The space between two tabs. */
  gap = 0,
): number[] {
  const all = widths.map((_, i) => i);
  const sum = (ix: number[]) => ix.reduce((a, i) => a + Math.min(widths[i] ?? 0, min) + gap, 0);
  if (sum(all) <= room) return all;
  const shown: number[] = [];
  for (const i of all) {
    if (sum([...shown, i]) > room - more) break;
    shown.push(i);
  }
  if (front >= 0 && front < widths.length && !shown.includes(front)) {
    while (shown.length > 0 && sum([...shown, front]) > room - more) shown.pop();
    shown.push(front);
  }
  return shown;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const KEY = "anur.chat-tabs:";
/** Before tabs: the one chat open on each doc. */
const OPEN = "anur.open-thread:";

/** A doc's tabs as left, or its one open chat from before tabs. */
export function loadTabs(store: Store, doc: string): ChatTabs {
  try {
    const raw = store.getItem(KEY + doc);
    if (raw) {
      const v = JSON.parse(raw) as Partial<ChatTabs>;
      if (
        Array.isArray(v.tabs) &&
        v.tabs.length > 0 &&
        v.tabs.every((t) => t === null || typeof t === "string") &&
        typeof v.front === "number"
      ) {
        const tabs = v.tabs.filter((t, i) => t === null || v.tabs?.indexOf(t) === i);
        const front = Math.max(0, Math.min(Math.trunc(v.front), tabs.length - 1));
        return oneEmpty(tabs, front, front);
      }
    }
    const one = store.getItem(OPEN + doc);
    return one ? { tabs: [one], front: 0 } : NO_TABS;
  } catch {
    return NO_TABS;
  }
}

/** Kept as they are, chats still starting left out; the panel as it was keeps nothing. */
export function saveTabs(store: Store, doc: string, s: ChatTabs) {
  let kept = s;
  for (const t of s.tabs) if (t?.startsWith("starting:")) kept = swap(kept, t, null);
  try {
    store.removeItem(OPEN + doc);
    if (!stripShown(kept)) store.removeItem(KEY + doc);
    else store.setItem(KEY + doc, JSON.stringify(kept));
  } catch {
    // Storage full or blocked: it's only a convenience.
  }
}
