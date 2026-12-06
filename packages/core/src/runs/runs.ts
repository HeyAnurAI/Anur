/**
 * The smart map's runs (Design - Smart Map, Faint and solid), the same on the
 * Mac and on the web map so the two never drift: what Anur asks the person's
 * agent for /plan, /deeper, Execute and Fact-check, and what a run's report
 * means for its chat's state and its box's status. Where the work lands
 * differs (a doc in a folder on the Mac, the one map on the web); what is
 * asked and what a report means don't.
 */
import type { SectionStatus } from "../map/marks.ts";

export type Purpose = "build" | "check";

/** Where the agent works: a doc in the person's folder (the Mac), or the web's one map. */
export type RunHost = "doc" | "map";

/** How a run ended, as its agent reported it with anur_report_run (31.6, 31.16). */
export type RunOutcome = {
  kind: "done" | "partial" | "needs_you" | "nothing" | "blocked";
  note: string;
  /** What is ready to go out and waits for Send. */
  send: string | null;
};
export const OUTCOMES = ["done", "partial", "needs_you", "nothing", "blocked"] as const;

/** The report tool's own name, the same in both places. */
export const REPORT_RUN = "anur_report_run";

/** How the agent offers what comes back faint: the tool, and what to pass it. */
const OFFER: Record<RunHost, string> = {
  doc: "anur_offer_options with no heading",
  map: "offer_options under that box, with no `choice`",
};

export function actionTitle(purpose: Purpose, section: string): string {
  return `${purpose === "build" ? "Execute" : "Fact-check"}: ${section}`;
}

/** What the person typed with the command, said after Anur's prompt. */
const adds = (note: string) => (note.trim() ? `\n\nThe person adds: ${note.trim()}` : "");

/** Doing what the box says, as Claude Code would (Harshit, 2026-12-04): the same everywhere. */
const AS_CLAUDE_CODE =
  "Do what the section says, as Claude Code would when asked: if it says to email, invite or post, do that; how far you go without asking follows the mode the person picked, as in Claude Code. Make something ready without sending it only when the section asks for a draft, or to prepare or review something, or when you'd have to guess who gets it; then they send it with Send, and when they tell you to, send exactly what you made ready and report the run again.";

/**
 * How a run reports its end (31.6). A run told what to do, such as one step of a plan,
 * is judged on that alone (31.18): its later steps still to come don't make it partial.
 */
const report = (note: string) =>
  `Then, as your very last step, call Anur's ${REPORT_RUN} tool with how it ended: ${
    note.trim()
      ? "done once what the person adds is done, even if the section asks for more (the rest may be later steps); partial if some of what they add is left;"
      : "done only if everything the section asks for is done; partial if some is left;"
  } needs_you if it waits on the person: something made ready but not sent, with \`send\` naming it ("the Gmail draft to Arjun"), or something only they can do, such as a sign-in; nothing if there was nothing to do; blocked if it couldn't be done. Its status on the map says what you report, so don't say done for work that waits on a tool you couldn't reach.`;

/**
 * Execute or Fact-check on a box (group 15; 31.6). Both run in the mode the
 * person picked, as any reply does: Auto acts at once, as in Claude Code.
 */
export function actionPrompt(
  purpose: Purpose,
  section: string,
  note: string,
  host: RunHost = "doc",
  /** False when the section can't have been built before (no link, no "built" line): its paragraph on an earlier Build is left out. */
  builtBefore = true,
): string {
  if (purpose === "build" && host === "map")
    return (
      [
        `Do what the box "${section}" on the map says, with your own tools, as the person would by hand: an email, an invite, a post, a doc, a ticket, whatever it asks for. The box's own text and the boxes under it say more.`,
        "",
        'Before your first tool call, write one line saying what you will do and what you are relying on, such as "Doing: the launch email to Arjun. Relying on: his address in the box." The person can stop you there if it is wrong.',
        "",
        `${AS_CLAUDE_CODE} Don't change the map for this: what you did goes in your reply, with links to what you made.`,
        "",
        report(note),
      ].join("\n") + adds(note)
    );
  if (purpose === "build")
    return (
      [
        `Build what the section "${section}" decides, with your own tools, as the person would by hand: files, drafts, tickets, code, whatever the section asks for.`,
        "",
        "If the section lays out several steps or phases, build the first one that fits one sitting, not all of them. If the section has no text of its own, build from what the doc under it decides, and say which part.",
        "",
        'Before your first tool call, write one line saying what you will build and what you are relying on, such as "Building: the launch email and FAQ. Relying on: beta.csv; no list of addresses in the folder." The person can stop you there if it is wrong.',
        ...(builtBefore
          ? [
              "",
              "Look first for what an earlier Build of this section made. The section may end with a line saying it was built and where, and may link a doc it made, such as a triage or a plan. If you find one, update that doc instead of making a second: add this run's changes and asks to it, keep what it already holds, and mark what is now done. Make a new doc only when there is no earlier one. When the doc now covers every point in the section, move the section's \"built\" line to the end, after the last point, so it does not sit between points; if it covers only some, leave the line after the last point it covers.",
            ]
          : []),
        "",
        `Build it. A new doc you write is kept in the folder as you make it; a change to an existing doc lands or waits for the person by the thread's mode, as you're told each turn. ${AS_CLAUDE_CODE} When you're done, report what you did (no progress notes), each change with its path relative to the folder (never a working copy's, never absolute) or link, then your guesses, each marked as a guess, then the section's remaining steps as next steps, if you built only one. Last, propose the section's text with a short line at its end saying it was built and where the work is, as an edit to your working copy.`,
        "",
        report(note),
      ].join("\n") + adds(note)
    );
  if (host === "map")
    return (
      [
        `Check the box "${section}" on the map: test each claim it makes against what it links to or names, and what you can look up with your own tools. Read only; change nothing, on the map or anywhere else.`,
        "",
        "Reply with each claim and whether it holds, is wrong, is unsupported (nothing to test it against) or is missing (something the sources say that the box should), with the source you checked and a one-line note. Then two or three sentences on what matters most.",
      ].join("\n") + adds(note)
    );
  return (
    [
      `Check the section "${section}": test each claim it makes against what it links to or names, such as files, docs, code, data or pages. Read only; change nothing.`,
      "",
      "Then report with Anur's anur_report_check tool: every claim, whether it holds, is wrong, is unsupported (nothing to test it against) or is missing (something the sources say that the section should), with the source you checked, a one-line note, and whether it is about a fact or about wording (a spelling, grammar or format slip). If anything is wrong or missing, include the section's corrected text: change only those claims, and keep every other line word for word, even one you'd word better. The report shows as a table; your reply after it is two or three sentences on what matters most, not the claims again.",
    ].join("\n") + adds(note)
  );
}

