/**
 * Where a chat shows which agent answered: before its first reply, then only
 * where a reply comes from another agent than the last one shown.
 */
export function whoMarks<A>(
  turns: readonly { i: number; mine: boolean; theirs: boolean; agent: A }[],
  /** The agent last shown above, as in the replies a branch carries over; null when none. */
  shownBefore: A | null = null,
): Set<number> {
  const marks = new Set<number>();
  let shown = shownBefore;
  let afterPerson = true;
  for (const t of turns) {
    if (t.theirs && afterPerson && t.agent !== shown) {
      marks.add(t.i);
      shown = t.agent;
    }
    if (t.mine) afterPerson = true;
    else if (t.theirs) afterPerson = false;
  }
  return marks;
}
