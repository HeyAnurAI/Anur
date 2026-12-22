/**
 * The one map while it's open: its hidden editor, which is the only writer of
 * its Markdown, its threads, and the turns under way. The desktop's side chat
 * reads and drives the threads through the bridge (32.3), as on the Mac.
 */
import {
  buildSectionTree,
  defaultIcon,
  marksEdit,
  rollUp,
  rollUpEdits,
  rolledUp,
  statusChanged,
  withIssueMarks,
  type IssueMarks,
  next,
  usageLimit,
  optionsSoFar,
  readOptions,
  readRunReport,
  readThreadName,
  runReportAnswer,
  runStart,
  sectionBody,
  tasksUnder,
  stepName,
  type EarlierStep,
  type PersonIcon,
  type Purpose,
  type SectionColor,
  type SectionPriority,
  type SectionStatus,
  type SectionTree,
} from "@anur/core";
import {
  INPUTS_TEXT_MAX,
  MODES,
  USED_TEXT_MAX,
  type Ask,
  type Mode,
  type ToolCall,
  type ToPage,
} from "@anur/helper/protocol";
import { docHistory } from "../../desktop/src/renderer/src/editor/map-history.ts";
import { EditorState, Transaction, type ChangeDesc, type TransactionSpec } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { changesFor, FILE, fitsInBox } from "./agent-changes.ts";
import { draftEnd, draftStep, heldWhileDrafting, type Drafting } from "./map-draft.ts";
import { nextBoxes, TITLE_ID, type Kept } from "./box-ids.ts";
import { carriedFor, inputsText, keepStep, listInputs, readInput, usedOf } from "./carried.ts";
import { connectHelper, readyAgent, type Link } from "./connection.ts";
import { voiceMessage, voiceTold } from "../../desktop/src/shared/voice-ask.ts";
import { RUN_ACTION, runActionAnswer } from "../../desktop/src/shared/run-action-tool.ts";
/** A reply arriving piece by piece, or a step starting or ending: the Mac's `thread:event` of these kinds. */
export type StreamEvent =
  | { kind: "text"; thread: string; turn: string; text: string }
  | { kind: "tool"; thread: string; turn: string; toolUse: string; title: string; status: string };
/** An agent's action for the page to run, as the Mac app's `actions:run`. */
export type ActionAsk = {
  id: string;
  action: string;
  value: string | null;
  text: string | null;
  boxes: string[];
};
import type { AgentInfo, VoiceCall } from "@anur/helper/protocol";
import type { SpaceCall } from "../../desktop/src/shared/space-calls.ts";
import type { Item, Options, Saved, Thread } from "./saved.ts";
import { track } from "../../desktop/src/renderer/src/usage.ts";
import { toolClock, turnLabels, type UsageEvents } from "@anur/services/usage-events";
import {
  explorePrompt,
  findOption,
  keptOf,
  optionsItem,
  viewOf,
  waitsOnOption,
} from "./threads.ts";

import {
  markdownSupport,
  pageUpdates,
  questionName,
  templateBody,
  UNNAMED,
  withNotes,
  withTemplate,
  type InkStroke,
  type MapTemplate,
  type Notes,
  type Upload,
  type SessionOption,
  type ThreadView,
} from "./shared.ts";

const SAVE_MS = 300;
const ITEMS_MAX = 500;
/** What a new session is told of the chat before it. */
const HISTORY_ITEMS = 30;
/** The mode and model last picked, for the next new chat. */
const PICKS = "anur-map.picks";

export type Turn = {
  id: string;
  thread: string;
  since: number;
  firstAt?: number;
  /** Its tokens and context, as Anur Connect passes the agent's reports on. */
  tokens?: { used: number; cached: number };
  contextStart?: number;
  contextEnd?: number;
  /** Its tool calls, timed, for the perf event. */
  clock?: ReturnType<typeof toolClock>;
  /** What it was sent to run on, for the perf event. */
  labels?: Omit<UsageEvents["perf.turn"], "ms" | "first_ms">;
};

/** One of the agent's permission prompts, waiting on the person (32.6), as the side chat shows it. */
export type Prompt = {
  kind: "permission";
  thread: string;
  request: string;
  title: string;
  options: { id: string; name: string; kind: string }[];
  plan?: string | null;
  /** What the tool was asked to do, given back as it was when allowed. */
  input: Record<string, unknown>;
  turn: string;
};

export type Shown = {
  /** Null before there's a map. */
  text: string | null;
  tree: SectionTree | null;
  boxes: readonly Kept[];
  selected: number;
  selectedBox: string;
  threads: readonly Thread[];
  link: Link;
  turns: readonly Turn[];
  prompts: readonly Prompt[];
  saveFailed: boolean;
  /** Counts each new map, so its view starts fresh. */
  map: number;
  /** Each agent's own choices for a new chat, as Anur Connect read them (34.5). */
  agentOptions: Readonly<Record<string, readonly SessionOption[]>>;
};

type Picks = { mode: Mode; model: string | null; effort?: string | null };
/** Before Anur Connect names Claude Code's own models, from an older one. */
const MODEL_CHOICES = [
  { value: "default", name: "Default", description: "The model your Claude Code uses" },
  { value: "opus", name: "Opus", description: "For complex work and everyday tasks" },
  { value: "sonnet", name: "Sonnet", description: "Most efficient for simpler tasks" },
  { value: "haiku", name: "Haiku", description: "Fastest for quick answers" },
];
const MODE_CHOICES: { value: Mode; name: string; description: string }[] = [
  { value: "default", name: "Manual", description: "Always ask before making changes" },
  { value: "acceptEdits", name: "Accept edits", description: "Automatically accept file edits" },
  { value: "plan", name: "Plan", description: "Create a plan before making changes" },
  { value: "auto", name: "Auto", description: "Claude handles permission decisions" },
  {
    value: "bypassPermissions",
    name: "Bypass permissions",
    description: "Accepts all permissions",
  },
];

/**
 * What was picked last in this browser; before any mode was picked, Auto,
 * as on the desktop (Harshit, 2026-12-05).
 */
function lastPicks(): Picks {
  const own: Mode = "auto";
  try {
    const kept = JSON.parse(localStorage.getItem(PICKS) ?? "null") as Partial<Picks> | null;
    return {
      mode: MODES.find((m) => m === kept?.mode) ?? own,
      model: typeof kept?.model === "string" ? kept.model : null,
      effort: typeof kept?.effort === "string" ? kept.effort : null,
    };
  } catch {
    return { mode: own, model: null };
  }
}
function keepPicks(picks: Picks) {
  try {
    localStorage.setItem(PICKS, JSON.stringify(picks));
  } catch {
    // The next chat starts in Auto: a nicety lost, nothing more.
  }
}

/** The Ask box's mode and model menus, as the desktop's agent offers them. */
export function choicesOf(picks: Picks, agent: AgentInfo | null): SessionOption[] {
  // An agent other than Claude Code with no models of its own offers none, rather than Claude Code's (34.5).
  if (agent && agent.id !== "claude-code" && !agent.models?.length) return [];
  const models = agent?.models?.length ? agent.models : MODEL_CHOICES;
  const model = picks.model ?? "default";
  // A model it no longer offers: its default, as Claude Code would.
  const current = models.some((m) => m.value === model) ? model : "default";
  // The model's effort levels, lowest first, as Claude Code's own /model offers them.
  const efforts = agent?.models?.find((m) => m.value === current)?.efforts ?? [];
  const effort = picks.effort ?? "default";
  return [
    { id: "model", name: "Model", current, choices: models.map((c) => ({ ...c })) },
    ...(efforts.length > 0
      ? [
          {
            id: "effort",
            name: "Effort",
            // A level this model doesn't have: its own effort, as Claude Code would.
            current: efforts.includes(effort) ? effort : "default",
            choices: [
              {
                value: "default",
                name: "Default effort",
                description: "The effort your Claude Code uses",
              },
              ...efforts.map((e) => ({
                value: e,
                name: e.charAt(0).toUpperCase() + e.slice(1),
                description: null,
              })),
            ],
          },
        ]
      : []),
    { id: "mode", name: "Mode", current: picks.mode, choices: MODE_CHOICES.map((c) => ({ ...c })) },
  ];
}