/**
 * /plan on a box (31.7): the tasks that get it done, offered as options the
 * person keeps or drops; a kept one becomes a task box with ◌. Nothing runs
 * here: a task runs when the person runs it.
 */
export function planPrompt(section: string, note: string, host: RunHost = "doc"): string {
  const where = host === "doc" ? "the doc's map" : "the map";
  const from = host === "doc" ? "the section and the doc already say" : "the map already says";
  const change = host === "doc" ? "don't edit the doc" : "don't change the map";
  return [
    `/plan on ${where}: propose the tasks that get "${section}" done.${note ? ` The person adds: ${note}` : ""}`,
    "",
    `Offer them with ${OFFER[host]}, in the order they'd be done. Each is one task: a short title that starts with a verb and names the tool it's done in when there is one (Gmail, Google Calendar, Figma, Linear, GitHub, Slack, Notion, Google Docs and so on), as in "Email Arjun the beta link" or "Mock the onboarding screens in Figma"; and a line or two of text on what it does, what it needs and what it waits on. Plan from what ${from}; don't invent people or dates they don't name. Give a task a \`due\` (YYYY-MM-DD) only when they name when it's due. Three to eight tasks, each one sitting's work.`,
    "",
    `Don't do any of them, and ${change}: the person keeps the tasks they want, each becomes a task on the map, and a task runs only when they run it. Keep your reply to a sentence or two; the tasks carry the plan.`,
  ].join("\n");
}

/**
 * Asked from the map, as /deeper (31.5): its answers come back as options the
 * person keeps or drops, each kept one a short box under the one asked on.
 */
export function askPrompt(question: string, host: RunHost = "doc"): string {
  const where =
    host === "doc"
      ? "the doc's map, as a question under this section"
      : "the map, as a question on this thread's box";
  const kept =
    host === "doc"
      ? "each as its own short subsection under this section"
      : "each as its own box under that box";
  return [
    question,
    "",
    `The person asked this on ${where}. Answer it by offering the answers with ${OFFER[host]}: each a title of a few words and a line or two of text. The person keeps any of them, ${kept}, and drops the rest. Keep your reply to a sentence or two; the options carry the answer.`,
  ].join("\n");
}

/** A run's state on the map (Mock 10), from how its agent said it ended. */
export function outcomeState(
  outcome: RunOutcome,
  did: string,
): { state: "done" | "needs" | "failed"; detail: string } {
  const state = (
    {
      done: "done",
      partial: "needs",
      needs_you: "needs",
      nothing: "done",
      blocked: "failed",
    } as const
  )[outcome.kind];
  const fallback = {
    done: did,
    partial: "Not finished",
    needs_you: "Needs you",
    nothing: "Nothing to do",
    blocked: "Blocked",
  }[outcome.kind];
  return { state, detail: (outcome.note || fallback || "Done").slice(0, 60) };
}

/**
 * The status a run leaves on its box, the field a person sets by hand: done ✅,
 * blocked ⛔, nothing to do left as it was, anything else still 🚧.
 */
export function statusAfterRun(
  outcome: RunOutcome["kind"],
  before: SectionStatus | null,
): SectionStatus | null {
  return outcome === "done"
    ? "done"
    : outcome === "blocked"
      ? "blocked"
      : outcome === "nothing"
        ? before
        : "in_progress";
}

/** An agent's closing reply that opens by saying the work wasn't done ("I couldn't build the funnel…"). */
export const COULD_NOT =
  /^\W*(?:I\s+)?(?:couldn['’]t|could not|can['’]t|cannot|wasn['’]t able|was unable|haven['’]t|have not|didn['’]t|did not)\b/i;

/** A step as a person reads it on a box: "PostHog: exec", not "mcp__claude_ai_PostHog__exec". */
export function stepName(title: string): string {
  // Anur's own tools read as what they did.
  const own = /^mcp__(?:anur|map)__(?:anur_)?(\w+)/.exec(title)?.[1];
  if (own) {
    const words = own.replace(/_/g, " ");
    return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
  }
  const m = /^mcp__(?:claude_ai_)?([A-Za-z0-9-]+?)__([A-Za-z0-9_-]+)/.exec(title);
  if (m)
    return `${(m[1] ?? "").replace(/_/g, " ")}: ${(m[2] ?? "").replace(/_/g, " ")}`.slice(0, 40);
  // A tool's own title reads as a step ("Read Plan.md"); a shell command is
  // just its text, which means nothing on a map pill.
  if (/^[A-Z][a-z]+(?:\s|$)/.test(title)) return title.slice(0, 40);
  return "Running a command";
}

/** A tool of the person's own services, not Anur's: what "in services" counts. */
export const isServiceStep = (title: string) => /^mcp__(?!anur__|map__)/.test(title);
