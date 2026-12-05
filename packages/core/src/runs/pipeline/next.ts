import type { SectionStatus } from "../../map/marks.ts";
import type { RunOutcome } from "../runs.ts";
import { statusAfterRun } from "../runs.ts";

/**
 * Next: what a run leaves behind and what happens after it. Today a run sets
 * its box's status from how it ended, and nothing runs after it: the person
 * runs the next task. Running a plan's tasks in turn goes here.
 */

export type NextStep = {
  /** The box's status after the run, the field a person sets by hand. */
  status: SectionStatus | null;
  /** What runs after it: "wait" leaves the next one to the person. */
  then: { kind: "wait" };
};

export type RunNext = {
  after(outcome: RunOutcome["kind"], before: SectionStatus | null): NextStep;
};

export const next: RunNext = {
  after: (outcome, before) => ({ status: statusAfterRun(outcome, before), then: { kind: "wait" } }),
};
