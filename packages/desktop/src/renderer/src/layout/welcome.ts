/**
 * A person's first time (30.51), once on this Mac, as the tour is. Every
 * blank tab asks "What's on your mind?"; the first time it also stands in for
 * a folder's latest doc and says /anur map. It lasts until they send, map by
 * hand or open a doc; someone who used Anur before has had theirs.
 */
type Store = Pick<Storage, "getItem" | "setItem" | "key" | "length">;

const KEY = "anur.welcome";
/** What's only written once a doc has been opened. */
const USED = ["anur.recent:", "anur.docPlaces:"];

/** Whether the welcome is still to come; settled the first time it's asked. */
export function welcomeWaits(storage: Store | undefined): boolean {
  if (!storage) return false;
  try {
    const said = storage.getItem(KEY);
    if (said) return said === "waiting";
    let used = false;
    for (let i = 0; i < storage.length && !used; i++) {
      const key = storage.key(i) ?? "";
      used = USED.some((p) => key.startsWith(p)) && storage.getItem(key) !== "[]";
    }
    storage.setItem(KEY, used ? "done" : "waiting");
    return !used;
  } catch {
    // Storage blocked: nothing could say it was seen, so it would come back every time.
    return false;
  }
}

/** They sent something or opened a doc: it doesn't come back. */
export function welcomeDone(storage: Store | undefined): void {
  try {
    storage?.setItem(KEY, "done");
  } catch {
    // Storage blocked: it wasn't showing.
  }
}
