import { isWorkRule, sectionScope, untilPassed } from "@anur/core";
import type { HeldEntry } from "./committed-decisions.ts";

/** Where a decision holds, as the Decisions view groups them. */
export type DecisionKind = "space" | "file" | "me";

export type SpaceDecision = {
  id: string;
  /** The home it came from, folder-relative ("" for the space's own, "~" for everywhere). */
  home: string;
  kind: DecisionKind;
  decision: string;
  quote: string | null;
  instead: string | null;
  until: string | null;
  who: string | null;
  at: string;
  /** For a file's or a section's: the doc, folder-relative, and the heading path ([] for the whole file). */
  doc?: string;
  section?: string[];
  /** Kept for every space, not only this one. */
  everywhere?: true;
  /** Its until date has passed. */
  lapsed?: true;
  /** The decision it disagrees with, both still kept. */
  disputes?: { id: string; decision: string; who: string | null };
};

/**
 * Every decision that holds in the space, for the Decisions view: the space's
 * own and its repos' ("space"), those on a file or a section ("file"), and
 * this person's own, kept on this Mac or for every space ("me"). Kept
 * findings are left out: they're facts, not decisions.
 */
export function spaceDecisions(
  entries: readonly (HeldEntry & { home: string })[],
  now: Date = new Date(),
): SpaceDecision[] {
  const out: SpaceDecision[] = [];
  for (const e of entries) {
    if (e.kind !== "decision") continue;
    const mine = e.local === true || e.home === "~" || isWorkRule(e);
    const at = e.scope.startsWith("section:")
      ? sectionScope(e.scope, e.home === "~" ? "" : e.home)
      : null;
    out.push({
      id: e.id,
      home: e.home,
      kind: mine ? "me" : at ? "file" : "space",
      decision: e.decision,
      quote: e.quote,
      instead: e.instead,
      until: e.until,
      who: e.who,
      at: e.at,
      ...(at ? { doc: at.doc, section: at.path } : {}),
      ...(e.home === "~" ? { everywhere: true as const } : {}),
      ...(untilPassed(e.until, e.at, now) ? { lapsed: true as const } : {}),
    });
  }
  const byId = new Map<string, SpaceDecision>();
  for (const d of out) byId.set(d.id, d);
  for (const e of entries) {
    if (e.kind !== "decision") continue;
    if (e.ref) {
      const d = byId.get(e.id);
      if (d && !byId.has(e.ref)) byId.set(e.ref, d);
    }
  }
  for (const e of entries) {
    if (e.kind !== "decision" || !e.against) continue;
    const self = byId.get(e.id);
    const other = byId.get(e.against);
    if (!self || !other || other === self) continue;
    self.disputes = { id: other.id, decision: other.decision, who: other.who };
    other.disputes = { id: self.id, decision: self.decision, who: self.who };
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
