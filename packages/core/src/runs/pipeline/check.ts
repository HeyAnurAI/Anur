import { readReportRun, reportRunAnswer } from "../agent-tools.ts";
import { COULD_NOT, isServiceStep, outcomeState, stepName, type RunOutcome } from "../runs.ts";

/**
 * Check: what a run says about itself and what its box shows. The agent's
 * report (anur_report_run) is read the same on both hosts, and the box's
 * state is worked out from the run's facts, which each host gathers from its
 * own records (desktop's thread lines, the web's saved thread).
 */

export const readRunReport = readReportRun;
export const runReportAnswer = reportRunAnswer;

/** A run as the box needs it, gathered by the host. */
export type RunFacts = {
  /** A plan the agent made that waits for the person to keep (Mac). */
  planWaiting: { request: string; option: string } | null;
  /** The agent is asking the person's permission for a step. */
  asking: boolean;
  /** A turn is under way. */
  busy: boolean;
  /** Its steps, in order. */
  steps: readonly { title: string; status: string }[];
  /** Docs it made and didn't undo. */
  made: number;
  /** How the latest turn ended, as its agent reported it. */
  outcome: RunOutcome | null;
  /** How the latest turn stopped, when not by its report. */
  ended: { how: "stopped" } | { how: "error"; why: string } | null;
  /** Its last reply to the person, if any. */
  lastReply: string | null;
};

export type RunState = {
  state: "running" | "needs" | "done" | "failed" | "stopped";
  detail: string;
  ask: { request: string; option: string } | null;
  outcome?: RunOutcome;
  /** A usage limit stopped it (38.25): when it resets, or null when the agent didn't say. */
  limit?: { resets: string | null };
};

const LIMIT = /^Usage limit · (?:resets (\S+)|reset unknown)$/;

/** A run a usage limit stopped (38.25), as its stop reason keeps it and the box says it. */
export const usageLimit = {
  /** The stop reason: when it resets, if the agent says (Kiro's monthly limit doesn't). */
  reason: (resets: string | null) =>
    `Usage limit · ${resets ? `resets ${resets}` : "reset unknown"}`,
  of(why: string): { resets: string | null } | null {
    const m = LIMIT.exec(why.trim());
    if (!m) return null;
    const at = m[1] && !Number.isNaN(Date.parse(m[1])) ? m[1] : null;
    return { resets: at };
  },
  /** "8:30 AM", or "Fri 8:30 AM" when it isn't today. */
  when(resets: string, now = new Date()): string {
    const at = new Date(resets);
    const time = at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    return at.toDateString() === now.toDateString()
      ? time
      : `${at.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
  },
  /** What the chat says where the run stopped; a plan says when it starts again itself. */
  words(l: { resets: string | null }, now = new Date()): string {
    return l.resets
      ? `You've hit your usage limit. It resets at ${usageLimit.when(l.resets, now)}.`
      : "You've hit your usage limit. Run it again once you have more.";
  },
};

/** A run as its box shows it (Mock 10): running, waiting on the person, or how it ended. */
export function runState(f: RunFacts): RunState {
  const services = f.steps.filter((t) => isServiceStep(t.title) && t.status === "completed").length;
  const did = [
    f.made ? `${String(f.made)} doc${f.made === 1 ? "" : "s"}` : "",
    services ? `${String(services)} in services` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (f.planWaiting) return { state: "needs", detail: "Plan waiting", ask: f.planWaiting };
  // Reported, so it's over as the person sees it: the closing reply still streams
  // into the chat, but the box doesn't spin through it (decided 2026-12-06).
  if (f.outcome && !f.asking)
    return { ...outcomeState(f.outcome, did), ask: null, outcome: f.outcome };
  if (f.busy) {
    const step = f.steps.at(-1);
    return {
      state: f.asking ? "needs" : "running",
      detail: f.asking
        ? "Needs you"
        : step && !/^(completed|failed)$/.test(step.status)
          ? stepName(step.title)
          : "Working…",
      ask: null,
    };
  }
  // How the run ended, as its agent reported it (31.6, 31.16): that, not a guess.
  if (f.outcome) return { ...outcomeState(f.outcome, did), ask: null, outcome: f.outcome };
  if (f.ended?.how === "stopped")
    return { state: "stopped", detail: `At step ${String(f.steps.length)}`, ask: null };
  const limit = f.ended?.how === "error" ? usageLimit.of(f.ended.why) : null;
  if (limit)
    return {
      state: "failed",
      detail: limit.resets ? `Limit · resets ${usageLimit.when(limit.resets)}` : "Usage limit",
      ask: null,
      limit,
    };
  if (f.ended?.how === "error")
    return { state: "failed", detail: f.ended.why.slice(0, 40) || "It failed", ask: null };
  // It ended saying it couldn't do the work: a ✓ would claim what isn't there.
  if (f.lastReply !== null && COULD_NOT.test(f.lastReply))
    return { state: "needs", detail: "Didn't finish", ask: null };
  return { state: "done", detail: did || `${String(f.steps.length)} steps`, ask: null };
}

/** A fact a run established, as it ended its reply with it. */
export type ReplyFinding = { claim: string; source: string | null };

const FINDING = /^\s*(?:[-*]\s*)?\**Finding:\**/i;

/** "Finding: … (source: …)" in its two parts, or null for any other line. */
function findingIn(line: string): ReplyFinding | null {
  const head = FINDING.exec(line)?.[0];
  const said = head === undefined ? "" : line.slice(head.length).trim();
  if (!said) return null;
  // The source is the last thing in brackets, with none closed inside it.
  if (said.endsWith(")")) {
    const from = said.lastIndexOf(")", said.length - 2) + 1;
    const m = /\((?:source|from):/i.exec(said.slice(from));
    const at = m ? from + m.index : 0;
    const source = m ? said.slice(at + m[0].length, -1).trim() : "";
    if (at > 0 && source)
      return { claim: said.slice(0, at).trim().slice(0, 600), source: source.slice(0, 300) };
  }
  return { claim: said.slice(0, 600), source: null };
}

/**
 * The findings a reply ends with, one per line as `Finding: … (source: …)`,
 * and the reply without them (16.1, 33): the agent states a fact where it
 * answers, instead of spending a turn on a tool for it, and Anur keeps it
 * for the person to keep or drop.
 */
export function findingsInReply(reply: string): { text: string; findings: ReplyFinding[] } {
  const findings: ReplyFinding[] = [];
  const kept: string[] = [];
  for (const line of reply.split("\n")) {
    const finding = findingIn(line);
    if (finding) findings.push(finding);
    else kept.push(line);
  }
  return { text: kept.join("\n").trimEnd(), findings };
}
