import type { SectionStatus } from "../../map/marks.ts";
import type { RunOutcome } from "../runs.ts";
import { statusAfterRun } from "../runs.ts";
import type { RunState } from "./check.ts";

/**
 * Next: what a run leaves behind and what happens after it: its box's status
 * from how it ended, and, when Execute runs a box's tasks in turn (31.8),
 * whether the next one goes on. Which task is next is the host's, from its map.
 */

export type NextStep = {
  /** The box's status after the run, the field a person sets by hand. */
  status: SectionStatus | null;
  /** What runs after it: "wait" leaves the next one to the person. */
  then: { kind: "wait" };
};

export type RunNext = {
  after(outcome: RunOutcome["kind"], before: SectionStatus | null): NextStep;
  /**
   * Whether a plan's next task runs after this one ended (31.8): it stops at one
   * waiting on the person, blocked, failed or stopped, so none runs past it.
   */
  goesOn(ended: { state: RunState["state"]; outcome?: RunOutcome | null | undefined }): boolean;
};

export const next: RunNext = {
  after: (outcome, before) => ({ status: statusAfterRun(outcome, before), then: { kind: "wait" } }),
  goesOn: ({ state, outcome }) =>
    !(
      outcome?.kind === "needs_you" ||
      outcome?.kind === "blocked" ||
      state === "failed" ||
      state === "stopped" ||
      (!outcome && state === "needs")
    ),
};
