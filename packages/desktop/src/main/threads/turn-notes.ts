/**
 * What a turn tells the agent about its own work: the actions it proposed, the steps it took, and how its edits landed.
 */
import {
  COULD_NOT,
  isServiceStep,
  outcomeState,
  stepName,
  type RunOutcome,
  type ThreadLine,
} from "@anur/core";
import type { ThreadItem } from "../../shared/ipc-contract.ts";

/** The web addresses in what a person wrote, without trailing punctuation. */
export function linksIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>()"'`]+/gi) ?? [];
  return [...new Set(found.map((u) => u.replace(/[.,;:!?)\]]+$/, "")))];
}

/**
 * A Build or Check as its map box shows it (Mock 10): running, waiting on the
 * person, or how its last turn ended, with a few words on what it did.
 */
export function actionOf(
  lines: readonly ThreadLine[],
  busy: boolean,
  ask: { request: string; option: string } | undefined,
  items: readonly ThreadItem[],
): {
  state: "running" | "needs" | "done" | "failed" | "stopped";
  detail: string;
  ask: { request: string; option: string } | null;
  outcome?: RunOutcome | null;
} {
  const tools = items.filter((i): i is Extract<ThreadItem, { kind: "tool" }> => i.kind === "tool");
  const made = items.filter((i) => i.kind === "created" && !i.undone).length;
  const services = tools.filter((t) => isServiceStep(t.title) && t.status === "completed").length;
  const did = [
    made ? `${String(made)} doc${made === 1 ? "" : "s"}` : "",
    services ? `${String(services)} in services` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (ask) return { state: "needs", detail: "Plan waiting", ask };
  if (busy) {
    const step = tools.at(-1);
    return {
      state: "running",
      detail: step && !/^(completed|failed)$/.test(step.status) ? stepName(step.title) : "Working…",
      ask: null,
    };
  }
  // How the run ended, as its agent reported it (31.6, 31.16): that, not a guess.
  const outcome = outcomeOf(lines);
  if (outcome) return { ...outcomeState(outcome, did), ask: null, outcome };
  const end = [...lines].reverse().find((l) => l.kind === "turn" && l.event === "end");
  const reason = (end as { stopReason?: unknown } | undefined)?.stopReason;
  const why = typeof reason === "string" ? reason : "";
  if (why === "cancelled")
    return { state: "stopped", detail: `At step ${String(tools.length)}`, ask: null };
  if (why.startsWith("error:"))
    return { state: "failed", detail: why.slice(6).trim().slice(0, 40) || "It failed", ask: null };
  // A choice it ends on is no warning (30.33): its options already hang off it on the
  // map, and one picked while exploring them lives in another thread, so "!" would stay.
  // It ended saying it couldn't do the work: a ✓ would claim what isn't there.
  const last = [...items].reverse().find((i) => i.kind === "message" && i.role === "agent");
  if (last?.kind === "message" && COULD_NOT.test(last.text))
    return { state: "needs", detail: "Didn't finish", ask: null };
  return { state: "done", detail: did || `${String(tools.length)} steps`, ask: null };
}

export type { RunOutcome };

/** The outcome its agent reported for the latest turn, if it did (anur_report_run). */
export function outcomeOf(lines: readonly ThreadLine[]): RunOutcome | null {
  const starts = lines.filter((l) => l.kind === "turn" && l.event === "start");
  const turn = (starts.at(-1) as { turn?: string } | undefined)?.turn;
  const out = [...lines]
    .reverse()
    .find((l) => l.kind === "run-outcome" && (!turn || (l as { turn: string }).turn === turn));
  if (out?.kind !== "run-outcome") return null;
  // Read as written by anur_report_run; a line from a newer Anur can carry more.
  const o = out as { outcome: RunOutcome["kind"]; note?: unknown; send?: unknown };
  return {
    kind: o.outcome,
    note: typeof o.note === "string" ? o.note : "",
    send: typeof o.send === "string" ? o.send : null,
  };
}

export { COULD_NOT, stepName };

/**
 * What the agent is told about how its edits reach the doc, so its reply
 * matches what the person sees: in a mode that acts without asking they land
 * at once, so it never says one "is ready to use" (30.38).
 */
export function landingNote(lands: boolean): string {
  return lands
    ? "In the person's mode your edits land in the doc as you make them, and ⌘Z on the page takes one back. Say what you changed in the doc; never that an edit is ready for them to use."
    : "In the person's mode your edits wait as proposals on their sections, and the doc changes only when the person uses one. Say your edit is ready for them to use; never that you've updated the doc.";
}
