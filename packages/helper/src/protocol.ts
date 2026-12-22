/**
 * What the page and the helper say to each other, and the map's tools. No Node
 * in this file: the page imports it.
 */
import {
  RUN_ACTION,
  RUN_ACTION_DESCRIPTION,
  RunActionInput,
} from "../../desktop/src/shared/run-action-tool.ts";
import { SPACE_CALLS } from "../../desktop/src/shared/space-calls.ts";
import { z } from "zod";
import {
  OfferedOptions,
  REPORT_RUN_DESCRIPTION,
  ReportRunInput,
  TITLE_MAX,
  LIST_INPUTS_DESCRIPTION,
  ListInputsInput,
  READ_INPUT_DESCRIPTION,
  ReadInputInput,
} from "../../core/src/runs/agent-tools.ts";

export const SUBPROTOCOL = "anur-map.1";
export const DEFAULT_PORT = 4388;
/** Raised when the page needs something an older helper doesn't send. */
export const PROTOCOL_VERSION = 3;

/**
 * The oldest Anur Connect this page works with, by the app's own version. A
 * page that needs something newer raises it here, and says which (34.1).
 */
export const MIN_CONNECT = "0.4.2";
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
      options: OfferedOptions,
    }),
  },
  anur_report_run: {
    description: REPORT_RUN_DESCRIPTION,
    input: ReportRunInput,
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
  anur_list_inputs: { description: LIST_INPUTS_DESCRIPTION, input: ListInputsInput },
  anur_read_input: { description: READ_INPUT_DESCRIPTION, input: ReadInputInput },
  /** The app's own actions, as the Mac app's agent has them (shared/run-action-tool.ts). */
  [RUN_ACTION]: { description: RUN_ACTION_DESCRIPTION, input: RunActionInput },
  name_thread: {
    description:
      "Name this thread in two to five words, for its label on the map. Once, in a new thread, along with your first other tool call.",
    input: z.object({ name: z.string().min(1).max(TITLE_MAX).describe("Two to five words") }),
  },
} as const;
export type ToolName = keyof typeof TOOLS;

export const ToolCall = z.discriminatedUnion("name", [
  z.object({ name: z.literal("read_map"), args: TOOLS.read_map.input }),
  z.object({ name: z.literal("change_map"), args: TOOLS.change_map.input }),
  z.object({ name: z.literal("offer_options"), args: TOOLS.offer_options.input }),
  z.object({ name: z.literal("name_thread"), args: TOOLS.name_thread.input }),
  z.object({ name: z.literal(RUN_ACTION), args: TOOLS[RUN_ACTION].input }),
  z.object({ name: z.literal("anur_report_run"), args: TOOLS.anur_report_run.input }),
  z.object({ name: z.literal("ask_permission"), args: TOOLS.ask_permission.input }),
  z.object({ name: z.literal("anur_list_inputs"), args: TOOLS.anur_list_inputs.input }),
  z.object({ name: z.literal("anur_read_input"), args: TOOLS.anur_read_input.input }),
]);
export type ToolCall = z.infer<typeof ToolCall>;

const MAP_MAX = 500_000;
export const USED_TEXT_MAX = 20_000;
export const INPUTS_TEXT_MAX = 50_000;

/**
 * A file the page couldn't read itself, such as a scanned PDF or an image
 * (35.7): its bytes, base64, for Connect to keep beside the chat and hand the
 * agent by path, as the Mac app hands it one. Up to 15 MB each, five a turn.
 */
export const FILE_DATA_MAX = 20_000_000;
export const Attached = z.object({
  name: z
    .string()
    .min(1)
    .max(200)
    // No folder in it: Connect refuses one, and the NUL byte too.
    .regex(/^[^/\\:]+$/),
  data: z.string().max(FILE_DATA_MAX),
});
/** The most a page's message may be: a map and a turn's files (35.7). */
export const MESSAGE_MAX = 40_000_000;

/** Claude Code's permission modes, as its `--permission-mode` names them; Manual is "default". */
export const MODES = ["default", "acceptEdits", "plan", "auto", "bypassPermissions"] as const;
export const Mode = z.enum(MODES);
export type Mode = z.infer<typeof Mode>;
/** An effort level, as Claude Code's `--effort` names it: low, medium, high, xhigh, max. */
export const Effort = z.string().regex(/^[a-z]{1,20}$/);
/** The permission tool's name as Claude Code is given it. */
export const PERMISSION_TOOL = "mcp__map__ask_permission";

/** One of an agent's own choices picked, by its ID, as the Mac app sends them (34.5). */
const Pick = z.object({
  id: z.string().regex(/^[A-Za-z0-9._-]{1,60}$/),
  value: z.string().max(200),
});

/** An agent's own choice for a session, as the agent host reads it (34.5). */
export const SessionChoice = z.object({
  id: z.string(),
  name: z.string(),
  current: z.string(),
  choices: z
    .array(z.object({ value: z.string(), name: z.string(), description: z.string().nullable() }))
    .max(100),
});

