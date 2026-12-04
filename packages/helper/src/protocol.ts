/**
 * What the page and the helper say to each other, and the map's tools. No Node
 * in this file: the page imports it.
 */
import { z } from "zod";
import { OUTCOMES } from "../../core/src/runs/runs.ts";

export const SUBPROTOCOL = "anur-map.1";
export const DEFAULT_PORT = 4388;
/** Raised when the page needs something an older helper doesn't send. */
export const PROTOCOL_VERSION = 3;
/** How long the helper's link pairs a page. */
export const CODE_MS = 10 * 60 * 1000;
/** How a pairing code and a paired token travel: as a subprotocol, never in the address. */
export const codeProtocol = (code: string) => `code.${code}`;
export const tokenProtocol = (token: string) => `token.${token}`;

const BoxPath = z
  .array(z.string().min(1).max(300))
  .min(1)
  .max(8)
  .describe('A box by its names from the title down, such as ["Trip", "Where", "Lisbon"]');
const Name = z.string().min(1).max(120).describe("The box's name: a few words, one line");
const Text = z.string().max(20_000);

export const MapChange = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("add"),
    parent: BoxPath,
    name: Name,
    text: Text.optional().describe("The box's own text, in Markdown, without headings"),
  }),
  z.object({ op: z.literal("rename"), box: BoxPath, name: Name }),
  z.object({
    op: z.literal("write"),
    box: BoxPath,
    text: Text.describe("Replaces the box's own text. Markdown, without headings"),
  }),
  z.object({ op: z.literal("move"), box: BoxPath, parent: BoxPath }),
  z.object({ op: z.literal("delete"), box: BoxPath }),
]);
export type MapChange = z.infer<typeof MapChange>;

export const TOOLS = {
  read_map: {
    description: "Read the map as it is right now, as Markdown: each heading is a box.",
    input: z.object({}),
  },
  change_map: {
    description:
      "Change the map. The changes land in order, as one step the person can undo: all of them, or none. A later change sees the earlier ones, so a box added first can be the parent of the next.",
    input: z.object({ changes: z.array(MapChange).min(1).max(200) }),
  },
  offer_options: {
    description:
      "Offer the person choices. They show faint on the map under this thread's box (under the option it explores, in an explore thread), with one line naming them in the thread; the person keeps or drops each one. One call for each choice. Don't also add the options to the map or list them in your reply.",
    input: z.object({
      choice: Name.optional().describe(
        'What these choose between, in a few words, such as "Where to stay"; the ones kept go under a box of that name. Leave it out when they are ideas or tasks for the box itself.',
      ),
      options: z
        .array(
          z.object({
            title: Name.describe("A few words that tell this option apart"),
            text: Text.describe("The box's text if it's added, in Markdown, without headings"),
            why: z
              .string()
              .max(120)
              .describe("One short line, under eight words, on what sets it apart"),
          }),
        )
        .min(2)
        .max(6),
    }),
  },
  anur_report_run: {
    description:
      "Report how this Execute ended, last, once: it sets the task's status on the map. done: everything the box asked for is done. partial: some is done and some is left; say what. needs_you: it waits on the person: something made ready but not sent, because the box asked for a draft or you'd have had to guess who gets it, or something only they can do (a sign-in, a missing file); say exactly what. nothing: there was nothing to do. blocked: it couldn't be done; say why. With needs_you, `send` names what is ready to go out, such as \"the Gmail draft to Arjun\": the person sends it with Send.",
    input: z.object({
      outcome: z.enum(OUTCOMES),
      note: z.string().max(500).describe("One line on what was done, or what's left and why."),
      send: z
        .string()
        .max(300)
        .optional()
        .describe("With needs_you: what is ready to go out and waits for the person's Send."),
    }),
  },
  ask_permission: {
    description:
      "Anur Connect's own: Claude Code asks the person here before a tool runs, in the mode they picked. Never call it yourself.",
    input: z.object({
      tool_name: z.string().max(300),
      input: z.record(z.string(), z.unknown()),
      tool_use_id: z.string().max(300).optional(),
    }),
  },
  name_thread: {
    description:
      "Name this thread in two to five words, for its label on the map. Once, in a new thread, along with your first other tool call.",
    input: z.object({ name: Name }),
  },
} as const;
export type ToolName = keyof typeof TOOLS;

export const ToolCall = z.discriminatedUnion("name", [
  z.object({ name: z.literal("read_map"), args: TOOLS.read_map.input }),
  z.object({ name: z.literal("change_map"), args: TOOLS.change_map.input }),
  z.object({ name: z.literal("offer_options"), args: TOOLS.offer_options.input }),
  z.object({ name: z.literal("name_thread"), args: TOOLS.name_thread.input }),
  z.object({ name: z.literal("anur_report_run"), args: TOOLS.anur_report_run.input }),
  z.object({ name: z.literal("ask_permission"), args: TOOLS.ask_permission.input }),
]);
export type ToolCall = z.infer<typeof ToolCall>;

