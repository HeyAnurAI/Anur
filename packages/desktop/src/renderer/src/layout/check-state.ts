/**
 * Where a box's last check stands (smart map 31.9): which of its problems are
 * still open. The one answer the map's mark, the hover card, the box's status
 * and the chat's check card all read, so they never disagree.
 *
 * A wrong claim closes when the check's fix lands (and stays), or when its line
 * is no longer in the box's text: fixed by hand, by the fix in Auto mode, or by
 * keeping its faint fix. A missing claim closes when the fix lands or its line is
 * in the text. An unsupported one never raises the
 * mark: there's nothing to fix, only a source to add.
 */
import type { ThreadView } from "../../../shared/ipc-contract.ts";

type Item = ThreadView["items"][number];
type Check = Extract<Item, { kind: "check" }>;
export type Claim = Check["claims"][number];

export type CheckState = {
  claims: Claim[];
  /** Wrong or missing claims, each with whether it's settled now. */
  problems: { claim: Claim; fixed: boolean }[];
  /** How many are still open: the mark shows while any are. */
  open: number;
  /** Claims it found no source for: said quietly on hover, never a mark. */
  unsourced: number;
  /** The check's corrected text: none, waiting to be used, in the doc, or taken back. */
  fix: "none" | "waiting" | "applied" | "undone";
};

/** The same line, give or take case, spacing and an end stop. */
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.;:,\s]+$/, "")
    .trim();

/** The last check in a thread, and where it stands against the box's text now. */
export function checkState(thread: ThreadView, sectionText: string | null): CheckState | null {
  const at = thread.items.findLastIndex((x) => x.kind === "check");
  const check = thread.items[at];
  if (check?.kind !== "check") return null;
  // An edit used after it, from it: Auto lands it at once; Use all may carry it.
  const after = thread.items.slice(at + 1);
  const used = after.filter(
    (x): x is Extract<Item, { kind: "auto-used" | "used-all" }> =>
      x.kind === "auto-used" || x.kind === "used-all",
  );
  const fix: CheckState["fix"] = !check.corrected
    ? "none"
    : used.some((x) => !x.undone)
      ? "applied"
      : used.length > 0
        ? "undone"
        : "waiting";
  const text = sectionText === null ? null : norm(sectionText);
  const problems = check.claims
    .filter((c) => c.verdict === "wrong" || c.verdict === "missing")
    .map((claim) => ({
      claim,
      fixed:
        fix === "applied" ||
        (text !== null &&
          (claim.verdict === "wrong"
            ? !text.includes(norm(claim.claim))
            : text.includes(norm(claim.claim)))),
    }));
  return {
    claims: check.claims,
    problems,
    open: problems.filter((p) => !p.fixed).length,
    unsourced: check.claims.filter((c) => c.verdict === "unsupported").length,
    fix,
  };
}
