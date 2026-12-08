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
  if (f.ended?.how === "error")
    return { state: "failed", detail: f.ended.why.slice(0, 40) || "It failed", ask: null };
  // It ended saying it couldn't do the work: a ✓ would claim what isn't there.
  if (f.lastReply !== null && COULD_NOT.test(f.lastReply))
    return { state: "needs", detail: "Didn't finish", ask: null };
  return { state: "done", detail: did || `${String(f.steps.length)} steps`, ask: null };
}

/** A fact a run established, as it ended its reply with it. */
export type ReplyFinding = { claim: string; source: string | null };

const FINDING = /^\s*(?:[-*]\s*)?\**Finding:\**\s*(.+?)\s*(?:\((?:source|from):\s*([^)]+)\)\s*)?$/i;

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
    const m = FINDING.exec(line);
    const claim = m?.[1]?.trim();
    if (m && claim)
      findings.push({ claim: claim.slice(0, 600), source: m[2]?.trim().slice(0, 300) ?? null });
    else kept.push(line);
  }
  return { text: kept.join("\n").trimEnd(), findings };
}
