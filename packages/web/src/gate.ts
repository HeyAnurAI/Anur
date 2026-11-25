/**
 * Who gets into the map on the web. The page opens only with a link made for one person: they
 * join the waitlist here, a founder approves them, and the email they get carries the link.
 * The link is kept in this browser and asked about on every load, so one taken back stops working.
 *
 * The check runs in the page, so it keeps out people without a link, not someone who reads the
 * page's code: the map holds nothing of ours to guard, only who we let try it.
 */
import type { WaitlistService } from "@anur/services";

/** The link this browser was let in with, and whether the server has ever said yes to it. */
export type Kept = { token: string; checked: boolean };

export type KeptStore = {
  load(): Kept | null;
  save(kept: Kept | null): void;
};

export type Gate =
  /** Let in. */
  | { kind: "open" }
  /** Not let in: `ended` when a link they held no longer works. */
  | { kind: "waitlist"; ended: boolean }
  /** A link that has never been checked, and no answer about it. */
  | { kind: "unreachable" };

const KEY = "anur.invite";

/** The token in an approval's link, `#invite=<token>`. */
export function inviteIn(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("invite");
  return token && token.length <= 1024 && /^[\w-]+\.[\w-]+$/.test(token) ? token : null;
}

/** A page served from this Mac, for developing: nobody to keep out. */
export const servedLocally = (hostname: string) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(hostname);

export const keptInBrowser: KeptStore = {
  load() {
    try {
      const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Kept> | null;
      return kept && typeof kept.token === "string"
        ? { token: kept.token, checked: kept.checked === true }
        : null;
    } catch {
      return null;
    }
  },
  save(kept) {
    try {
      if (kept) localStorage.setItem(KEY, JSON.stringify(kept));
      else localStorage.removeItem(KEY);
    } catch {
      // A private window may refuse storage: the link then lets in for this load only.
    }
  },
};

export async function checkGate(on: {
  hostname: string;
  hash: string;
  store: KeptStore;
  waitlist: Pick<WaitlistService, "checkLink">;
  /** Takes the link out of the address, so it isn't copied or kept in history. */
  clearAddress: () => void;
}): Promise<Gate> {
  if (servedLocally(on.hostname)) return { kind: "open" };
  const arrived = inviteIn(on.hash);
  if (arrived) on.clearAddress();
  const kept = arrived ? { token: arrived, checked: false } : on.store.load();
  if (!kept) return { kind: "waitlist", ended: false };
  if (arrived) on.store.save(kept);
  const answer = await on.waitlist.checkLink({ token: kept.token });
  switch (answer.kind) {
    case "allowed":
      if (!kept.checked) on.store.save({ ...kept, checked: true });
      return { kind: "open" };
    case "refused":
      on.store.save(null);
      return { kind: "waitlist", ended: true };
    case "failed":
      // Our API being down must not lock out someone already let in; the map itself needs no server.
      return kept.checked ? { kind: "open" } : { kind: "unreachable" };
  }
}
