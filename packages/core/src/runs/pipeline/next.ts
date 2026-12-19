import type { SectionStatus } from "../../map/marks.ts";
import { sectionText } from "../../sections/bullets.ts";
import { isBullet, tasksUnder, type SectionNode, type SectionTree } from "../../sections/tree.ts";
import type { TextEdit } from "../../sections/bullets.ts";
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
export type PlanStep = {
  index: number;
  path: string[];
  waits: boolean;
  /**
   * Under a Together ⇉ box (38.19): `group` is that box's index, `lane` the index of the
   * box under it this step sits in. A group's lanes run at once, each in order.
   */
  lane?: { group: number; lane: number };
};

/** Runs a plan keeps going at once, across its Together lanes, unless a setting says (38.19). */
export const RUNS_AT_ONCE = 3;

export type RunNext = {
  /** `empty`: the task has no text and nothing under it (`next.empty`). */
  after(outcome: RunOutcome["kind"], before: SectionStatus | null, empty?: boolean): NextStep;
  /** A task with no text of its own and nothing under it: a run there was asked nothing. */
  empty(text: string, tree: SectionTree, node: SectionNode): boolean;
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
  /**
   * The run order shown on a picked box (38.21): every task its plan runs, done ones too, by
   * index, numbered from 1; a Together box's lanes share numbers, step for step.
   */
  order(text: string, tree: SectionTree, box: readonly string[]): Map<number, number>;
  /** The box's result line from a run's report (38.13): "Done 18 Dec: …"; null for nothing to say. */
  result(outcome: RunOutcome, when: Date): string | null;
  /** A held step's line when the person skipped it or did it by hand (38.11): "Skipped 18 Dec: why". */
  passed(how: "skipped" | "done", note: string, when: Date): string;
  /** The edit that puts `line` at the end of the box's own text, in place of its last result line. */
  resultEdit(text: string, tree: SectionTree, s: SectionNode, line: string): TextEdit | null;
};

/** A result line Anur wrote: replaced on the next run, read as the last result (38.13). */
export const RESULT_LINE =
  /^(Done|Partly done|Waiting on you|Blocked|Skipped) \d{1,2} [A-Z][a-z]{2}: .*$/;
const LABEL: Record<RunOutcome["kind"], string | null> = {
  done: "Done",
  partial: "Partly done",
  needs_you: "Waiting on you",
  blocked: "Blocked",
  nothing: null,
};
/** Month names fixed, not the locale's: Node writes "Sept", which RESULT_LINE wouldn't match. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A made thing as the file shows it: a link as a link, a note as [[note]], an id as it is. */
const shown = (raw: string) => {
  const m = raw.replace(/\s+/g, " ").trim();
  return /^https?:\/\//.test(m)
    ? `<${m.replace(/[<>\s]/g, "")}>`
    : /\.md$/i.test(m)
      ? `[[${(m.split("/").at(-1) ?? m).replace(/\.md$/i, "")}]]`
      : m;
};

const within = (s: SectionNode, box: readonly string[]) =>
  s.path.length >= box.length && box.every((p, i) => s.path[i] === p);
const IN_PROGRESS = new Set<SectionStatus>(["in_progress", "quarter", "three_quarters"]);

/** A plan's steps (38.7); with `all`, done ones too, as its run order shows them (38.21). */
function planSteps(
  text: string,
  tree: SectionTree,
  box: readonly string[],
  all: boolean,
): PlanStep[] {
  const cut: SectionNode[] = [];
  return tree.sections.flatMap((s) => {
    const status = s.marks?.status;
    if (!status || !within(s, box) || cut.some((c) => within(s, c.path))) return [];
    // A cancelled task takes its branch with it; a done one leaves its tasks to run.
    if (status === "cancelled") {
      cut.push(s);
      return [];
    }
    if (status === "done" && !all) return [];
    // A title-only parent is a heading for its tasks: they do its work.
    if (tasksUnder(tree.sections, s).length > 0 && sectionText(text, tree, s).trim() === "")
      return [];
    // The box Execute was pressed on is the person's ask: it never waits.
    const own = s.path.length === box.length;
    // The outermost Together box in the plan above it makes its lane; one inside a lane
    // runs in order there.
    const together = tree.sections.find(
      (t) =>
        t.marks?.together === "on" &&
        t.path.length >= box.length &&
        t.path.length < s.path.length &&
        within(s, t.path),
    );
    const laneTop = together ? s.path.slice(0, together.path.length + 1) : null;
    const laneBox = laneTop
      ? tree.sections.find((t) => t.path.length === laneTop.length && within(t, laneTop))
      : undefined;
    return [
      {
        index: s.index,
        path: s.path,
        waits: !own && IN_PROGRESS.has(status),
        ...(together && laneBox ? { lane: { group: together.index, lane: laneBox.index } } : {}),
      },
    ];
  });
}