/** Voice mode's calls, as the Mac app's `voice:*`. */
export const VOICE_CALLS = [
  "status",
  "set",
  "warm",
  "hear",
  "listen",
  "speak",
  "finished",
] as const;
export type VoiceCall = (typeof VOICE_CALLS)[number];
/** Those a Connect with voice mode answers when it doesn't say (`voiceCalls`): one from before it did. */
export const FIRST_VOICE_CALLS: readonly string[] = [
  "status",
  "set",
  "warm",
  "hear",
  "listen",
  "speak",
];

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
    /** The agent's own session to resume, as it named it (34.11): Claude Code's are UUIDs, other agents' needn't be. */
    session: z
      .string()
      .regex(/^[A-Za-z0-9._-]{1,128}$/)
      .nullable(),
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
    /** The agent the chat runs on (34.5); Connect's default when left out, or when it's off. */
    agent: z
      .string()
      .regex(/^[a-z0-9-]{1,40}$/)
      .optional(),
    /** The agent's own choices picked, by ID (34.5); mode, model and effort stand in when left out. */
    options: z.array(Pick).max(20).optional(),
    /** Files for the agent to read itself (35.7), to a Connect that says it takes them. */
    files: z.array(Attached).max(5).optional(),
    /** A thinking chat, not an Execute or Check: it gets the Mac's thinking chats' tools; left out, all of them. */
    thinking: z.boolean().optional(),
    /** What the agent used in this thread, for a session started fresh (core's usedText). */
    used: z.string().max(USED_TEXT_MAX).optional(),
    /**
     * The folder on this Mac the map's doc is in, and the doc's path in it (Design - Web
     * Spaces): the agent runs there, if it's one the person chose in Connect.
     */
    space: z.string().min(1).max(4096).optional(),
    doc: z.string().min(1).max(1024).optional(),
    /** Inputs earlier threads on this box or above picked up (core's inputsBlock). */
    inputs: z.string().max(INPUTS_TEXT_MAX).optional(),
    /** Whether `inputs` changed since this thread's agent was last sent them. */
    inputsChanged: z.boolean().optional(),
  }),
  z.object({ type: z.literal("stop"), turn: z.uuid() }),
  z.object({ type: z.literal("check-agent") }),
  /** Update Anur Connect now (34.2): it answers with `update` messages, each step as it goes. */
  z.object({ type: z.literal("update") }),
  /** An agent switched on or off for chats, kept by Connect (34.3); it answers with `agent`. */
  z.object({
    type: z.literal("set-agent"),
    id: z.string().regex(/^[a-z0-9-]{1,40}$/),
    on: z.boolean(),
  }),
  /**
   * An agent's own choices for a new session, its mode, model and effort among
   * them, with `picks` set first (34.5): the agent host reads them as it does for
   * the Mac app. Connect answers with `options`, the same `request`.
   */
  z.object({
    type: z.literal("probe"),
    agent: z.string().regex(/^[a-z0-9-]{1,40}$/),
    picks: z.array(Pick).max(20).optional(),
    request: z.uuid(),
  }),
  /** The agent new chats start on (34.3); it answers with `agent`. */
  z.object({ type: z.literal("set-default"), id: z.string().regex(/^[a-z0-9-]{1,40}$/) }),
  /** The agent's own sign-in, which opens the browser by itself. */
  z.object({ type: z.literal("sign-in") }),
  z.object({
    type: z.literal("tool-result"),
    call: z.uuid(),
    ok: z.boolean(),
    text: z.string().max(MAP_MAX + 2_000),
  }),
  /**
   * One of the Mac app's own requests, by its name in `ipc-contract.ts`, for a space
   * on this Mac (Design - Web Spaces): sent only to a Connect whose `ready` lists it
   * in `calls`. Connect answers with `reply`, the same `id`.
   */
  z.object({
    type: z.literal("call"),
    id: z.string().min(1).max(64),
    channel: z.enum(SPACE_CALLS),
    request: z.record(z.string(), z.unknown()),
  }),
  /**
   * One of voice mode's calls, as the Mac app's `voice:*` (status, set, warm, hear,
   * listen, speak, finished) with the same arguments; Connect answers with `voice`, the same `id`.
   * Only those it lists (`voiceCalls`): it closes the connection on one it doesn't know.
   */
  z.object({
    type: z.literal("voice"),
    id: z.string().min(1).max(64),
    call: z.enum(VOICE_CALLS),
    args: z.record(z.string(), z.unknown()),
  }),
]);
export type ToHelper = z.infer<typeof ToHelper>;
export type Ask = Extract<ToHelper, { type: "ask" }>;

/** `old`: installed, but older than Anur can run (34.1). */
export const AgentState = z.enum(["ready", "missing", "signed-out", "old"]);
export type AgentState = z.infer<typeof AgentState>;

