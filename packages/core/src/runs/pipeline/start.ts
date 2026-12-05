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

export type StartInput = {
  kind: RunKind;
  /** The box's name, its heading's last part. */
  box: string;
  /** What the person typed with it, "" for nothing. */
  note: string;
  host: RunHost;
};

export type RunStart = {
  /** What Anur sends the agent. */
  prompt: string;
  /** What the chat shows the person asked. */
  shown: string;
  /** The chat's name when the run kind names it; null leaves it to the host. */
  title: string | null;
};

export function runStart({ kind, box, note, host }: StartInput): RunStart {
  switch (kind) {
    case "build":
    case "check":
      return {
        prompt: actionPrompt(kind, box, note, host),
        shown: `${kind === "build" ? "Execute" : "Fact-check"}${note ? `: ${note}` : ""}`,
        title: actionTitle(kind, box),
      };
    case "plan":
      return {
        prompt: planPrompt(box, note === "/plan" ? "" : note, host),
        shown: "/plan",
        title: null,
      };
    case "ask":
      return { prompt: askPrompt(note, host), shown: note, title: null };
    case "chat":
      return { prompt: note, shown: note, title: null };
  }
}
