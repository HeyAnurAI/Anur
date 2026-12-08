/**
 * What Delete does on the map: the one rule, for the Delete key and the menu's
 * Delete, on the Mac app and the web map alike (decided 2026-12-07).
 *
 * Solid boxes are the doc: Delete removes the picked ones with all under them.
 * Pale ones are suggestions: Delete drops the picked one, as its Drop does, and
 * it's gone from the map. A chat's label (a /plan, a /deeper, any chat): Delete
 * closes the chat, its open suggestions going with it; it stays in the box's
 * chats. Kept suggestions are the doc's and stay. Every one comes back with ⌘Z;
 * nothing Delete does on the map is for good (that's the chat's own bin).
 *
 * Delete acts on what shows as picked, never on a box picked before it. Each
 * kind's Delete is its row of KINDS (map-kinds.ts); add a kind there, not here.
 *
 * Several picked together, of any kinds (2026-12-08): each gets its own kind's
 * Delete, as one step. What Delete can act on is what a selection box picks.
 */
import type { Box } from "./map-boxes.ts";
import { KINDS, kindOf } from "./map-kinds.ts";
import { branches, tops } from "./map-group.ts";
import type { ThreadView } from "../../../shared/ipc-contract.ts";

export type DeleteAct =
  /** These sections go, each with all under it. */
  | { kind: "remove"; boxes: Box[] }
  /** This suggestion is dropped, as its Drop does. */
  | { kind: "drop"; box: Box }
  /** This chat closes, out of the map. */
  | { kind: "close"; thread: ThreadView }
  /** Picked together: these sections go, these suggestions drop, these chats close. */
  | { kind: "many"; boxes: Box[]; drops: Box[]; chats: ThreadView[]; why?: string }
  /** Nothing to delete; `why` when the person should hear it. */
  | { kind: "none"; why?: string };

/** Whether Delete has something to do to this box: what a selection box picks. Never the title. */
export function deletable(b: Box): boolean {
  switch (KINDS[kindOf(b)].delete) {
    case "remove":
      return b.parent !== null;
    case "drop":
      return b.kind === "option" ? !!b.thread && !!b.option && !b.skipped : !!b.thread;
    case "close":
      return !!b.thread;
    default:
      return false;
  }
}

const BUSY = "This chat is still working: stop it, then delete it.";

/**
 * What Delete does, given the boxes on the map, the things picked together
 * (`group`), and the one thing shown as picked (`picked`).
 */
export function deleteAct(
  laid: readonly Box[],
  group: ReadonlySet<string>,
  picked: Box | null,
): DeleteAct {
  if (group.size > 1) {
    const boxes = tops(laid, group);
    // What hangs off a section that goes, goes with it.
    const going = branches(
      laid,
      boxes.map((b) => b.id),
    );
    const rest = laid.filter(
      (b) => group.has(b.id) && b.kind !== "section" && !going.has(b.id) && deletable(b),
    );
    const labels = rest.filter((b) => KINDS[kindOf(b)].delete === "close");
    // A chat still working stays, and the person hears why.
    const busy = labels.some((b) => b.thread?.busy);
    const chats = new Map<string, ThreadView>();
    for (const b of labels) if (b.thread && !b.thread.busy) chats.set(b.thread.id, b.thread);
    // A closing chat takes its open suggestions with it.
    const drops = rest.filter(
      (b) => KINDS[kindOf(b)].delete === "drop" && !(b.thread && chats.has(b.thread.id)),
    );
    const why = busy ? { why: BUSY } : {};
    if (drops.length + chats.size === 0)
      return boxes.length > 0 ? { kind: "remove", boxes } : { kind: "none", ...why };
    return { kind: "many", boxes, drops, chats: [...chats.values()], ...why };
  }
  if (!picked || !deletable(picked)) return { kind: "none" };
  switch (KINDS[kindOf(picked)].delete) {
    case "remove":
      return { kind: "remove", boxes: [picked] };
    case "drop":
      return { kind: "drop", box: picked };
    case "close":
      if (!picked.thread) return { kind: "none" };
      if (picked.thread.busy) return { kind: "none", why: BUSY };
      return { kind: "close", thread: picked.thread };
    default:
      return { kind: "none" };
  }
}

/**
 * The suggestion to pick once `gone` is kept or dropped: the one below it among
 * its own, else the one above, else none. So going down a plan's list, Keep or
 * Drop or Delete, stays in the list, as deleting sections does.
 */
export function nextSuggestion(laid: readonly Box[], gone: Box): Box | null {
  const beside = laid.filter(
    (b) => b.id !== gone.id && b.parent === gone.parent && b.kind === gone.kind && !b.fold,
  );
  const below = beside.filter((b) => b.y > gone.y).sort((a, b) => a.y - b.y)[0];
  const above = beside.filter((b) => b.y < gone.y).sort((a, b) => b.y - a.y)[0];
  return below ?? above ?? null;
}