export const next: RunNext = {
  after: (outcome, before, empty = false) => ({
    status: statusAfterRun(outcome, before, empty),
    then: { kind: "wait" },
  }),
  // Anur's own result line ("Blocked 19 Dec: …") is no text the person asked with.
  empty: (text, tree, node) =>
    node.children.length === 0 &&
    sectionText(text, tree, node)
      .split("\n")
      .every((l) => !l.trim() || RESULT_LINE.test(l.trim())),
  // Only a step that ends ✅ lets the plan go on; partly done holds it too (2026-12-19).
  goesOn: ({ state, outcome }) =>
    outcome ? outcome.kind === "done" || outcome.kind === "nothing" : state === "done",
  plan: (text, tree, box) => planSteps(text, tree, box, false),
  order: (text, tree, box) => {
    const out = new Map<number, number>();
    const steps = planSteps(text, tree, box, true);
    let n = 1;
    for (let i = 0; i < steps.length;) {
      const s = steps[i];
      if (!s) break;
      const group = s.lane?.group;
      if (group === undefined) {
        out.set(s.index, n++);
        i++;
        continue;
      }
      // A group's lanes: the k-th step of each shares n + k.
      const seen = new Map<number, number>();
      let longest = 0;
      for (; i < steps.length && steps[i]?.lane?.group === group; i++) {
        const t = steps[i];
        if (!t?.lane) break;
        const k = seen.get(t.lane.lane) ?? 0;
        seen.set(t.lane.lane, k + 1);
        out.set(t.index, n + k);
        longest = Math.max(longest, k + 1);
      }
      n += longest;
    }
    return out;
  },
  result: (outcome, when) => {
    const label = LABEL[outcome.kind];
    if (!label) return null;
    const said = outcome.made?.length
      ? outcome.made.map(shown).join(", ")
      : outcome.note.replace(/\s+/g, " ").trim().slice(0, 160);
    if (!said) return null;
    const day = `${String(when.getDate())} ${MONTHS[when.getMonth()] ?? ""}`;
    return `${label} ${day}: ${said}`.slice(0, 1000);
  },
  passed: (how, note, when) =>
    `${how === "done" ? "Done" : "Skipped"} ${String(when.getDate())} ${MONTHS[when.getMonth()] ?? ""}: ${
      note.replace(/\s+/g, " ").trim().slice(0, 300) || "by hand"
    }`,
  resultEdit: (text, _tree, s, line) => {
    // A line under a bullet would end its list item and move the bullets below it: none yet.
    if (!s.headingRange || isBullet(s)) return null;
    const own = text.slice(s.ownRange.from, s.ownRange.to);
    const end = s.ownRange.from + own.replace(/\s+$/, "").length;
    const from = s.headingRange.to;
    // The last result line goes, and a bare [[note]] the new line names (Anur links a note a run makes).
    const links = new Set(line.match(/\[\[[^\]]+\]\]/g) ?? []);
    const kept = text
      .slice(from, end)
      .split("\n")
      .filter((l) => !RESULT_LINE.test(l.trim()) && !links.has(l.trim()));
    while (kept.length > 0 && (kept.at(-1) ?? "").trim() === "") kept.pop();
    const tail = text.slice(end, s.ownRange.to).startsWith("\n\n") || s.ownRange.to === text.length;
    return { from, to: end, insert: `${kept.join("\n")}\n\n${line}${tail ? "" : "\n"}` };
  },
};
