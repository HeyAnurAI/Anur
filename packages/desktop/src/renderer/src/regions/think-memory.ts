/**
 * What Think keeps on this Mac across a restart: the thread open on each doc,
 * and what was typed and not yet sent, so an update's restart loses neither.
 */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const OPEN = "anur.open-thread:";
const DRAFT = "anur.draft:";
const TRAIL = "anur.trail:";
/** How many opened threads are remembered per doc. */
export const TRAIL_KEPT = 6;

const read = (s: Store, key: string): string | null => {
  try {
    return s.getItem(key);
  } catch {
    return null;
  }
};
const write = (s: Store, key: string, value: string | null) => {
  try {
    if (value) s.setItem(key, value);
    else s.removeItem(key);
  } catch {
    // Storage full or blocked: it's only a convenience.
  }
};

export const loadOpenThread = (s: Store, doc: string) => read(s, OPEN + doc);
export const saveOpenThread = (s: Store, doc: string, thread: string | null) => {
  write(s, OPEN + doc, thread);
};

/** The threads opened on a doc, the latest first (Think's "You were in"). */
export function loadTrail(s: Store, key: string): string[] {
  try {
    const v: unknown = JSON.parse(read(s, TRAIL + key) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
/** `thread` opened now: first in the trail, once, the oldest dropped past TRAIL_KEPT. */
export function pushTrail(s: Store, key: string, thread: string): string[] {
  const next = [thread, ...loadTrail(s, key).filter((t) => t !== thread)].slice(0, TRAIL_KEPT);
  write(s, TRAIL + key, JSON.stringify(next));
  return next;
}

export const loadDraft = (s: Store, key: string) => read(s, DRAFT + key) ?? "";
/** Blank text clears it: a sent message leaves no draft behind. */
export const saveDraft = (s: Store, key: string, text: string) => {
  write(s, DRAFT + key, text.trim() ? text : null);
};

/** Whether anything typed is waiting unsent, in any composer this window has. */
export function anyDraft(s: Pick<Storage, "length" | "key" | "getItem">): boolean {
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(DRAFT) && s.getItem(k)?.trim()) return true;
    }
  } catch {
    return true;
  }
  return false;
}
