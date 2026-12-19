import { RESULT_LINE } from "./next.ts";
import {
  actionPrompt,
  actionTitle,
  askPrompt,
  planPrompt,
  type Purpose,
  type RunHost,
} from "../runs.ts";

/**
 * Context: how a run on a box starts. What Anur asks the agent, what the
 * chat shows the person asked, and, for an Execute or a Fact-check, the
 * chat's name. The doc's own context (sections, decisions, findings) joins
 * it on the Mac from context/bundle.ts.
 */

/** What started the run: Execute, Fact-check, /plan, /deeper, or plain words. */
export type RunKind = Purpose | "plan" | "ask" | "chat";

/** A step of the same plan that ran before this one: what it was and how it ended. */
export type EarlierStep = {
  /** The task's box. */
  task: string;
  /** Its box's path, for the plan's checklist; plans kept before 2026-12-19 have none. */
  path?: string[];
  /** How it ended, as its run reported it; null when it didn't say. */
  outcome: string | null;
  /** Its report's line on what it did. */
  note: string;
  /** Its last reply, where links, names and numbers it made are. */
  reply: string;
};

export type StartInput = {
  kind: RunKind;
  /** The box's name, its heading's last part. */
  box: string;
  /** What the person typed with it, "" for nothing. */
  note: string;
  host: RunHost;
  /** For a task run as one step of a plan (31.8): the steps before it, in order. */
  earlier?: readonly EarlierStep[];
  /** The box's own text, when the host has it: an Execute on a box never built before needs no word on updating an earlier build. */
  sectionText?: string;
  /** An Execute on a box with tasks under it (38.7): their names, which run after it, each on its own. */
  tasksAfter?: readonly string[];
};

/**
 * Whether a box may have been built before: an earlier Execute leaves a line
 * saying it was built, with a link. Anything that could be one counts, so the
 * agent is told to look whenever there might be something to find (33.3).
 */
export function mayHaveBeenBuilt(text: string): boolean {
  return (
    /\[\[|\]\(|https?:\/\/|\bbuilt\b/i.test(text) || new RegExp(RESULT_LINE.source, "m").test(text)
  );
}

export type RunStart = {
  /** What Anur sends the agent. */
  prompt: string;
  /** What the chat shows the person asked. */
  shown: string;
  /** The chat's name when the run kind names it; null leaves it to the host. */
  title: string | null;
};

/** How much of an earlier step's reply goes along: enough for its links and names. */
const REPLY_MAX = 800;

/**
 * What the steps before this one made, so it builds on them instead of
 * redoing them or asking for what one of them just made (33.4).
 */
function earlierPart(earlier: readonly EarlierStep[]): string {
  if (earlier.length === 0) return "";
  const steps = earlier.map((e) => {
    const reply = e.reply.trim().slice(0, REPLY_MAX);
    return [
      `- ${e.task}${e.outcome ? ` (${e.outcome})` : ""}: ${e.note.trim() || "no report"}`,
      ...(reply ? [`  It said: ${reply.replace(/\n+/g, " ")}`] : []),
    ].join("\n");
  });
  return `\n\nThis task is one step of a plan, and the steps before it have run. Use what they made, such as links, names and numbers, rather than making it again or asking for it:\n${steps.join("\n")}`;
}

/** A parent's own run (38.7): the tasks under it run after it, so it leaves their work to them. */
function afterPart(tasks: readonly string[]): string {
  if (tasks.length === 0) return "";
  return `\n\nThese tasks under it run after you, each as its own Execute; do only this box's own part and leave theirs to them:\n${tasks.map((t) => `- ${t}`).join("\n")}`;
}

export function runStart({
  kind,
  box,
  note,
  host,
  earlier = [],
  sectionText,
  tasksAfter = [],
}: StartInput): RunStart {
  switch (kind) {
    case "build":
    case "check":
      return {
        prompt:
          actionPrompt(
            kind,
            box,
            note,
            host,
            sectionText === undefined || mayHaveBeenBuilt(sectionText),
          ) + (kind === "build" ? earlierPart(earlier) + afterPart(tasksAfter) : ""),
        shown: `${kind === "build" ? "Execute" : "Fact-check"}${note ? `: ${note}` : ""}`,
        title: actionTitle(kind, box),
      };
    case "plan": {
      // A note the person added to /plan (31.20), after the command itself.
      const adds = note.replace(/^\/plan\b\s*/, "").trim();
      return {
        prompt: planPrompt(box, adds, host),
        shown: adds ? `/plan\n${adds}` : "/plan",
        title: null,
      };
    }
    case "ask":
      return { prompt: askPrompt(note, host), shown: note, title: null };
    case "chat":
      return { prompt: note, shown: note, title: null };
  }
}
