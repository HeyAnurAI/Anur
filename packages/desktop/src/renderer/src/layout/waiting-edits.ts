/**
 * Which of a doc's proposed edits wait on the person, for every view that offers them:
 * the map's lines, the chat's rows, a box's "needs you". An edit from a chat whose edits
 * land as they come (Auto, accept edits) is put in by the open page itself within a
 * moment; offering it meanwhile showed a choice for a second that went by itself
 * (2026-12-08). It is held back for that moment; one still there after it didn't land,
 * as when it clashed with typing, and is offered as any other.
 */
export const LAND_GRACE_MS = 3000;

type Edit = { lands?: boolean | undefined; at?: string | undefined };

export function waitingEdits<T extends Edit>(
  edits: readonly T[],
  now = Date.now(),
): { shown: T[]; recheckIn: number | null } {
  let recheckIn: number | null = null;
  const shown = edits.filter((e) => {
    if (!e.lands || !e.at) return true;
    const left = LAND_GRACE_MS - (now - Date.parse(e.at));
    if (left <= 0) return true;
    recheckIn = Math.min(recheckIn ?? left, left);
    return false;
  });
  return { shown, recheckIn };
}
