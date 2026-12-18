/**
 * What a turn tells the agent about its own work: the actions it proposed, the steps it took, and how its edits landed.
 */
import {
  COULD_NOT,
  runState,
  stepName,
  type RunOutcome,
  type RunState,
  type ThreadLine,
} from "@anur/core";
import type { ThreadItem } from "../../shared/ipc-contract.ts";

export { linksIn } from "@anur/core";

/**
 * A Build or Check as its map box shows it (Mock 10): its facts from this
 * thread's lines and items, and its state from the run pipeline's Check stage.
 */
export function actionOf(
  lines: readonly ThreadLine[],
  busy: boolean,
  ask: { request: string; option: string } | undefined,
  items: readonly ThreadItem[],
  /** This Mac's device: only a turn it started can be cut off by its own quit. */
  device?: string,
): RunState {
  const end = [...lines].reverse().find((l) => l.kind === "turn" && l.event === "end");
  const reason = (end as { stopReason?: unknown } | undefined)?.stopReason;
  const why = typeof reason === "string" ? reason : "";
  // Its latest turn never ended and isn't running: cut off, as when Anur quit mid-run. Not done:
  // a plan kept through a restart holds on it, for Retry (38.8).
  const start = [...lines].reverse().find((l) => l.kind === "turn" && l.event === "start");
  const started = (start as { turn?: string } | undefined)?.turn;
  const cut =
    !busy &&
    !!started &&
    !!device &&
    (start as { dev?: string } | undefined)?.dev === device &&
    !lines.some(
      (l) => l.kind === "turn" && l.event === "end" && (l as { turn?: string }).turn === started,
    );
  const last = [...items].reverse().find((i) => i.kind === "message" && i.role === "agent");
  return runState({
    planWaiting: ask ?? null,
    asking: false,
    busy,
    steps: items.filter((i): i is Extract<ThreadItem, { kind: "tool" }> => i.kind === "tool"),
    made: items.filter((i) => i.kind === "created" && !i.undone).length,
    outcome: outcomeOf(lines),
    ended: cut
      ? { how: "error", why: "Anur closed during this reply" }
      : why === "cancelled"
        ? { how: "stopped" }
        : why.startsWith("error:")
          ? { how: "error", why: why.slice(6).trim() }
          : null,
    lastReply: last?.kind === "message" ? last.text : null,
  });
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
  const o = out as { outcome: RunOutcome["kind"]; note?: unknown; send?: unknown; made?: unknown };
  return {
    kind: o.outcome,
    note: typeof o.note === "string" ? o.note : "",
    send: typeof o.send === "string" ? o.send : null,
    ...(Array.isArray(o.made) ? { made: o.made.filter((m) => typeof m === "string") } : {}),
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
