import type { SectionStatus } from "../../map/marks.ts";
import { sectionText } from "../../sections/bullets.ts";
import { tasksUnder, type SectionNode, type SectionTree } from "../../sections/tree.ts";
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

/** One step of a plan (38.7): a task to run, or one still in progress that the plan waits on. */
export type PlanStep = { index: number; path: string[]; waits: boolean };

export type RunNext = {
  after(outcome: RunOutcome["kind"], before: SectionStatus | null): NextStep;
  /**
   * Whether a plan's next task runs after this one ended (31.8): it stops at one
   * waiting on the person, blocked, failed or stopped, so none runs past it.
   */
  goesOn(ended: { state: RunState["state"]; outcome?: RunOutcome | null | undefined }): boolean;
  /**
   * Execute on a box with tasks under it (38.7): its tasks in reading order, through sections and
   * notes; a task with tasks under it runs first only if it has text of its own. ◌ and ⛔ run.
   */
  plan(text: string, tree: SectionTree, box: readonly string[]): PlanStep[];
};

const within = (s: SectionNode, box: readonly string[]) =>
  s.path.length >= box.length && box.every((p, i) => s.path[i] === p);
const IN_PROGRESS = new Set<SectionStatus>(["in_progress", "quarter", "three_quarters"]);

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
  plan: (text, tree, box) => {
    const cut: SectionNode[] = [];
    return tree.sections.flatMap((s) => {
      const status = s.marks?.status;
      if (!status || !within(s, box) || cut.some((c) => within(s, c.path))) return [];
      // A cancelled task takes its branch with it; a done one leaves its tasks to run.
      if (status === "cancelled") {
        cut.push(s);
        return [];
      }
      if (status === "done") return [];
      // A title-only parent is a heading for its tasks: they do its work.
      if (tasksUnder(tree.sections, s).length > 0 && sectionText(text, tree, s).trim() === "")
        return [];
      // The box Execute was pressed on is the person's ask: it never waits.
      const own = s.path.length === box.length;
      return [{ index: s.index, path: s.path, waits: !own && IN_PROGRESS.has(status) }];
    });
  },
};
