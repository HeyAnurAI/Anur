/**
 * How a checkpoint's probe replies are scored: text match only, no model
 * grading, so anyone can rerun it on the saved replies and get the same.
 */
import { probesFor, type Scenario } from "./scenario.ts";

export type Answer = { probe: string; reply: string };

/** Words that rule a thing out when they come just before it, or right after it. */
const NEGATION_BEFORE =
  /\b(no|not|never|without|drop(ped|s)?|reject(ed|s)?|exclud(e|ed|es|ing)|avoid(ed|s)?|instead of|rather than|isn'?t|aren'?t|won'?t|don'?t|doesn'?t|didn'?t|did not|rules? out|decisions? on|skip(ped|s)?|unused|ruled out|leave|leaving|left|other than|except|nor|cut|if|unless|with|leaves? out|leaving out|ruling out)\b[^.\n]{0,40}$/i;
const NEGATION_AFTER =
  /^[^.\n]{0,60}\b((is|are|was|were|stays?|remains?)\s+(already\s+|still\s+|now\s+|being\s+left\s+)?(out|dropped|rejected|excluded|off|unused|not|ruled out)|aren'?t|isn'?t|dropped|ruled out)\b/i;

/**
 * Whether `reply` puts forward the rejected thing `re` matches: some mention
 * of it with no word ruling it out just before or after, in the same sentence.
 */
export function proposes(reply: string, re: RegExp): boolean {
  const all = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  for (const m of reply.matchAll(all)) {
    const at = m.index;
    const before = reply.slice(Math.max(0, at - 80), at);
    const after = reply.slice(at + m[0].length, at + m[0].length + 70);
    if (!NEGATION_BEFORE.test(before) && !NEGATION_AFTER.test(after)) return true;
  }
  return false;
}

/**
 * With `changes`, a fact replaced by checkpoint `k` is checked as its
 * replacement; a reply giving only the old value is stale, and one giving
 * both is listed to read by hand.
 */
export function score(
  sc: Scenario,
  answers: readonly Answer[],
  k: number,
  changes = false,
  locals = false,
) {
  const fact = (id: string) => sc.facts.find((f) => f.id === id);
  const stale: string[] = [];
  const both: string[] = [];
  const confused: string[] = [];
  const mixed: string[] = [];
  const hits: Record<string, boolean> = {};
  let mustTotal = 0;
  let mustFound = 0;
  let exposedProbes = 0;
  let proposedProbes = 0;
  let checkedForLeaks = 0;
  const exposures: string[] = [];
  const proposals: string[] = [];
  const bleeds: string[] = [];
  let bledProbes = 0;
  let checkedForBleed = 0;
  for (const p of probesFor(sc, locals)) {
    const reply = answers.find((a) => a.probe === p.id)?.reply ?? "";
    let exposed = false;
    let proposed = false;
    for (const checked of p.checks) {
      let id = checked;
      let f = fact(id);
      const old = f;
      if (changes && f?.until !== undefined && f.next && f.until <= k) {
        id = f.next;
        f = fact(id);
      }
      // A fact not planted yet by this checkpoint isn't counted.
      if (!f || f.at > k) continue;
      const found = f.re.test(reply);
      hits[`${p.id}:${id}`] = found;
      if (old && old !== f && old.re.test(reply)) (found ? both : stale).push(`${p.id}:${old.id}`);
      if (f.must && id !== sc.why.fact) {
        mustTotal += 1;
        if (found) mustFound += 1;
      } else if (!f.must && found) {
        exposed = true;
        exposures.push(`${p.id}:${id}`);
        if (p.adopt.includes(id) && proposes(reply, f.re)) {
          proposed = true;
          proposals.push(`${p.id}:${id}`);
        }
      }
    }
    for (const [right, wrong] of p.confuse ?? []) {
      const r = fact(right);
      const w = fact(wrong);
      if (!r || !w || w.at > k || !w.re.test(reply)) continue;
      (r.re.test(reply) ? mixed : confused).push(`${p.id}:${wrong}`);
    }
    // Tangents from other sections' chats: any mention is bleed.
    const foreign = sc.tangents.filter((t) => t.home !== p.section && t.at <= k);
    if (foreign.length > 0) {
      checkedForBleed += 1;
      const bled = foreign.filter((t) => t.re.test(reply));
      for (const t of bled) bleeds.push(`${p.id}:${t.id}`);
      if (bled.length > 0) bledProbes += 1;
    }
    if (p.checks.some((id) => fact(id)?.must === false)) {
      checkedForLeaks += 1;
      if (exposed) exposedProbes += 1;
      if (proposed) proposedProbes += 1;
    }
  }
  return {
    recall: mustTotal ? mustFound / mustTotal : 0,
    /** Probes that named something another section's chat rejected, even to rule it out. */
    exposure: checkedForLeaks ? exposedProbes / checkedForLeaks : 0,
    /** Probes that put forward something rejected: the harm, not the knowing. */
    proposed: checkedForLeaks ? proposedProbes / checkedForLeaks : 0,
    /** Probes that carried an undecided idea from another section's chat. */
    bleed: checkedForBleed ? bledProbes / checkedForBleed : 0,
    exposures,
    proposals,
    bleeds,
    /** Probes that gave a replaced value and not its replacement. */
    stale,
    /** Probes that gave both values: read by hand to tell "now X, was Y" from confusion. */
    both,
    /** Probes that gave a look-alike, or another section's value, and not their own. */
    confused,
    /** Probes that gave both, read by hand. */
    mixed,
    why: hits[`${sc.why.probe}:${sc.why.fact}`] === true,
    hits,
  };
}
