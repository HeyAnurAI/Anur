/**
 * The agent tools both hosts give the person's agent: on the Mac through Anur's
 * MCP server (agent/tool-list.ts), on the web through Anur Connect
 * (helper/protocol.ts). Each tool's inputs, limits, how its arguments are read
 * and what it answers are defined once here, so a change to one is a change to
 * both. Only the tool's name and its wording about where things land differ by
 * host: a doc's sections on the Mac, the one map's boxes on the web.
 */
import { z } from "zod";
import { OUTCOMES, REPORT_RUN, type RunOutcome } from "./runs.ts";

/** As many options as one offer takes: a /plan runs to eight tasks (found 2026-12-04). */
export const OPTIONS_MAX = 8;
/** A title on the map, an option's or a thread's: a few words on one line. */
export const TITLE_MAX = 80;
const WHY_MAX = 90;
const NOTE_MAX = 300;
const SEND_MAX = 200;

/** One option offered faint on the map: its title, its text if kept, and what sets it apart. */
export const OfferedOption = z.object({
  title: z.string().min(1).max(TITLE_MAX).describe("A few words that tell this option apart"),
  text: z
    .string()
    .min(1)
    .max(20_000)
    .describe("The text if this option is kept, in Markdown, without a heading"),
  why: z.string().max(WHY_MAX).describe("One short line, under eight words, on what sets it apart"),
  due: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(
      "For a task, when it's due as YYYY-MM-DD, only when the person or the notes name a date",
    ),
});
export type OfferedOption = z.infer<typeof OfferedOption>;
export const OfferedOptions = z.array(OfferedOption).min(2).max(OPTIONS_MAX);

/**
 * The options as an agent sent them, read leniently: the ones with text, trimmed
 * to the limits above, up to OPTIONS_MAX. Fewer than two is an error.
 */
export function readOptions(raw: unknown): OfferedOption[] | { error: string } {
  const list = Array.isArray(raw) ? (raw as unknown[]) : [];
  const options = list
    .map((o) => (o ?? {}) as { title?: unknown; text?: unknown; why?: unknown; due?: unknown })
    .filter((o) => typeof o.text === "string" && o.text.trim() !== "")
    .slice(0, OPTIONS_MAX)
    .map((o, i) => ({
      title:
        typeof o.title === "string" && o.title.trim()
          ? oneLine(o.title).slice(0, TITLE_MAX)
          : `Option ${String(i + 1)}`,
      text: (o.text as string).trim(),
      why: typeof o.why === "string" ? oneLine(o.why).slice(0, WHY_MAX) : "",
      // A task's due date (35.4), kept only as a real date.
      ...(typeof o.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.due) ? { due: o.due } : {}),
    }));
  return options.length < 2
    ? { error: "Offer at least two options, each with its text." }
    : options;
}

export const REPORT_RUN_DESCRIPTION =
  "Report how this Execute ended, last, once: it sets the task's status on the map. done: everything the box asked for is done. partial: some is done and some is left; say what. needs_you: it waits on the person: something made ready but not sent, because the box asked for a draft or you'd have had to guess who gets it, or something only they can do (a sign-in, a missing file); say exactly what. nothing: there was nothing to do. blocked: it couldn't be done; say why. With needs_you, `send` names what is ready to go out, such as \"the Gmail draft to Arjun\": the person sends it with Send.";

export const ReportRunInput = z.object({
  outcome: z.enum(OUTCOMES),
  note: z.string().max(500).describe("One line on what was done, or what's left and why."),
  send: z
    .string()
    .max(300)
    .optional()
    .describe("With needs_you: what is ready to go out and waits for the person's Send."),
});

/** anur_report_run's arguments, read the same on both hosts. */
export function readReportRun(raw: unknown): RunOutcome | { error: string } {
  const a = (raw ?? {}) as { outcome?: unknown; note?: unknown; send?: unknown };
  const kind = OUTCOMES.find((o) => o === a.outcome);
  if (!kind) return { error: `Say how it ended: ${OUTCOMES.join(", ")}.` };
  const send =
    kind === "needs_you" && typeof a.send === "string" && a.send.trim()
      ? a.send.trim().slice(0, SEND_MAX)
      : null;
  return { kind, note: typeof a.note === "string" ? a.note.trim().slice(0, NOTE_MAX) : "", send };
}

/** What anur_report_run answers: the status the box now shows. */
export function reportRunAnswer(run: RunOutcome): string {
  const says = {
    done: "done (✅)",
    partial: "in progress, with what's left (🚧)",
    needs_you: run.send ? `waiting for the person to send ${run.send}` : "waiting on the person",
    nothing: "as it was: there was nothing to do",
    blocked: "blocked (⛔)",
  }[run.kind];
  return `The box now reads ${says}.`;
}

/** A thread's name as the agent gave it: one line, or null when there's none. */
export function readThreadName(raw: unknown): string | null {
  const name = typeof raw === "string" ? oneLine(raw).slice(0, TITLE_MAX) : "";
  return name || null;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** A tool's inputs as the JSON Schema an MCP server lists. */
export function toolSchema(input: z.ZodType): Record<string, unknown> {
  const { $schema: _, ...schema } = z.toJSONSchema(input) as Record<string, unknown>;
  return schema;
}

/** The tools both hosts have, by each host's name for them (the parity test holds them to it). */
export const SHARED_TOOLS = [
  { mac: REPORT_RUN, web: REPORT_RUN },
  { mac: "anur_offer_options", web: "offer_options" },
  { mac: "anur_name_thread", web: "name_thread" },
] as const;
