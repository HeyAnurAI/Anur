/**
 * The run pipeline: what happens when a box runs, the same on the Mac and on
 * the web map. Each stage is its own module behind its own types; a host
 * (desktop's threads, the web's session) plugs in only its data and where
 * things land, and never does a stage's work itself.
 *
 *   a box's run ─▶ Context ─▶ Policy ─▶ Agent ─▶ Check ─▶ Next
 *
 * - Context (start.ts): what the run is asked, shown as and called.
 * - Policy (policy.ts): what the agent may do without asking.
 * - Agent: the person's own Claude Code, run by the host; no module here.
 * - Check (check.ts): the run's report and the findings its reply ends with, read; the box's state, worked out.
 * - Next (next.ts): what the run leaves behind, and what runs after it.
 *
 * Hosts import a stage only from here (docs/patterns.md, "The run pipeline");
 * each stage's tests and pipeline.test.ts hold it to its contract.
 */
export {
  mayHaveBeenBuilt,
  runStart,
  type EarlierStep,
  type RunKind,
  type RunStart,
  type StartInput,
} from "./start.ts";
export { policy, type PolicyCall, type PolicyDecision, type RunPolicy } from "./policy.ts";
export {
  findingsInReply,
  readRunReport,
  runReportAnswer,
  runState,
  usageLimit,
  type ReplyFinding,
  type RunFacts,
  type RunState,
} from "./check.ts";
export {
  next,
  RESULT_LINE,
  RUNS_AT_ONCE,
  type NextStep,
  type PlanStep,
  type RunNext,
} from "./next.ts";
/** A plan's steps run in order (38.7 onwards), kept by whichever host runs it. */
export * as planRun from "./plan-run.ts";