/** The agent the helper runs: the page names it only from this. */
export const AgentInfo = z.object({
  id: z.string(),
  name: z.string(),
  state: AgentState,
  /** Its version, when it's installed. */
  version: z.string().max(40).optional(),
  /** Whether Connect can run chats on it now (34.3). */
  runs: z.boolean().optional(),
  /** Whether it's switched on for chats, as Connect keeps it (34.3). */
  on: z.boolean().optional(),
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
    /** The agent chats run on; every agent page reads this one. */
    agent: z.union([AgentInfo, AgentState]),
    /** Every agent Anur supports, found on this Mac or not (34.1); missing from an older Connect. */
    agents: z.array(AgentInfo).max(8).optional(),
    /** Anur Connect's own version, as `MIN_CONNECT` names one; missing from an older Connect. */
    app: z.string().max(40).optional(),
    /** Whether it can update itself when the page asks (34.2): not from the disk image or a dev build. */
    updates: z.boolean().optional(),
    /** The agent new chats start on (34.3). */
    default: z.string().max(40).optional(),
    /** A newer Anur Connect its updater has seen (34.3). */
    newer: z.string().max(40).optional(),
    /** It reads an agent's own choices when the page asks (34.5); an older Connect refuses `probe`. */
    probes: z.boolean().optional(),
    /** It keeps files a turn brings for its agent to read (35.7); an older Connect drops them. */
    files: z.boolean().optional(),
    /** It hears and speaks for voice mode, with the Mac app's models; an older Connect can't. */
    voice: z.boolean().optional(),
    /** Voice mode's calls it answers; an older Connect doesn't say, and has `FIRST_VOICE_CALLS`. */
    voiceCalls: z.array(z.string().max(60)).max(50).optional(),
    /** The Mac app's requests it answers for a space (`call`); none from an older Connect. */
    calls: z.array(z.string().max(60)).max(200).optional(),
  }),
  /** A `call`'s answer: the Mac app's response for that request, or why there is none. */
  z.object({
    type: z.literal("reply"),
    id: z.string(),
    response: z.unknown().optional(),
    error: z.string().optional(),
  }),
  /** One of the Mac app's events for this page's space, by its name in `ipc-contract.ts`. */
  z.object({ type: z.literal("event"), channel: z.string().max(60), payload: z.unknown() }),
  /** A chat's session, its own choices as they stand, as the Mac app shows a thread's (34.5). */
  z.object({
    type: z.literal("session-options"),
    turn: z.string(),
    options: z.array(SessionChoice).max(20),
  }),
  /** An agent's own choices, as `probe` asked; empty when it couldn't read them (34.5). */
  z.object({
    type: z.literal("options"),
    agent: z.string(),
    options: z.array(SessionChoice).max(20),
    request: z.string().optional(),
  }),
  /**
   * How an update the page asked for stands (34.2). After `restarting` the
   * socket closes, and the new Connect pairs again by itself.
   */
  z.object({
    type: z.literal("update"),
    phase: z.enum([
      "checking",
      "downloading",
      "waiting",
      "restarting",
      "latest",
      "failed",
      "unsupported",
    ]),
    version: z.string().max(40).optional(),
  }),
  z.object({
    type: z.literal("agent"),
    agent: z.union([AgentInfo, AgentState]),
    agents: z.array(AgentInfo).max(8).optional(),
    default: z.string().max(40).optional(),
  }),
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
    /** On a finished step, the tool's own name, input and output, so the page keeps what it brought in. */
    name: z.string().max(300).optional(),
    input: z.unknown().optional(),
    output: z.unknown().optional(),
  }),
  /** A turn's call as written so far (change_map, offer_options), shown till the call lands. */
  z.object({
    type: z.literal("draft"),
    turn: z.string(),
    tool: z.string().max(100),
    args: z.record(z.string(), z.unknown()),
  }),
  z.object({
    type: z.literal("done"),
    turn: z.string(),
    stopped: z.boolean(),
    error: z.string().nullable(),
  }),
  /** The turn's tokens, as the agent reported them at its end; before its `done`. */
  z.object({
    type: z.literal("usage"),
    turn: z.string(),
    input: z.number().int().nonnegative(),
    output: z.number().int().nonnegative(),
    cacheRead: z.number().int().nonnegative(),
    cacheWrite: z.number().int().nonnegative(),
  }),
  /** The session's context in use and its model's window: first as a turn starts. */
  z.object({
    type: z.literal("context"),
    turn: z.string(),
    used: z.number().int().nonnegative(),
    size: z.number().int().nonnegative(),
  }),
  /** A voice call's answer: what the Mac app's `voice:*` gives, or why there is none. */
  z.object({
    type: z.literal("voice"),
    id: z.string(),
    result: z.unknown().optional(),
    error: z.string().optional(),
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