const MAP_MAX = 500_000;

/** Claude Code's permission modes, as its `--permission-mode` names them; Manual is "default". */
export const MODES = ["default", "acceptEdits", "plan", "auto", "bypassPermissions"] as const;
export const Mode = z.enum(MODES);
export type Mode = z.infer<typeof Mode>;
/** An effort level, as Claude Code's `--effort` names it: low, medium, high, xhigh, max. */
export const Effort = z.string().regex(/^[a-z]{1,20}$/);
/** The permission tool's name as Claude Code is given it. */
export const PERMISSION_TOOL = "mcp__map__ask_permission";

export const ToHelper = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ask"),
    turn: z.uuid(),
    message: z.string().min(1).max(100_000),
    map: z.string().max(MAP_MAX),
    /** Whether the map changed since the agent last saw it. */
    changed: z.boolean(),
    selected: z.array(z.string().max(300)).max(8).nullable(),
    /** The box the thread is on; null once that box is gone. */
    about: z.array(z.string().max(300)).max(8).nullable(),
    session: z.uuid().nullable(),
    /** What was said so far, for when the session can't be resumed. */
    history: z
      .array(z.object({ who: z.enum(["person", "agent"]), text: z.string().max(20_000) }))
      .max(60),
    /** The mode picked under the Ask box (32.5): what asks first, as in Claude Code. */
    mode: Mode,
    /** The model picked there; null for the person's own default. */
    model: z
      .string()
      .regex(/^[a-z0-9.[\]-]{1,60}$/i)
      .nullable(),
    /** The effort picked there, as `--effort` names it; null or left out for the person's own. */
    effort: Effort.nullable().optional(),
  }),
  z.object({ type: z.literal("stop"), turn: z.uuid() }),
  z.object({ type: z.literal("check-agent") }),
  /** The agent's own sign-in, which opens the browser by itself. */
  z.object({ type: z.literal("sign-in") }),
  z.object({
    type: z.literal("tool-result"),
    call: z.uuid(),
    ok: z.boolean(),
    text: z.string().max(MAP_MAX + 2_000),
  }),
]);
export type ToHelper = z.infer<typeof ToHelper>;
export type Ask = Extract<ToHelper, { type: "ask" }>;

export const AgentState = z.enum(["ready", "missing", "signed-out"]);
export type AgentState = z.infer<typeof AgentState>;

/** The agent the helper runs: the page names it only from this. */
export const AgentInfo = z.object({
  id: z.string(),
  name: z.string(),
  state: AgentState,
  /** Where to get it, for a person who hasn't. */
  install: z.url(),
  /** Its own models, by its own names, when ready: the page's model menu. */
  models: z
    .array(
      z.object({
        value: z.string(),
        name: z.string(),
        description: z.string(),
        /** Its effort levels, lowest first; left out for a model with none. */
        efforts: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  /** The mode it starts in by its own settings: a new chat's, until one is picked. */
  mode: Mode.optional(),
});
export type AgentInfo = z.infer<typeof AgentInfo>;

export const ToPage = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ready"),
    token: z.string(),
    /** Missing from a first helper, which the page asks to be updated. */
    version: z.number().optional(),
    agent: z.union([AgentInfo, AgentState]),
  }),
  z.object({ type: z.literal("agent"), agent: z.union([AgentInfo, AgentState]) }),
  z.object({
    type: z.literal("session"),
    turn: z.string(),
    session: z.string(),
    resumed: z.boolean(),
  }),
  z.object({ type: z.literal("text"), turn: z.string(), text: z.string() }),
  /** A new message in the same turn: a new paragraph. */
  z.object({ type: z.literal("message"), turn: z.string() }),
  z.object({ type: z.literal("tool"), turn: z.string(), call: z.string(), tool: ToolCall }),
  /** One of the agent's own steps (32.5): a tool of its own or a connector's, started or ended. */
  z.object({
    type: z.literal("step"),
    turn: z.string(),
    id: z.string(),
    title: z.string(),
    status: z.enum(["running", "completed", "failed"]),
  }),
  z.object({
    type: z.literal("done"),
    turn: z.string(),
    stopped: z.boolean(),
    error: z.string().nullable(),
  }),
]);
export type ToPage = z.infer<typeof ToPage>;

/**
 * A tool call the page can't read, answered at once so the agent can try again
 * rather than wait: Anur Connect passes the agent's calls on unchecked.
 */
export function notUnderstood(raw: unknown): Extract<ToHelper, { type: "tool-result" }> | null {
  const sent = z
    .object({ type: z.literal("tool"), call: z.string(), tool: z.unknown() })
    .safeParse(raw);
  if (!sent.success) return null;
  const read = ToolCall.safeParse(sent.data.tool);
  if (read.success) return null;
  return {
    type: "tool-result",
    call: sent.data.call,
    ok: false,
    text: `Not understood: ${z.prettifyError(read.error)}`,
  };
}