function picked(options: readonly { id: string; value: string }[] | undefined, was: Picks): Picks {
  const mode = options?.find((o) => o.id === "mode")?.value;
  const model = options?.find((o) => o.id === "model")?.value;
  const effort = options?.find((o) => o.id === "effort")?.value;
  return {
    mode: MODES.find((m) => m === mode) ?? was.mode,
    model: model === undefined ? was.model : model === "default" ? null : model,
    effort: effort === undefined ? (was.effort ?? null) : effort === "default" ? null : effort,
  };
}

/** Arguments too long to read on a prompt: the text itself, which the chat already shows. */
const LONG_ARGS = /^(body|text|content|html|message|description|prompt)$/i;

/** What a permission prompt asks, in a person's words, with what it would do: who an email goes to. */
export function askedFor(tool: string, input: Record<string, unknown>): string {
  const said = (k: string) => (typeof input[k] === "string" ? input[k].trim() : "");
  if (tool === "Bash")
    return `Run ${said("description") || `\`${said("command").slice(0, 120)}\``}?`;
  if (/^(Write|Edit|MultiEdit)$/.test(tool))
    return `${tool} ${said("file_path").split("/").pop() ?? "a file"}?`;
  if (tool === "WebFetch") return `Open ${said("url").slice(0, 120)}?`;
  const args = Object.entries(input).flatMap(([k, v]) => {
    if (LONG_ARGS.test(k)) return [];
    const text = Array.isArray(v)
      ? v.filter((x) => typeof x === "string").join(", ")
      : typeof v === "string" || typeof v === "number" || typeof v === "boolean"
        ? String(v).trim()
        : "";
    return text ? [`${k}: ${text.slice(0, 120)}`] : [];
  });
  return `Use ${stepName(tool)}?${args.length ? ` ${args.slice(0, 6).join(" · ")}` : ""}`;
}

export type StartRequest = {
  index: number;
  path: readonly string[];
  message: string;
  purpose?: Purpose | undefined;
  asked?: boolean | undefined;
  plan?: boolean | undefined;
  options?: readonly { id: string; value: string }[] | undefined;
  /** A task run as one step of a plan (33.4): the steps before it and what they made. */
  earlier?: readonly EarlierStep[] | undefined;
  /** The agent to run it on (34.5); Connect's default when left out. */
  agent?: string | undefined;
  /** Said aloud: the agent is told its answer is heard, and the chat shows only the words said. */
  voice?: boolean | undefined;
  /** Ideas offered on the map and not kept, for a voice chat to name. */
  seen?: string | undefined;
  /** The person's own How it answers (Settings → Voice), in place of the default. */
  style?: string | undefined;
};

/**
 * A turn still under way when the page last closed: Anur Connect stopped it as the
 * page went, so it reads as stopped, its steps no longer running.
 */
export function settled(thread: Thread): Thread {
  const last = thread.items.findLast((i) => i.kind === "message" && i.role === "person");
  const turn = last?.kind === "message" ? last.turn : null;
  if (!turn || thread.ended?.turn === turn) return thread;
  return {
    ...thread,
    ended: { turn, how: "stopped" },
    items: thread.items.map((i) =>
      i.kind === "tool" && !/^(completed|failed)$/.test(i.status) ? { ...i, status: "failed" } : i,
    ),
  };
}

export function createSession(
  saved: Saved | null,
  write: (map: Saved | null, failed: () => void) => void,
) {
  let view: EditorView | null = null;
  let boxes: Kept[] = saved?.boxes ?? [];
  let positions = saved?.positions ?? {};
  let ink: InkStroke[] = saved?.ink ?? [];
  let marks: NonNullable<Saved["marks"]> = saved?.marks ?? {};
  let people: NonNullable<Saved["people"]> = saved?.people ?? [];
  let pictures: Record<string, string> = saved?.pictures ?? {};
  /** The doc in a folder on the Mac this map is, if it is one (doc-sync.ts). */
  let doc: Saved["doc"] = saved?.doc;
  let selectedId: string = TITLE_ID;
  /** Turns whose next words are their own paragraph: a new message began. */
  const broke = new Set<string>();
  /** A box's status before its run, which a run with nothing to do leaves as it was. */
  const beforeRun = new Map<string, SectionStatus | null>();
  /** Runs started on a task with no text and nothing under it (31.16). */
  const emptyRun = new Set<string>();
  let released = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  let shown: Shown = {
    text: null,
    tree: null,
    boxes,
    selected: 0,
    selectedBox: TITLE_ID,
    threads: (saved?.threads ?? []).map(settled),
    link: { kind: "none" },
    turns: [],
    prompts: [],
    saveFailed: false,
    map: 0,
    agentOptions: {},
  };
  const listeners = new Set<() => void>();
  const show = (next: Partial<Shown>) => {
    shown = { ...shown, ...next };
    for (const listen of listeners) listen();
  };

  /** Options sets still being written, by their first option's id: shown till their call lands or the turn ends. */
  const offering = new Set<string>();
  const drafted = (i: Item): i is Options =>
    i.kind === "options" && offering.has(i.options[0]?.id ?? "");
  const saveNow = () => {
    clearTimeout(timer);
    timer = undefined;
    if (released) return;
    // A chat's changes still being written aren't the map: it saves once they land or go.
    if (drafting) {
      saveSoon();
      return;
    }
    const { text, threads } = shown;
    const map: Saved | null =
      text === null
        ? null
        : {
            version: 3,
            text,
            boxes,
            positions,
            ink,
            marks,
            people,
            pictures,
            ...(doc ? { doc } : {}),
            threads: threads.map((t) => ({
              ...t,
              // Options still being written aren't kept: the call lands as its own set.
              items: t.items.filter((i) => !drafted(i)).slice(-ITEMS_MAX),
            })),
          };
    write(map, () => {
      show({ saveFailed: true });
    });
  };
  const saveSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(saveNow, SAVE_MS);
  };
  const threadOf = (id: string) => shown.threads.find((t) => t.id === id);
  const turnOf = (thread: string) => shown.turns.find((t) => t.thread === thread);
  const change = (id: string, next: (thread: Thread) => Partial<Thread>) => {
    show({ threads: shown.threads.map((t) => (t.id === id ? { ...t, ...next(t) } : t)) });
    saveSoon();
  };
  const say = (id: string, ...items: Item[]) => {
    change(id, (t) => ({ items: [...t.items, ...items], lastAt: new Date().toISOString() }));
  };
  const changeSet = (id: string, option: string, next: (set: Options) => Partial<Options>) => {
    change(id, (t) => ({
      items: t.items.map((i) =>
        i.kind === "options" && i.options.some((o) => o.id === option) ? { ...i, ...next(i) } : i,
      ),
    }));
  };

  function edited(text: string, changes: ChangeDesc | null) {
    const tree = buildSectionTree(text, { fileName: FILE });
    boxes = nextBoxes(
      boxes,
      tree.sections,
      (from) => (changes && from <= changes.length ? changes.mapPos(from, 1) : from),
      () => crypto.randomUUID(),
    );
    const at = boxes.findIndex((b) => b.id === selectedId);
    if (at < 0) selectedId = TITLE_ID;
    show({ text, tree, boxes, selected: Math.max(0, at), selectedBox: selectedId });
    saveSoon();
  }

  /** This turn's set still being written whose first option is `title`. */
  const draftOf = (id: string, turn: string, title: string | undefined) =>
    threadOf(id)?.items.find(
      (i): i is Options => drafted(i) && i.turn === turn && i.options[0]?.title === title,
    );
  function showOffer(id: string, turn: string, args: Record<string, unknown>) {
    const t = threadOf(id);
    const options = optionsSoFar(args.options);
    if (!t || options.length === 0) return;
    const choice = typeof args.choice === "string" ? args.choice.trim() || null : null;
    const was = draftOf(id, turn, options[0]?.title);
    const next: Options = {
      ...optionsItem(turn, choice, t.explores?.option ?? null, options),
      ...keptOf(was, options),
      drafting: true,
    };
    offering.add(next.options[0]?.id ?? "");
    change(id, (th) => ({
      items: was ? th.items.map((i) => (i === was ? next : i)) : [...th.items, next],
    }));
  }
  /** The set shown while `item`'s call was written, as the call lands: it keeps its ids and picks. */
  function landOffer(id: string, turn: string, item: Options): boolean {
    const was = draftOf(id, turn, item.options[0]?.title);
    if (!was) return false;
    offering.delete(was.options[0]?.id ?? "");
    const next = { ...item, ...keptOf(was, item.options) };
    change(id, (th) => ({ items: th.items.map((i) => (i === was ? next : i)) }));
    return true;
  }
  function endOffers(id: string, turn: string) {
    const gone = threadOf(id)?.items.filter((i) => drafted(i) && i.turn === turn) ?? [];
    if (gone.length === 0) return;
    for (const i of gone) if (i.kind === "options") offering.delete(i.options[0]?.id ?? "");
    change(id, (th) => ({ items: th.items.filter((i) => !gone.includes(i)) }));
  }

  /** A chat's map changes as it writes them, shown till its change_map lands (map-draft.ts). */
  let drafting: Drafting | null = null;
  function showDraft(turn: string, raw: readonly unknown[]) {
    if (!view) return;
    const step = draftStep(view.state, drafting, turn, raw);
    if (!step) return;
    drafting = step.drafting;
    view.dispatch(step.spec);
  }
  function endDraft(turn: string) {
    if (!view || drafting?.turn !== turn) return;
    view.dispatch(draftEnd(drafting));
    drafting = null;
  }

  function start(text: string) {
    view?.destroy();
    drafting = null;
    view = new EditorView({
      state: EditorState.create({
        doc: text,
        extensions: [
          docHistory(),
          markdownSupport(),
          heldWhileDrafting(() => drafting),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) edited(u.state.doc.toString(), u.changes.desc);
            for (const listen of pageUpdates) listen(u);
          }),
        ],
      }),
    });
    edited(view.state.doc.toString(), null);
  }

  /** One step of undo, apart from whatever was typed around it. */
  const land = (spec: TransactionSpec) =>
    view?.dispatch({ ...spec, annotations: isolateHistory.of("full") });

  /** A box's status as its heading carries it. */
  const statusOf = (box: string): SectionStatus | null => {
    const at = boxes.findIndex((b) => b.id === box);
    return (at > 0 && shown.tree?.sections[at]?.marks?.status) || null;
  };
  /**
   * A run sets its task's status (31.6), written into its heading as a status set on the
   * map is; the run's, not the person's, so ⌘Z doesn't take it back.
   */
  function setStatus(box: string, status: SectionStatus | null) {
    const at = boxes.findIndex((b) => b.id === box);
    const s = at > 0 ? shown.tree?.sections[at] : undefined;
    if (!view || !s || statusOf(box) === status) return;
    const edit = marksEdit(view.state.doc.toString(), s, { status });
    if (!edit) return;
    view.dispatch({
      changes: edit,
      annotations: Transaction.addToHistory.of(false),
      userEvent: "input.marks",
    });
    // Its parent tasks follow it (38.16), as on the Mac.
    const text = view.state.doc.toString();
    const tree = buildSectionTree(text, { fileName: FILE });
    const ups = rollUpEdits(text, tree, rollUp(tree, [at]));
    if (ups.length)
      view.dispatch({
        changes: ups,
        annotations: Transaction.addToHistory.of(false),
        userEvent: "input.rollup",
      });
    window.dispatchEvent(new CustomEvent("anur:marks-changed", { detail: { path: FILE } }));
  }

  /**
   * Linked headings' marks set to what their issues hold (core's `withIssueMarks`, as the
   * Mac writes the file), in the editor; the tracker's, so ⌘Z doesn't take it back.
   */
  function writeIssueMarks(patches: ReadonlyMap<string, IssueMarks>): boolean {
    if (!view) return false;
    const text = view.state.doc.toString();
    const linked = withIssueMarks(text, FILE, patches);
    if (linked === text) return false;
    // The parents of the headings whose status their issue moved follow them (38.16).
    const after = buildSectionTree(linked, { fileName: FILE });
    const next = rolledUp(
      linked,
      after,
      statusChanged(buildSectionTree(text, { fileName: FILE }), after),
    );
    // Only the span that differs, so the cursor and the rest of the text stay put.
    let from = 0;
    while (from < text.length && text[from] === next[from]) from++;
    let end = 0;
    while (end < text.length - from && text[text.length - 1 - end] === next[next.length - 1 - end])
      end++;
    view.dispatch({
      changes: { from, to: text.length - end, insert: next.slice(from, next.length - end) },
      annotations: Transaction.addToHistory.of(false),
      userEvent: "input.marks",
    });
    window.dispatchEvent(new CustomEvent("anur:marks-changed", { detail: { path: FILE } }));
    return true;
  }

  /** The answer to one of the agent's tool calls; null when it waits on the person. */
  function runTool(
    id: string,
    turn: string,
    call: string,
    tool: ToolCall,
  ): { ok: boolean; text: string } | null {
    const { text, tree } = shown;
    const thread = threadOf(id);
    if (!view || text === null || !tree || !thread) return { ok: false, text: "There's no map." };
    switch (tool.name) {
      case "read_map":
        change(id, () => ({ seen: text }));
        return { ok: true, text };
      case RUN_ACTION: {
        // The page runs it as a told line is run, and answers (`actionDone`).
        if (!askAction) return { ok: false, text: "The map can't run the app's actions here." };
        const a = tool.args;
        askAction({
          id: call,
          action: a.action,
          value: a.value ?? null,
          text: a.text ?? null,
          boxes: a.boxes ?? [],
        });
        return null;
      }
      case "name_thread":
        // A command's or a question's chat keeps its name: on the map it reads as asked.
        if (thread.title.startsWith("/") || thread.asked || thread.purpose)
          return { ok: true, text: "Named." };
        change(id, () => ({ title: readThreadName(tool.args.name) ?? thread.title }));
        return { ok: true, text: "Named." };
      case "anur_report_run": {
        const run = readRunReport(tool.args);
        if ("error" in run) return { ok: false, text: run.error };
        change(id, () => ({ outcome: { turn, ...run } }));
        return { ok: true, text: runReportAnswer(run) };
      }
      case "anur_list_inputs":
        return { ok: true, text: listInputs(carriedFor(shown.threads, boxes, thread)) };
      case "anur_read_input":
        return readInput(carriedFor(shown.threads, boxes, thread), tool.args.id);
      case "ask_permission": {
        const { tool_name: name, input } = tool.args;
        const plan = name === "ExitPlanMode" && typeof input.plan === "string" ? input.plan : null;
        show({
          prompts: [
            ...shown.prompts,
            {
              kind: "permission",
              thread: id,
              request: call,
              turn,
              input,
              title: plan ? "Go ahead with this plan?" : askedFor(name, input),
              plan,
              options: plan
                ? [
                    { id: "allow", name: "Go ahead", kind: "allow_once" },
                    { id: "reject", name: "Keep planning", kind: "reject_once" },
                  ]
                : [
                    { id: "allow", name: "Allow", kind: "allow_once" },
                    { id: "reject", name: "Deny", kind: "reject_once" },
                  ],
            },
          ],
        });
        return null;
      }
      case "offer_options": {
        const { choice } = tool.args;
        const options = readOptions(tool.args.options);
        if ("error" in options) return { ok: false, text: options.error };
        if (!options.every((o) => fitsInBox(o.text)))
          return { ok: false, text: "Each option's text goes without headings." };
        // Exploring, they narrow that option.
        const within = thread.explores?.option ?? null;
        const item = optionsItem(turn, choice?.trim() || null, within, options);
        if (!landOffer(id, turn, item)) say(id, item);
        const on = boxes.find((b) => b.id === thread.box)?.path.at(-1);
        return {
          ok: true,
          text: `Shown faint on the map, under ${JSON.stringify(
            within ? (findOption(shown.threads, within)?.option.title ?? on) : on,
          )}. Don't repeat them in your reply; they'll keep or drop each.`,
        };
      }
      case "change_map": {
        if (waitsOnOption(shown.threads, thread))
          return {
            ok: false,
            text: "Nothing from exploring reaches the map until they keep the option. Say it in your reply, or offer narrower options.",
          };
        const landed = changesFor(text, tool.args.changes);
        if ("refused" in landed) return { ok: false, text: landed.refused };
        land({ changes: landed.changes, userEvent: "input.agent" });
        // It knows its own change, but not what the person or another thread did meanwhile.
        if (thread.seen === text) change(id, () => ({ seen: landed.text }));
        return { ok: true, text: "The map is changed." };
      }
    }
  }

  /** The turn ended on a usage limit (38.25), as its error says. */
  const limited = (thread: Thread, turn: string) => {
    const error = thread.items.findLast((i) => i.kind === "error" && i.turn === turn);
    return error?.kind === "error" && usageLimit.of(error.text) !== null;
  };

  function ended(turn: Turn, how: "done" | "stopped" | "error") {
    const id = turn.thread;
    change(id, () => ({ ended: { turn: turn.id, how } }));
    show({
      turns: shown.turns.filter((t) => t.id !== turn.id),
      prompts: shown.prompts.filter((p) => p.turn !== turn.id),
    });
    const thread = threadOf(id);
    // An Execute's task says how it went (31.6, 31.16), from its report when it made one.
    if (thread?.purpose === "build") {
      const before = beforeRun.get(id) ?? null;
      const empty = emptyRun.has(id);
      beforeRun.delete(id);
      emptyRun.delete(id);
      const reported = thread.outcome?.turn === turn.id ? thread.outcome : null;
      if (reported) setStatus(thread.box, next.after(reported.kind, before, empty).status);
      else if (how === "error" && !limited(thread, turn.id)) setStatus(thread.box, "blocked");
      // Stopped, or a usage limit, which isn't blocked (38.25): back to how it was before the run.
      else if (how !== "done") setStatus(thread.box, before);
    }
    saveNow();
  }

  /** Agents whose choices were asked for, once each, as the Mac app probes once (34.5). */
  const probed = new Set<string>();
  /** Probes of an agent's choices waiting on Anur Connect, by request (34.5). */
  const probing = new Map<string, (options: SessionOption[]) => void>();
  /** An agent's own choices with `picks` set first, as Anur Connect reads them; none from an older one. */
  function probe(
    agent: string,
    picks: readonly { id: string; value: string }[] = [],
  ): Promise<SessionOption[]> {
    const link = shown.link;
    if (link.kind !== "on" || !link.probes) return Promise.resolve([]);
    const request = crypto.randomUUID();
    return new Promise((resolve) => {
      probing.set(request, resolve);
      const sent = helper.send({
        type: "probe",
        agent,
        request,
        ...(picks.length ? { picks: [...picks] } : {}),
      });
      if (!sent) {
        probing.delete(request);
        resolve([]);
      }
    });
  }

  /** What each voice chat was last told of the map, as the Mac app keeps it. */
  const told = voiceTold();

  /**
   * A reply as it is written and each step as it starts, told before the thread's view
   * changes, as the Mac's main process tells its window: voice mode says a reply as it comes.
   */
  let tellStream: ((e: StreamEvent) => void) | null = null;

  /** Where an agent's `anur_run_action` goes: the page, which runs it (layout/app-actions.ts). */
  let askAction: ((ask: ActionAsk) => void) | null = null;

  /** Voice calls waiting on Anur Connect, by id. */
  const voicing = new Map<string, (result: unknown) => void>();
  /**
   * One of voice mode's calls, as the Mac app's `voice:*`, answered by Anur Connect;
   * null when it can't be (no Connect, an older one, or it didn't answer in a minute).
   */
  function voice(call: VoiceCall, args: Record<string, unknown>): Promise<unknown> {
    const link = shown.link;
    if (link.kind !== "on" || !link.voice || !link.voiceCalls.includes(call))
      return Promise.resolve(null);
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        voicing.delete(id);
        resolve(null);
      }, 60_000);
      voicing.set(id, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      if (!helper.send({ type: "voice", id, call, args })) voicing.get(id)?.(null);
    });
  }

  /** Resolves once the page stops reaching for Connect, either way; at most 10 s. */
  const linkSettled = () =>
    new Promise<void>((resolve) => {
      const done = () => {
        listeners.delete(check);
        clearTimeout(timer);
        resolve();
      };
      const check = () => {
        if (shown.link.kind !== "connecting") done();
      };
      const timer = setTimeout(done, 10_000);
      listeners.add(check);
    });
  /** The Mac app's requests sent to Connect for a folder, waiting on their reply, by id. */
  const calling = new Map<
    string,
    (r: { response?: unknown; error?: string | undefined }) => void
  >();
  const spaceEvents = new Set<(channel: string, payload: unknown) => void>();
  function heard(message: ToPage) {
    if (message.type === "voice") {
      const answer = voicing.get(message.id);
      voicing.delete(message.id);
      answer?.(message.error ? null : (message.result ?? null));
      return;
    }
    if (message.type === "options") {
      const options = message.options as SessionOption[];
      const asked = message.request ? probing.get(message.request) : undefined;
      if (message.request) probing.delete(message.request);
      asked?.(options);
      return;
    }
    if (message.type === "ready" || message.type === "agent" || message.type === "update") return;
    // A folder's answers and events, for the Mac app's requests the bridge sends (space.ts).
    if (message.type === "reply") {
      const answer = calling.get(message.id);
      calling.delete(message.id);
      answer?.(message);
      return;
    }
    if (message.type === "event") {
      for (const listen of spaceEvents) listen(message.channel, message.payload);
      return;
    }
    if (message.type === "usage" || message.type === "context") {
      const turn = shown.turns.find((t) => t.id === message.turn);
      if (!turn) return;
      if (message.type === "context") {
        // Reported as the turn starts: what it began from.
        turn.contextStart ??= message.used;
        turn.contextEnd ??= message.used;
      } else {
        const used = message.input + message.output + message.cacheRead + message.cacheWrite;
        turn.tokens = { used, cached: message.cacheRead };
        // After the turn: what it sent and got back, as the Mac counts a context.
        turn.contextEnd = used;
      }
      return;
    }
    if (message.type === "session-options") {
      const turn = shown.turns.find((t) => t.id === message.turn);
      if (turn) change(turn.thread, () => ({ sessionOptions: message.options }));
      return;
    }
    const turn = shown.turns.find((t) => t.id === message.turn);
    if (!turn) {
      if (message.type === "tool")
        helper.send({
          type: "tool-result",
          call: message.call,
          ok: false,
          text: "That turn is over.",
        });
      return;
    }
    const id = turn.thread;
    switch (message.type) {
      case "session":
        change(id, () => ({ session: message.session }));
        break;
      case "message":
        broke.add(turn.id);
        break;
      case "text": {
        turn.firstAt ??= Date.now();
        tellStream?.({ kind: "text", thread: id, turn: turn.id, text: message.text });
        const items = threadOf(id)?.items ?? [];
        const end = items.at(-1);
        if (end?.kind === "message" && end.role === "agent" && end.turn === turn.id) {
          const text = end.text + (broke.has(turn.id) ? "\n\n" : "") + message.text;
          change(id, () => ({ items: [...items.slice(0, -1), { ...end, text }] }));
        } else
          say(id, {
            kind: "message",
            turn: turn.id,
            role: "agent",
            text: message.text.trimStart(),
          });
        broke.delete(turn.id);
        break;
      }
      case "step": {
        if (message.status === "running") turn.clock?.start(message.id, Date.now());
        else turn.clock?.end(message.id, Date.now());
        const items = threadOf(id)?.items ?? [];
        const had = items.find((i) => i.kind === "tool" && i.toolUse === message.id);
        const status = message.status === "running" ? "in_progress" : message.status;
        const title = message.title || (had?.kind === "tool" ? had.title : "");
        if (title)
          tellStream?.({
            kind: "tool",
            thread: id,
            turn: turn.id,
            toolUse: message.id,
            title,
            status,
          });
        if (had)
          change(id, () => ({
            items: items.map((i) =>
              i.kind === "tool" && i.toolUse === message.id ? { ...i, status } : i,
            ),
          }));
        else if (message.title)
          say(id, {
            kind: "tool",
            turn: turn.id,
            toolUse: message.id,
            title: message.title,
            status,
          });
        // What a finished call brought in is kept for later threads (4.3).
        if (message.status === "completed" && message.name) {
          const t = threadOf(id);
          const kept = t
            ? keepStep(
                t,
                { turn: turn.id, name: message.name, input: message.input, output: message.output },
                new Date().toISOString(),
              )
            : null;
          if (kept) change(id, () => kept);
        }
        // A reply after a step starts its own paragraph.
        broke.add(turn.id);
        break;
      }
      case "draft": {
        const { tool, args } = message;
        if (tool === "offer_options") showOffer(id, turn.id, args);
        // Exploring, nothing reaches the map till the option is kept: its changes don't show either.
        const t = threadOf(id);
        if (
          tool === "change_map" &&
          t &&
          !waitsOnOption(shown.threads, t) &&
          Array.isArray(args.changes)
        )
          showDraft(turn.id, args.changes);
        break;
      }
      case "tool": {
        // Its changes so far go: the call lands as one step.
        endDraft(turn.id);
        turn.clock?.start(message.call, Date.now());
        const answer = runTool(id, turn.id, message.call, message.tool);
        turn.clock?.end(message.call, Date.now());
        if (answer) helper.send({ type: "tool-result", call: message.call, ...answer });
        break;
      }
      case "done": {
        endDraft(turn.id);
        endOffers(id, turn.id);
        track("thread.replied", {
          ok: !message.error && !message.stopped,
          ms: Math.max(0, Date.now() - turn.since),
        });
        const ms = Math.max(0, Date.now() - turn.since);
        const ending = threadOf(id);
        const tools = turn.clock?.read(Date.now());
        track("perf.turn", {
          ms,
          ...(tools ? { ...tools, think_ms: Math.max(0, ms - tools.tool_ms) } : {}),
          outcome: message.error ? "error" : message.stopped ? "stopped" : "done",
          ...(turn.firstAt !== undefined
            ? { first_ms: Math.max(0, turn.firstAt - turn.since) }
            : {}),
          ...turn.labels,
          ...(ending ? labelsOf(ending) : {}),
          ...(turn.tokens ? { tokens: turn.tokens.used, cached_tokens: turn.tokens.cached } : {}),
          ...(turn.contextStart !== undefined ? { context_start_tokens: turn.contextStart } : {}),
          ...(turn.contextEnd !== undefined ? { context_tokens: turn.contextEnd } : {}),
        });
        broke.delete(turn.id);
        // It may not have read what it was sent: send the map again next time.
        if (message.error || message.stopped) change(id, () => ({ seen: null, inputsSent: null }));
        if (message.error) say(id, { kind: "error", turn: turn.id, text: message.error });
        ended(turn, message.error ? "error" : message.stopped ? "stopped" : "done");
        break;
      }
    }
  }

  if (saved) start(saved.text);

  const helper = connectHelper({
    message: heard,
    link: (link) => {
      // Once per change to a settled state: on, or a reason it isn't.
      if (link.kind !== shown.link.kind && link.kind !== "none" && link.kind !== "connecting")
        track("helper.connected", { ok: link.kind === "on", state: link.kind });
      show({ link });
      // Gone: no folder's request will be answered now.
      if (link.kind !== "on") {
        for (const answer of calling.values())
          answer({ error: "The connection to your Mac dropped." });
        calling.clear();
      }
      if (link.kind === "on" || shown.turns.length === 0) return;
      for (const turn of shown.turns) {
        change(turn.thread, () => ({ seen: null, inputsSent: null }));
        say(turn.thread, {
          kind: "error",
          turn: turn.id,
          text: "The connection to your Mac dropped, so that answer stopped.",
        });
        ended(turn, "error");
      }
    },
  });

  const stopTurn = (thread: string) => {
    const turn = turnOf(thread);
    if (turn) helper.send({ type: "stop", turn: turn.id });
  };

  function clear() {
    for (const turn of shown.turns) helper.send({ type: "stop", turn: turn.id });
    view?.destroy();
    view = null;
    boxes = [];
    positions = {};
    ink = [];
    marks = {};
    pictures = {};
    doc = undefined;
    selectedId = TITLE_ID;
    show({
      text: null,
      tree: null,
      boxes,
      selected: 0,
      selectedBox: TITLE_ID,
      threads: [],
      turns: [],
      prompts: [],
      map: shown.map + 1,
    });
  }

  function cantAsk(message: string): string | null {
    const { link, text } = shown;
    if (!readyAgent(link)) return "Connect your agent first.";
    if (message.length > 100_000) return "That's too long to send at once.";
    if (text !== null && text.length > 500_000) return "This map is too big to send.";
    return null;
  }

  /** The next turn in a thread: `shown` is what the chat shows, `prompt` what the agent is sent. */
  function send(
    id: string,
    shownText: string,
    prompt: string = shownText,
    /** Files for the agent to read itself, kept by Connect (35.7): a new map's first turn only. */
    files: readonly Upload[] = [],
  ): string | null {
    const thread = threadOf(id);
    const { text, tree, selected } = shown;
    if (!thread || text === null) return "That chat is gone.";
    if (turnOf(id)) return "This chat is still answering.";
    const why = cantAsk(prompt);
    if (why) return why;
    const said: Ask["history"] = thread.items
      .flatMap((i) =>
        i.kind === "message"
          ? [
              {
                who: i.role,
                text: ((i.role === "person" && thread.sent?.[i.turn]) || i.text).slice(0, 20_000),
              },
            ]
          : [],
      )
      .slice(-HISTORY_ITEMS);
    const picks = thread.picks ?? lastPicks();
    // As the Mac sends them: what it used, for a fresh session, and the inputs carried to it.
    const used = usedOf(thread);
    const inputs = inputsText(carriedFor(shown.threads, boxes, thread));
    const turn: Turn = {
      id: crypto.randomUUID(),
      thread: id,
      since: Date.now(),
      clock: toolClock(Date.now()),
      labels: labelsOf(thread),
    };
    const sent = helper.send({
      type: "ask",
      turn: turn.id,
      message: prompt,
      map: text,
      changed: thread.seen !== text,
      selected: selected ? (tree?.sections[selected]?.path.slice(0, 8) ?? null) : null,
      about: boxes.find((b) => b.id === thread.box)?.path.slice(0, 8) ?? null,
      session: thread.session,
      history: said,
      mode: picks.mode,
      model: picks.model,
      effort: picks.effort ?? null,
      // The chat's own agent, once there's a choice of them (34.5).
      ...(thread.agent ? { agent: thread.agent } : {}),
      // A doc in a folder on the Mac: the agent runs there, as on the Mac (Design - Web Spaces).
      ...(doc && shown.link.kind === "on" && shown.link.calls.includes("doc:open")
        ? { space: doc.space, doc: doc.path }
        : {}),
      // The agent's own choices picked, as the Mac app sends them, to a Connect that reads them.
      ...(shown.link.kind === "on" && shown.link.probes && thread.chosen?.length
        ? { options: thread.chosen }
        : {}),
      ...(files.length ? { files: [...files] } : {}),
      // A thinking chat gets fewer of Claude Code's tools, as on the Mac; a run keeps them all.
      ...(thread.purpose ? {} : { thinking: true }),
      ...(used ? { used: used.slice(-USED_TEXT_MAX) } : {}),
      ...(inputs
        ? { inputs: inputs.slice(0, INPUTS_TEXT_MAX), inputsChanged: inputs !== thread.inputsSent }
        : {}),
    });
    if (!sent) return "Your Mac's helper didn't answer.";
    show({ turns: [...shown.turns, turn] });
    change(id, (t) => ({
      seen: text,
      inputsSent: inputs || null,
      outcome: null,
      turnAgents: { ...t.turnAgents, [turn.id]: runsOn(t) },
      ...(prompt !== shownText ? { sent: { ...(t.sent ?? {}), [turn.id]: prompt } } : {}),
    }));
    say(id, { kind: "message", turn: turn.id, role: "person", text: shownText });
    // An Execute's task is in progress while it runs (31.6).
    if (thread.purpose === "build") {
      if (!beforeRun.has(id)) {
        beforeRun.set(id, statusOf(thread.box));
        const at = boxes.findIndex((b) => b.id === thread.box);
        const node = at > 0 ? tree?.sections[at] : undefined;
        if (node && tree && next.empty(text, tree, node)) emptyRun.add(id);
        else emptyRun.delete(id);
      }
      setStatus(thread.box, "in_progress");
    }
    saveNow();
    return null;
  }

  /** The agent a chat's next turn runs on: its own, else the one new chats start on. */
  /** A chat moved to `agent`: what changes on it. Its earlier turns keep the agent they ran on. */
  function onAgent(t: Thread, agent: string): Partial<Thread> {
    const was = runsOn(t);
    const turns = t.items.flatMap((i) => ("turn" in i && i.turn ? [i.turn] : []));
    if (agent === was) return { agent };
    // Another agent's session, menus and picks aren't this one's: its next turn starts
    // its own session, with the chat so far, and its menus are its own.
    return {
      agent,
      session: null,
      sessionOptions: [],
      chosen: [],
      turnAgents: Object.fromEntries(turns.map((n) => [n, t.turnAgents?.[n] ?? was])),
    };
  }

  function runsOn(t: Thread): string {
    const link = shown.link;
    return t.agent ?? (link.kind === "on" ? (link.start ?? link.agent.id) : "claude-code");
  }

  function newThread(
    box: string,
    first: { shown: string; prompt: string; files?: readonly Upload[] },
    over: Partial<Thread>,
    options?: readonly { id: string; value: string }[],
    /** A voice chat's quick model and low thinking are voice's own: not what the next chat starts on. */
    keep = true,
  ): Thread | string {
    const why = cantAsk(first.prompt);
    if (why) return why;
    if (!view) start(`# ${UNNAMED}\n`);
    const picks = picked(options, lastPicks());
    if (keep) keepPicks(picks);
    const now = new Date().toISOString();
    const thread: Thread = {
      id: crypto.randomUUID(),
      box,
      title: questionName(first.shown),
      explores: null,
      startedAt: now,
      lastAt: now,
      items: [],
      session: null,
      seen: null,
      picks,
      ...over,
    };
    show({ threads: [...shown.threads, thread] });
    const failed = send(thread.id, first.shown, first.prompt, first.files);
    if (failed) {
      show({ threads: shown.threads.filter((t) => t.id !== thread.id) });
      return failed;
    }
    return threadOf(thread.id) ?? thread;
  }

  // A chat's own session's choices, as the Mac app shows a thread's; before its session
  // answers, its agent's; from an older Connect, Claude Code's as it named them (34.5).
  const choices = (t: Thread): SessionOption[] => {
    const link = shown.link;
    if (link.kind !== "on" || !link.probes)
      return choicesOf(t.picks ?? lastPicks(), readyAgent(link));
    const base =
      (t.sessionOptions?.length ? t.sessionOptions : null) ??
      shown.agentOptions[t.agent ?? link.start ?? link.agent.id] ??
      [];
    return base.map((o) => {
      const picked = t.chosen?.find((c) => c.id === o.id)?.value;
      return picked && o.choices.some((c) => c.value === picked) ? { ...o, current: picked } : o;
    });
  };

  // What a chat shows it runs on, which is what Connect uses (34.5), not older picks. Read again
  // as its turn ends: the session says then what it really used, a model switch's effort too.
  const labelsOf = (t: Thread) =>
    turnLabels({
      agent:
        t.agent ??
        (shown.link.kind === "on" ? (shown.link.start ?? shown.link.agent.id) : undefined),
      purpose: null,
      options: choices(t),
    });

  const views = () => {
    return shown.threads.map((t) => {
      const turn = turnOf(t.id) ?? null;
      return viewOf(
        t,
        boxes,
        turn,
        choices(t),
        shown.prompts.some((p) => p.thread === t.id),
      );
    });
  };
  const viewNow = (id: string): ThreadView | null => views().find((v) => v.id === id) ?? null;

  return {
    get: () => shown,
    subscribe: (listen: () => void) => {
      listeners.add(listen);
      return () => {
        listeners.delete(listen);
      };
    },
    view: () => view,
    saveNow,
    views,
    /** A new chat's choices on this agent, as Connect found it; the chat's own one when not named. */
    /**
     * A new chat's choices on this agent: its own, as Anur Connect read them, as the
     * Mac app's are (34.5); from an older Connect, Claude Code's as it named them.
     */
    newChoices: (id?: string) => {
      const link = shown.link;
      const agent =
        (id && link.kind === "on" ? link.agents.find((a) => a.id === id) : null) ??
        readyAgent(link);
      if (link.kind === "on" && link.probes)
        return [...(shown.agentOptions[id ?? link.agent.id] ?? [])];
      return choicesOf(lastPicks(), agent);
    },
    /** Read an agent's own choices once, kept for new chats; the bridge tells the chat when they come. */
    readChoices(agent: string) {
      if (probed.has(agent)) return;
      probed.add(agent);
      void probe(agent).then((options) => {
        if (options.length === 0) {
          probed.delete(agent);
          return;
        }
        show({ agentOptions: { ...shown.agentOptions, [agent]: options } });
      });
    },
    /** An agent's own choices with these picked, as the Mac app reads them when a model changes. */
    choicesWith: (agent: string, picks: readonly { id: string; value: string }[]) =>
      probe(agent, picks),
    /** The agent a chat runs on from its next turn (34.5). */
    threadAgent(id: string, agent: string) {
      change(id, (t) => onAgent(t, agent));
    },

    /** Map it myself: an empty map to name, or a template's boxes under its name, no agent asked. */
    byHand(template: MapTemplate | null = null) {
      start(template ? `# ${template.label}\n\n${templateBody(template)}` : `# ${UNNAMED}\n`);
      saveNow();
    },
    clear() {
      clear();
      saveNow();
    },
    /**
     * One of the Mac app's requests for a folder on this Mac, answered by Anur Connect
     * (Design - Web Spaces); refused when Connect doesn't answer it or isn't there.
     */
    async call(channel: SpaceCall, request: Record<string, unknown>): Promise<unknown> {
      // Asked while the page is still reaching Connect, as at its start: answered once it's there.
      if (shown.link.kind === "connecting") await linkSettled();
      const link = shown.link;
      if (link.kind !== "on" || !link.calls.includes(channel))
        throw new Error("Anur Connect can't open folders on this Mac yet.");
      const id = crypto.randomUUID();
      return new Promise((resolve, reject) => {
        calling.set(id, (r) => {
          if (r.error !== undefined) reject(new Error(r.error));
          else resolve(r.response);
        });
        if (!helper.send({ type: "call", id, channel, request })) {
          calling.delete(id);
          reject(new Error("Your Mac's helper didn't answer."));
        }
      });
    },
    /** The Mac app's events for this page's folder: `folder:changed`, `doc:changed`. */
    onSpaceEvent(listen: (channel: string, payload: unknown) => void) {
      spaceEvents.add(listen);
      return () => {
        spaceEvents.delete(listen);
      };
    },
    /** The doc in a folder on the Mac this map is, with its file's hash; none for a browser's map. */
    doc: () => doc,
    setDoc(next: NonNullable<Saved["doc"]>) {
      doc = next;
      saveSoon();
    },
    /**
     * The doc this map is moved or renamed in its folder: the map, its chats with it, now
     * follows the file at `to`, read again there as the page starts again.
     */
    movedDoc(to: string) {
      if (!doc) return;
      doc = { ...doc, path: to };
      saveNow();
      location.reload();
    },
    /**
     * Put `text` on the map in place of what's there, as a change made outside it: an
     * open doc's file read again. Not a step to undo.
     */
    replaceText(text: string) {
      if (!view) {
        start(text);
        return;
      }
      const now = view.state.doc.toString();
      if (now === text) return;
      view.dispatch({
        changes: { from: 0, to: now.length, insert: text },
        annotations: Transaction.addToHistory.of(false),
      });
    },
    select(index: number) {
      selectedId = boxes[index]?.id ?? TITLE_ID;
      show({ selected: index, selectedBox: selectedId });
    },

    /** A new map's first question: its chat on the title, on the agent picked in the box. */
    ask(
      message: string,
      agent: string,
      options?: readonly { id: string; value: string }[],
      /** The template picked under the box (35.1): the map starts with its boxes. */
      template: MapTemplate | null = null,
      /** Files of notes dropped on the box (35.2), read as text. */
      notes: readonly Notes[] = [],
      /** Files the page couldn't read, for the agent to read through Connect (35.7). */
      uploads: readonly Upload[] = [],
    ): string | null {
      if (template && !view) start(`# ${UNNAMED}\n\n${templateBody(template)}`);
      // The chat shows what was typed and the files by name; the agent gets their text.
      const shown = [message, ...[...notes, ...uploads].map((n) => `📎 ${n.name}`)]
        .filter(Boolean)
        .join("\n");
      const made = newThread(
        TITLE_ID,
        {
          shown,
          prompt: withTemplate(withNotes(message, notes, uploads.length), template),
          files: uploads,
        },
        { agent },
        options,
      );
      if (typeof made === "string") return made;
      track("thread.started", { purpose: "ask" });
      // Its chat opens beside the new map, as the Mac app's does, once the map is there to open it.
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("anur:open-thread", { detail: { thread: made.id } }));
      }, 0);
      return null;
    },

    /** thread:start: a chat on a box, an Execute or Check, a /deeper or a /plan (31.5–31.8). */
    startThread(r: StartRequest): ThreadView | string {
      const box = boxes[r.index];
      if (!box || box.path.join("\n") !== r.path.join("\n")) return "That box changed: try again.";
      const name = box.path.at(-1) ?? "this box";
      const note = r.message === "-" ? "" : r.message.trim();
      // Context (run pipeline): what the run is asked and shown as, from the box's own text.
      const markdown = view?.state.doc.toString() ?? "";
      const tree = buildSectionTree(markdown, { fileName: FILE });
      const node = tree.sections.find((x) => x.path.join("\n") === r.path.join("\n"));
      const start = runStart({
        kind: r.purpose ?? (r.plan ? "plan" : r.asked ? "ask" : "chat"),
        box: name,
        note: r.purpose || r.plan || r.asked ? note : r.message,
        host: "map",
        earlier: r.earlier ?? [],
        ...(node ? { sectionText: sectionBody(markdown, node) } : {}),
        ...(node && r.purpose === "build"
          ? { tasksAfter: tasksUnder(tree.sections, node).map((t) => t.path.at(-1) ?? "") }
          : {}),
      });
      // Said aloud, as the Mac app's: the words shown, the voice ask sent (shared/voice-ask.ts).
      const spoken = r.voice && !r.purpose && !r.plan && !r.asked;
      const first = spoken
        ? { shown: r.message, prompt: voiceMessage(r.message, r.seen, undefined, r.style) }
        : { shown: start.shown, prompt: start.prompt };
      const made = newThread(
        box.id,
        first,
        {
          title: r.purpose
            ? (start.title ?? name)
            : r.plan
              ? "/plan"
              : r.asked
                ? (note.split("\n")[0] ?? note)
                : questionName(r.message),
          purpose: r.purpose ?? null,
          ...(r.plan ? { plans: true } : {}),
          ...(r.asked ? { asked: true } : {}),
          ...(r.agent ? { agent: r.agent } : {}),
          ...(r.options?.length
            ? { chosen: r.options.map((o) => ({ id: o.id, value: o.value })) }
            : {}),
        },
        r.options,
        !spoken,
      );
      if (spoken && typeof made !== "string") told.started(made.id, r.seen ?? "");
      return typeof made === "string"
        ? made
        : (viewNow(made.id) ?? "The chat couldn't be read back.");
    },

    reply(id: string, message: string): string | null {
      return send(id, message);
    },
    /**
     * A line said aloud in a voice session's chat: shown as said, sent with the voice ask and
     * what changed on the map since the last line, on voice's agent and picks whatever the chat was on.
     */
    replyByVoice(
      id: string,
      said: string,
      more: {
        seen?: string | undefined;
        runs?: string | undefined;
        style?: string | undefined;
        agent?: string | undefined;
        options?: readonly { id: string; value: string }[] | undefined;
      },
    ): string | null {
      const thread = threadOf(id);
      const answered = shown.turns.some((t) => t.thread === id) || thread?.session;
      const agent = more.agent;
      const options = (more.options ?? []).map((o) => ({ id: o.id, value: o.value }));
      if (thread && !answered && agent)
        change(id, () => ({ agent, ...(options.length ? { chosen: options } : {}) }));
      // A chat already answered in takes voice's agent, model and thinking level too, as on the
      // Mac (`voiceTakes`): moved as its own picker moves it, and never kept as the last picks.
      else if (thread && agent)
        change(id, (t) => {
          const moved = onAgent(t, agent);
          const chosen = [
            ...(moved.chosen ?? t.chosen ?? []).filter((c) => !options.some((o) => o.id === c.id)),
            ...options,
          ];
          return options.length
            ? { ...moved, chosen, picks: picked(options, t.picks ?? lastPicks()) }
            : moved;
        });
      return send(
        id,
        said,
        voiceMessage(
          said,
          told.newly(id, "seen", more.seen),
          told.newly(id, "runs", more.runs),
          more.style,
        ),
      );
    },
    stop(thread: string) {
      stopTurn(thread);
    },
    close(id: string, closed: boolean) {
      if (closed) stopTurn(id);
      change(id, () => ({ closed }));
    },
    rename(id: string, title: string) {
      const name = title.replace(/\s+/g, " ").trim();
      if (name) change(id, () => ({ title: name }));
    },
    deleteThread(id: string) {
      stopTurn(id);
      show({
        threads: shown.threads.filter((t) => t.id !== id),
        turns: shown.turns.filter((t) => t.thread !== id),
        prompts: shown.prompts.filter((p) => p.thread !== id),
      });
      saveNow();
    },
    /** The mode or model picked for a chat, from its next turn on, and for the next new one. */
    pick(id: string, option: string, value: string) {
      const thread = threadOf(id);
      if (!thread) return;
      const picks = picked([{ id: option, value }], thread.picks ?? lastPicks());
      keepPicks(picks);
      // The agent's own choice by its ID too, as the Mac app keeps a chat's (34.5).
      const chosen = [
        ...(thread.chosen ?? []).filter((c) => c.id !== option),
        { id: option, value },
      ];
      change(id, () => ({ picks, chosen }));
    },

    /** Kept on the map: the side chat wrote its text; the set shows it kept, or not (⌘Z). */
    used(id: string, option: string, on: boolean) {
      changeSet(id, option, (s) => ({
        added: on
          ? s.added.includes(option)
            ? s.added
            : [...s.added, option]
          : s.added.filter((o) => o !== option),
      }));
    },
    skipped(id: string, option: string, skip: boolean) {
      changeSet(id, option, (s) => ({
        skipped: skip
          ? s.skipped.includes(option)
            ? s.skipped
            : [...s.skipped, option]
          : s.skipped.filter((o) => o !== option),
      }));
    },
    /** Explore an option: its own chat on the same box, clean of the other options. */
    explore(
      id: string,
      option: string,
      ask: string | null,
      options?: readonly { id: string; value: string }[],
    ): ThreadView | string {
      const found = findOption(shown.threads, option);
      const from = threadOf(id);
      if (!found || !from) return "That option is gone.";
      const prompt = explorePrompt(shown.threads, option, ask);
      if (!prompt) return "That option is gone.";
      const made = newThread(
        from.box,
        { shown: ask ?? `Explore: ${found.option.title}`, prompt },
        { title: ask ? questionName(ask) : found.option.title, explores: { thread: id, option } },
        options,
      );
      if (typeof made === "string") return made;
      changeSet(id, option, (s) => ({
        explored: s.explored.includes(option) ? s.explored : [...s.explored, option],
      }));
      return viewNow(made.id) ?? "The chat couldn't be read back.";
    },
    /** The person's answer to a permission prompt (32.6): as Claude Code's own prompt takes it. */
    answer(request: string, option: string | null) {
      const p = shown.prompts.find((x) => x.request === request);
      if (!p) return;
      show({ prompts: shown.prompts.filter((x) => x !== p) });
      const allow = p.options.find((o) => o.id === option)?.kind.startsWith("allow") ?? false;
      helper.send({
        type: "tool-result",
        call: request,
        ok: true,
        text: JSON.stringify(
          allow
            ? { behavior: "allow", updatedInput: p.input }
            : {
                behavior: "deny",
                message: p.plan
                  ? "The person wants to keep planning. Wait for what they say next."
                  : "The person said no. Don't try another way to do it; say what you'd need.",
              },
        ),
      });
    },
    signIn() {
      helper.send({ type: "sign-in" });
    },
    /** Anur Connect updates itself, as the page asked (34.2). */
    updateConnect() {
      helper.send({ type: "update" });
    },
    /** An agent switched on or off for chats, kept by Connect (34.3). */
    setAgent(id: string, on: boolean) {
      helper.send({ type: "set-agent", id, on });
    },
    /** The agent new chats start on (34.3). */
    setDefault(id: string) {
      helper.send({ type: "set-default", id });
    },
    checkAgent() {
      if (shown.link.kind === "on") helper.send({ type: "check-agent" });
    },

    /** What the map asks of the desktop's main process, kept here instead. */
    writeIssueMarks,
    voice,
    /** A reply's words and steps as they come, for the page's `thread:event`. */
    onStream(tell: ((e: StreamEvent) => void) | null) {
      tellStream = tell;
    },
    /** The page runs an agent's actions: each is handed to it here. */
    onAction(run: ((ask: ActionAsk) => void) | null) {
      askAction = run;
    },
    /** An agent's action ran on the page, or didn't: the agent hears which. */
    actionDone(call: string, ok: boolean, says: string) {
      helper.send({ type: "tool-result", call, ok, text: runActionAnswer({ ok, says }) });
    },
    store: {
      /** IDs and places; marks as the headings carry them, over any kept from before. */
      read: () => {
        const fromHeadings = Object.fromEntries(
          boxes.flatMap((b, i) => {
            const m = i > 0 ? shown.tree?.sections[i]?.marks : undefined;
            return [[b.id, { ...(marks[b.id] ?? {}), ...(m ?? {}) }]];
          }),
        );
        return { ids: boxes.map((b) => b.id), positions: { ...positions }, marks: fromHeadings };
      },
      mark(
        section: string,
        set: {
          status?: SectionStatus | null;
          owner?: string | null;
          priority?: SectionPriority | null;
          due?: string | null;
          color?: SectionColor | null;
          together?: "on" | null;
          ask?: "on" | null;
        },
      ) {
        const m = { ...(marks[section] ?? {}) };
        // A priority, due date (35.4), color (36.3) or plan sign (38.18) the web map sets, as the Mac app's are.
        for (const k of ["priority", "due", "color", "together", "ask"] as const) {
          const v = set[k];
          if (v === undefined) continue;
          if (v) (m as Record<string, string>)[k] = v;
          else Reflect.deleteProperty(m, k);
        }
        if (set.status !== undefined) {
          if (set.status) m.status = set.status;
          else delete m.status;
        }
        if (set.owner !== undefined) {
          if (set.owner) m.owner = set.owner;
          else delete m.owner;
        }
        marks = { ...marks, [section]: m };
        saveSoon();
      },
      people: () => people.map((p) => ({ handle: null, name: p.name, icon: p.icon })),
      /** A picture the map's text embeds (36.4), by its name or path as written. */
      picture: (target: string): string | null =>
        pictures[target] ?? pictures[target.split("/").pop() ?? target] ?? null,
      /** Keep a picture with the map, under a name of its own, as Obsidian names a pasted one. */
      keepPicture(name: string, type: string, data: string): string {
        const ext = type.split("/")[1]?.replace("jpeg", "jpg").replace("svg+xml", "svg") ?? "png";
        const pad = (n: number) => String(n).padStart(2, "0");
        const d = new Date();
        const base = (
          name.trim().replace(/[\\/:#|[\]^]/g, " ") ||
          `Pasted image ${String(d.getFullYear())}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${ext}`
        ).trim();
        const dot = base.lastIndexOf(".");
        const [stem, tail] = dot > 0 ? [base.slice(0, dot), base.slice(dot)] : [base, `.${ext}`];
        let kept = `${stem}${tail}`;
        for (let i = 1; pictures[kept]; i++) kept = `${stem} ${String(i)}${tail}`;
        pictures = { ...pictures, [kept]: `data:${type};base64,${data}` };
        saveSoon();
        return kept;
      },
      /** Someone added as an owner, or a new icon for them. */
      setPerson(name: string, icon: PersonIcon | null) {
        const had = people.find((p) => p.name === name);
        people = had
          ? people.map((p) => (p === had && icon ? { ...p, icon } : p))
          : [...people, { name, icon: icon ?? defaultIcon(name) }];
        saveSoon();
      },
      place(moved: Record<string, { x: number; y: number } | null>) {
        const next = new Map(Object.entries(positions));
        for (const [id, at] of Object.entries(moved)) {
          if (at) next.set(id, at);
          else next.delete(id);
        }
        positions = Object.fromEntries(next);
        saveSoon();
      },
      ink: () => ink,
      draw(add: InkStroke[], erase: string[]) {
        ink = [...ink.filter((s) => !erase.includes(s.id)), ...add];
        saveSoon();
      },
    },

    /** Another tab took the map: this one stops writing. */
    release() {
      saveNow();
      released = true;
      helper.close();
    },
  };
}

export type Session = ReturnType<typeof createSession>;
