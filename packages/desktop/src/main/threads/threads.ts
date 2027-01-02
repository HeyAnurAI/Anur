import { voiceMessage } from "../../shared/voice-ask.ts";
import { runActionAnswer } from "../../shared/run-action-tool.ts";
import { draftOver } from "../../agent/draft-write.ts";
import { createHash, randomBytes } from "node:crypto";
import { marksById, writeHeadingMarks } from "../folder/heading-marks.ts";
import { peopleIn, personKey, setPerson } from "../folder/people.ts";
import type {
  MarksPatch,
  MeaningHit,
  SectionColor,
  SectionPriority,
  SectionStatus,
} from "@anur/core";
import { markedReport, marksFrom, type AgentMark } from "./agent-marks.ts";
import { SnapshotStore } from "../../vault/snapshot-store.ts";
import { sameTask, sameWork } from "./same-work.ts";
import { FILED, holderDone } from "./waiting-tasks.ts";
import { taskInsert } from "./task-insert.ts";
import { classify } from "./inputs.ts";
import { LinkIndex } from "../folder/link-index.ts";
import { editsLand } from "../../shared/edits-land.ts";
import { THINKING_TOOLS } from "../../agent/thinking-tools.ts";
import { WEB_ACT_TOOL, WEB_OPEN_TOOL, WEB_READ_TOOL, webUrlOf } from "../../agent/tool-list.ts";
import { pageHome } from "./page-home.ts";
import { staleFor } from "./stale-page.ts";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import { existsSync, watch, type FSWatcher } from "node:fs";
import { cp, lstat, mkdir, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  chatTitle,
  resolveHeading,
  buildSectionTree,
  marksEdit,
  issueKey,
  type SectionNode,
  ANUR_DIR,
  ThreadLine,
  anurPaths,
  budgetFor,
  applyPart,
  agentCommand,
  commandOf,
  type AgentCommand,
  isSkill,
  FORGETS,
  buildBundle,
  bundleChange,
  bundlePieces,
  type Bundle,
  type BundlePiece,
  notesNearest,
  embedTargets,
  compareLines,
  merge3,
  partsFromCopy,
  previewParts,
  withPreview,
  settleRule,
  DocId,
  decisionWordingProblem,
  findingRepeats,
  scopeFromWords,
  withCreatedProperties,
  type CreatedProperties,
  type PreviewPart,
  type KnownThreadLine,
  type SectionId,
  bulletBodyEdit,
  optionsSoFar,
  readOptions,
  readRunReport,
  readThreadName,
  runReportAnswer,
  MEANING_MAX,
  sectionKey,
  usedText,
  inputHead,
  inputListLine,
  NO_INPUTS,
  NO_SUCH_INPUT,
} from "@anur/core";
import type {
  EventPayload,
  FolderState,
  ThreadItem,
  ThreadView,
} from "../../shared/ipc-contract.ts";
import type { FeatureFlags } from "../../shared/features.ts";
import { searchSections, sectionHitsText } from "../folder/section-search.ts";
import type { SessionOption, SessionSpec, ToMain } from "../../agent/protocol.ts";
import {
  DEFAULT_AGENT,
  autoOnly,
  TERMINAL_EDIT,
  UNSAVED_EDIT,
  runsThreads,
  isAgentId,
  type AgentId,
} from "../../shared/agents.ts";
import { JsonlWriter, readJsonlFile } from "../../vault/jsonl-writer.ts";
import { IMAGE_TYPES, attachmentDir, attachmentFolder } from "../folder/images.ts";
import { pageText, readLink } from "./read-link.ts";
import type { AgentHub } from "./hub.ts";
import { PreviewStore, previewIdOf } from "./previews.ts";
import { ELECTRON_AS_NODE, hookCommand } from "../../agent/adapters.ts";
import type { DenyRule } from "../../agent/deny-rules.ts";
import { ownDenyRules } from "../../agent/guard-config.ts";
import type { AnurSocket, ToolAnswer } from "./anur-socket.ts";
import { TurnWatch, type DocChange } from "./turn-watch.ts";
import {
  GIT,
  checkAction,
  pluginContext,
  turnPushed,
  type StandardPlugin,
} from "./plugin-actions.ts";
import { readSections } from "./read-section.ts";
import { readFile } from "../../vault/anur-copy.ts";
import type { CommittedDecisions, KeptEntry } from "../committed-decisions.ts";
import {
  FOLDER_DOC,
  SYSTEM_DOC,
  isVirtualDoc,
  systemReach,
  type SystemShape,
} from "./system-doc.ts";
import {
  DecisionScope,
  decisionNamed,
  findingsInReply,
  sectionBody,
  tasksUnder,
  next,
  runStart,
  type EarlierStep,
  type Purpose,
  untilPassed,
  isWorkRule,
  type CommittedEntry,
} from "@anur/core";
import { withNoteLinks } from "./note-links.ts";
import {
  type Located,
  indexIn,
  partsOnDoc,
  reachOf,
  appliesTo,
  goneFrom,
  canonIn,
} from "./scope.ts";
import { type KeptFinding, markDisputes } from "./findings.ts";
import {
  type Carried,
  listFiles,
  addedLine,
  addedCarried,
  ATTACH_INLINE,
  TEXT_EXT,
  FOLDER_LIMIT,
  sizeOf,
  listFolder,
} from "./attachments.ts";
import { KNOWN, tokensOf } from "./tokens.ts";
import { actionOf, landingNote, linksIn, outcomeOf } from "./turn-notes.ts";

export { readSection } from "./read-section.ts";

/**
 * One folder's threads (tasks 3.1, 3.4, 3.5). Each thread is one discussion
 * on one section, run in its own agent session. Every message and tool call
 * is kept in `.anur/docs/<doc>/threads/<thread>/<device>.jsonl`; nothing a
 * thread said is thrown away.
 *
 * Each turn works on a working copy of the doc (3.6): the doc with this
 * thread's preview made, at a path the bundle names. When the turn ends, the
 * agent's own changes to the copy are merged onto the doc as it is then,
 * and become the thread's preview, one part per section.
 */

export type ThreadDeps = {
  /** The folder's files changed: a doc an agent made, or one taken back. */
  filesChanged?: () => void;
  /** Marks an agent set were written into a doc: a linked task's tracker hears soon. */
  marksWritten?: (rel: string, text: string) => void;
  /**
   * anur_set_mark's issue "new": an issue in the space's task tracker, made from
   * the box at `path` in the doc as `text` has it. Its address; throws why not.
   */
  newIssue?: (rel: string, text: string, path: readonly string[]) => Promise<string>;
  /** Move a file to the system Trash (30.43); without it, the file is deleted. */
  trash?: (full: string) => Promise<void>;
  /** Which switchable Core features are on (group 12); all on when not given. */
  features?: () => FeatureFlags;
  /** A doc's `.anur/`, in its home (18.15.2); the opened folder's when not given. */
  anurDirOf?: (doc: DocId) => string;
  /** A doc's path from the folder, from its ID: for a thread that isn't open. */
  relOf?: (doc: DocId) => Promise<string | null>;
  /** Every home's `.anur/`, the opened folder's first: where threads may be, and what the agent can't touch. */
  anurDirs?: () => Promise<string[]>;
  /** Decisions and kept findings committed with the folder or its repo (18.9). */
  committed?: Pick<CommittedDecisions, "keep" | "drop"> & {
    /** Every committed decision and finding the opened folder collects (18.14). */
    collected?: () => Promise<(CommittedEntry & { home: string; local?: boolean })[]>;
    /** Kept for a place, not a doc's section: a box on the system map (29.1). */
    keepFor?: CommittedDecisions["keepFor"];
    /** Keep one again, as it is or for the whole doc, or drop it (18.2), by its home and ID. */
    revise?: (
      home: string,
      id: string,
      change: { until?: null; scope?: string } | "drop",
    ) => Promise<void>;
  };
  /** The system map as last read (29.8): where a box sits, and each line's ends; null before a read. */
  systemShape?: () => SystemShape | null;
  /** The parts the system tab last read, as IDs; null before any read. A part's decision whose part is gone needs a look. */
  liveParts?: () => ReadonlySet<string> | null;
  /** Who uses each device, and this person's own name, to show who started others' threads. */
  people?: () => Promise<{ me: string | null; byDevice: ReadonlyMap<string, string> }>;
  /** Who made a new doc and when, as its properties (people); none leaves it as written. */
  createdBy?: () => Promise<CreatedProperties>;
  /** Plugins switched on for this folder (group 19): their IDs, for the MCP server, and their context lines. */
  plugins?: {
    ids: () => string[];
    context: (rel: string, section: string[]) => Promise<{ label: string; lines: string[] }[]>;
    /** Standard plugins running in this folder, such as Git, with the actions an agent may run. */
    standard?: () => Promise<StandardPlugin[]>;
    /** Runs one of a standard plugin's actions; its message back, if any. */
    act?: (id: string, action: string) => Promise<string | null>;
  };
  /** The folder as a window shows it: its docs and what's still in iCloud, for section search. */
  folderState?: () => FolderState | null;
  /** The sections closest in meaning, not those in `skip`; null when search by meaning can't answer now. */
  meaning?: (query: string, skip: string[], max: number) => Promise<MeaningHit[] | null>;
  /** Whether a doc is open in a window: its page writes it, never main. */
  isOpen?: (rel: string) => boolean;
  /** Write a section's version to History before an edit is used: the page's Apply does the same. */
  applied?: (
    rel: string,
    text: string,
    section: SectionId,
    applied: string,
    thread: string,
  ) => Promise<void>;
  /** An embedded base's tables as Markdown, for the bundle (4.11); null when it can't be read. */
  baseTables?: (rel: string, target: string) => Promise<string | null>;
  folder: string;
  device: string;
  /** App support, where each thread's hook settings and log are kept. */
  appSupport: string;
  /** Where past chats are written out to attach: kept local, never copied into the folder. */
  localChats?: string;
  hub: AgentHub;
  /** The hook program, run as Node by the app's own program, `node`. */
  hookScript: string;
  node: string;
  /** What makes `node` run a script as Node: Electron's setting unless given (Bun's in Anur Connect). */
  asNode?: Record<string, string>;
  /** Section IDs for a doc's text, as the page's sections carry them. */
  locate: (rel: string, text: string) => Promise<Located | null>;
  emit: (event: EventPayload<"thread:event">) => void;
  /** Run one of the app's actions in the folder's window (`anur_run_action`); none where no window can. */
  runAction?: (call: {
    action: string;
    value: string | null;
    text: string | null;
    boxes: string[];
  }) => Promise<{ ok: boolean; says: string }>;
  /** A doc's previews changed, so the page shows them again. */
  previewsChanged: (rel: string) => void;
  /** A new map's text while its Write is still coming, for its open page to show; null when it ends. */
  draftChanged?: (rel: string, thread: string, text: string | null) => void;
  /** A doc's map marks changed here (an Execute set its box's status), so the map reads them again. */
  marksChanged?: (rel: string, people?: boolean) => void;
  /**
   * A run's status for a box, handed to a window that has the doc open, which
   * writes it into its page (31.6); false when none has it, and Anur writes the file.
   */
  statusToPage?: (
    rel: string,
    section: string[],
    status: SectionStatus | null,
    result?: string | null,
  ) => boolean;
  /** The agent new threads run on, from settings. */
  defaultAgent: () => AgentId;
  /** Name a new chat from its first message, beside the reply (the app; tests leave it off). */
  namesChats?: boolean;
  /** Anur's MCP tools: the socket they reach Anur over, and the server program the agent runs (3.12). */
  mcp?: { socket: AnurSocket; script: string } | null;
  /** A session reported its agent's choices: the defaults for the next new thread. */
  rememberOptions?: (agent: AgentId, options: SessionOption[]) => void;
  /** An agent's last known choices, for a thread with no session open yet. */
  knownOptions?: (agent: AgentId) => SessionOption[];
  /** Voice mode is switched on in Settings. */
  voiceOn?: () => boolean;
  /** Settings → Browser → Let agents use Anur's browser is on: sessions get `anur_web_open`. */
  browserOn?: () => boolean;
  /** Read one of a chat's own pages, in the folder's window (`anur_web_read`). */
  readWeb?: (thread: string, args: unknown) => Promise<ToolAnswer>;
  /** Act on one of a chat's own pages, in the folder's window (`anur_web_act`). */
  actWeb?: (thread: string, args: unknown) => Promise<ToolAnswer>;
  /** Open a page in a tab behind the one in front, in the folder's window (`anur_web_open`). */
  openWeb?: (url: string, by: { thread: string; name: string }) => { ok: boolean; says: string };
};

/** A line from a device no person is known for. */
const OTHER_DEVICE = "Another device";

/** The agent a session line names; a line from before agents were recorded is Claude Code's. */
const agentOfLine = (l: KnownThreadLine): AgentId | null =>
  l.kind === "session" ? (isAgentId(l.agent) ? l.agent : DEFAULT_AGENT) : null;

/** How much of a chat's words a search of all chats reads. */
const SAID_MAX = 20_000;

/** A chat's messages as one text, oldest first, cut at `SAID_MAX`. */
export function saidIn(lines: readonly KnownThreadLine[]): string {
  let out = "";
  for (const l of lines) {
    if (l.kind !== "message") continue;
    out += (out ? "\n" : "") + l.text.replace(/\s+/g, " ");
    if (out.length >= SAID_MAX) return out.slice(0, SAID_MAX);
  }
  return out;
}

/** What a running thread holds in memory: the turn in flight and what it has said so far. */
/** A thread in Think's Recent list: where it lives and when it last moved. */
export type RecentThread = {
  id: string;
  /** The doc's path from the opened folder, or the whole folder's virtual doc. */
  path: string;
  title: string;
  where: { kind: "folder" } | { kind: "doc" } | { kind: "section"; path: string[] };
  at: string;
  /** The agent's last words, shortened. */
  last: string | null;
  /** The agent it started on, for its mark on the row, as a box's own chats show it. */
  agent: AgentId;
  /** Who started it, when it wasn't this person, and how many messages it has: said beside its row. */
  by: string | null;
  /** Someone else's, by name, as a box's own chats say it: only they rename, delete or hide it. */
  owner: string | null;
  /** A turn is running: its menu waits, as a box's own chat's does. */
  busy?: true;
  /** Kept on this Mac only, and whether it must stay so. */
  private?: true;
  privateLocked?: true;
  /** A whole-folder chat started about one file with no map: that file, where it lives for the person. */
  about?: string;
  messages: number;
  /** Everything said in it, oldest first and cut short, when asked for: for searching chats. */
  said?: string;
};

/**
 * A chat's name when the person hasn't given one. One that only holds tasks another chat
 * filed here was named "/plan", though no one ran a /plan: it reads as what it is.
 */
export function shownTitle(
  start: { title: string },
  lines: readonly { kind: string; text?: string }[],
): string {
  if (start.title !== "/plan") return start.title;
  const first = lines.find((l) => l.kind === "message");
  return first?.text === FILED ? "Proposed from another chat" : start.title;
}

/** The agent's working copy as it left its last turn, and as that turn began. */
type AgentView = { at: Located; text: string; startAt: Located; startText: string };

type Live = {
  /** Where its agent runs: a repo for a repo's doc (18.15.6), else the opened folder. */
  cwd?: string;
  /** It explores an option (30.31). */
  explores?: boolean;
  threadId: string;
  doc: DocId;
  rel: string;
  turn: string | null;
  text: string;
  tools: Map<string, { title: string; status: string; input?: unknown; name?: string | null }>;
  written: Set<string>;
  /** An Execute or Check run, whose report sets its task's status: it isn't told to mark it too. */
  runs?: boolean;
  /** An Execute: on a box with tasks under it, its own part only (38.7). */
  builds?: boolean;
  /**
   * The bundle last sent, piece by piece, so a later turn sends only what changed
   * (bundle-changes.ts); null when the agent may not have it, as after it compacted.
   */
  lastPieces: BundlePiece[] | null;
  /** Whether the agent was last told its edits land at once; unset until told (30.38). */
  toldLands?: boolean;
  /** The text a turn was asked with, kept to retry it when a session can't resume. */
  pending: {
    message: string;
    docText: string;
    /** The agent's command it runs, once known. */
    command?: { command: AgentCommand; input: string };
  } | null;
  /** The doc's text as the page last sent it: the editor's, unsaved typing included. */
  docText: string;
  /** The working copy's text when the turn started, to find what the agent changed. */
  copyStart: string | null;
  /** After a turn: watching its copies, since background work can still edit them (3.6). */
  watching: { stop: () => void } | null;
  /** Each copy's text when last merged, so an unchanged one isn't merged again. */
  merged: Map<string, string>;
  /** The Write whose text so far the page shows, and when it was last sent. */
  drafting?: { toolUse: string; at: number };
  /** Options calls still being written, by tool use: shown, never saved, till the call lands. */
  offering?: Map<string, OptionsDraft>;
  /** Docs this thread made (15.6): each one's undo id, revised in place while it's as made. */
  created?: Map<string, string>;
  /** New docs its shell wrote this turn, kept as made: linked from its section when the turn ends. */
  shellMade?: Set<string>;
  /** Pages it made for sections removed while it ran, left out (30.43). */
  skipped?: Set<string>;
  /** The sections this thread's section links to in other docs, for its bundle (group 8). */
  linked?: {
    linked: { label: string; path: string; text: string; nameOnly?: boolean }[];
    broken: string[];
  };
  /** Findings kept on this thread's section and above it, for its bundle (16.1). */
  findings?: KeptFinding[];
  /** Lines plugins add for this thread's section (group 19). */
  pluginLines?: { label: string; lines: string[] }[];
  /** Files this thread wrote, as absolute paths: reading them back isn't an input. */
  made?: Set<string>;
  /** Other docs this thread proposed edits to, with the sections last said. */
  proposedTo?: Map<string, string>;
  /** When the running turn started, for "Working for 3 min". */
  turnAt?: number;
  /** The session's context and the model's window, as the agent last reported them (4.9). */
  context?: { used: number; size: number } | null;
  /** The window known when the turn started: this thread's last, or its agent's (4.2). */
  window?: number | null;
  /** The sections this thread's preview proposed edits to after its last turn (4.6). */
  proposed?: string[];
  /** Each embedded base's tables, by the embed's target, for this turn's bundle (4.11). */
  embeds?: Map<string, string>;
  /** Inputs carried to this thread from earlier ones on its section and above (4.4). */
  carried?: Carried[];
  /** The edits still waiting when this turn started, and those gone since: for the change note (4.6). */
  waiting?: { still: string[]; gone: string[] } | null;
  /** This turn's prompt has gone to the agent; before that it's still being prepared. */
  sent?: boolean;
};

/** How long after a turn its working copies are watched for background edits. */
const WATCH_AFTER_TURN_MS = 10 * 60_000;

/** A section of a doc, as a proposal and its landing both name it. */
const landedKey = (doc: string, section: readonly string[]) =>
  `${doc}\u0000${section.join("\u0000")}`;
const newThreadId = () => `t${randomBytes(9).toString("hex")}`;
const newTurnId = () => `u${randomBytes(6).toString("hex")}`;

/** In a private chat's folder: it was started locked, as on a website, and stays private. */
const LOCKED_PRIVATE = "private-locked";

export class Threads {
  private readonly live = new Map<string, Live>();
  /** Execute chats running a turn now: the host's runs at once count them (Design - Several Plans). */
  runningBuilds(): number {
    let n = 0;
    for (const l of this.live.values()) if (l.builds && l.turn !== null) n++;
    return n;
  }
  /** Sends waiting for a thread's running turn to end, by thread. */
  private readonly afterTurn = new Map<string, (() => void)[]>();
  /** Each thread's messages from the agent, handled one after another, in the order sent. */
  private readonly fromHost = new Map<string, Promise<void>>();
  /** Work started without waiting for it: a thread's view refreshed after a change. */
  private readonly background = new Set<Promise<unknown>>();
  private later(work: Promise<unknown>): void {
    const p = work.catch(() => undefined).finally(() => this.background.delete(p));
    this.background.add(p);
  }
  /** Once every agent message so far is handled and the work it started is done. */
  async settled(): Promise<void> {
    while (this.fromHost.size > 0 || this.background.size > 0) {
      await Promise.all([...this.fromHost.values(), ...this.background]);
    }
  }
  private readonly writers = new Map<string, Promise<JsonlWriter>>();
  /** Each thread's session choices, as the agent last reported them. */
  private readonly options = new Map<string, SessionOption[]>();
  /** Docs written straight to disk while a turn runs: the agent's own become proposals (3.11). */
  private readonly turnWatch: TurnWatch;
  /** Each doc's text before a new map's draft showed on its page, while it shows. */
  private readonly draftBase = new Map<string, string>();
  /** Each thread's token for Anur's MCP tools. */
  private readonly tokens = new Map<string, string>();
  /** An agent picked for a thread's next turn, until a session on it starts. */
  private readonly picked = new Map<string, AgentId>();
  /** Chats begun in voice mode, this run. */
  private readonly byVoice = new Set<string>();
  /** Inputs' content, stored once by hash in `.anur/snapshots/` (4.3). */
  private get snapshots(): SnapshotStore {
    this.snapshotStore ??= new SnapshotStore(path.join(this.d.folder, ANUR_DIR), this.d.device);
    return this.snapshotStore;
  }
  private snapshotStore: SnapshotStore | null = null;
  /**
   * What came from the person's machine outside the folder, kept on this
   * device only, in Anur's own app data: `.anur/` is shared, often through git.
   */
  private get localSnapshots(): SnapshotStore {
    this.localStore ??= new SnapshotStore(path.join(this.d.appSupport, "local"), this.d.device);
    return this.localStore;
  }
  private localStore: SnapshotStore | null = null;
  private storeFor(local: boolean | undefined): SnapshotStore {
    return local ? this.localSnapshots : this.snapshots;
  }
  /** Docs agents made this run, so a note's Undo can remove one while it's unchanged. */
  /** The session opened ahead for the next thread, by its reserved ID. */
  private spare: { thread: string; agent: AgentId } | null = null;
  private spareOpening = false;
  /** The agent the message box last showed, which the spare opens on; the default until then. */
  private spareFor: AgentId | null = null;
  private closed = false;
  private readonly createdUndo = new Map<string, { rel: string; text: string }>();
  /** What each auto-used edit replaced, so its note's Undo can restore it while this app runs. */
  private readonly autoUndo = new Map<string, { rel: string; before: string; after: string }>();
  /**
   * Marks an agent gave for boxes not in the doc yet, by doc: a doc it's
   * making, or headings its edit adds. Each is set once its box lands.
   */
  private readonly heldMarks = new Map<string, AgentMark[]>();
  /** Use all's Undo (9.5): each doc's text before and after, by the line's undo ID. */
  private readonly groupUndo = new Map<string, { rel: string; before: string; after: string }[]>();
  /** The window each agent last reported, for a new thread's first budget (4.2). */
  private readonly windows = new Map<AgentId, number>();
  /** The option each thread is exploring this turn: options offered now go within it. */
  private readonly exploring = new Map<string, string>();

  /** Each thread's agent as its last session said it, for what must know it without its lines. */
  private readonly ranOn = new Map<string, AgentId>();

  /** The agent a thread runs on: the one picked for it, else its last session's, else the default. */
  private agentOf(thread: string, lines: KnownThreadLine[]): AgentId {
    const picked = this.picked.get(thread);
    if (picked) return picked;
    for (let i = lines.length - 1; i >= 0; i--) {
      const a = agentOfLine(lines[i] as KnownThreadLine);
      if (a) {
        this.ranOn.set(thread, a);
        return a;
      }
    }
    return this.d.defaultAgent();
  }

  /** Move a thread to another agent; its next turn starts a session there. */
  setAgent(thread: string, agent: AgentId): void {
    this.picked.set(thread, agent);
    this.options.delete(thread);
    const live = this.live.get(thread);
    // The last agent's context isn't this one's: its next turn's line must not carry it on.
    if (live) live.context = null;
    if (live) this.later(this.refresh(live.rel, live.docText, thread));
  }
  readonly previews: PreviewStore;

  constructor(private readonly d: ThreadDeps) {
    this.previews = new PreviewStore(
      d.folder,
      d.device,
      (doc) => this.anurOf(doc),
      (doc) => this.privateOf(this.anurOf(doc)),
      (doc, thread) => this.isPrivate(doc, thread),
    );
    this.turnWatch = new TurnWatch(d.folder, (change, threads) => {
      void this.flag(change, threads);
    });
  }

  /** Anur itself wrote this text to a doc, as a page's save: never flagged. */
  ownWrite(rel: string, text: string): void {
    this.turnWatch.ownWrite(rel, text);
  }

  /**
   * A doc written straight to disk during one thread's turn, as from a
   * shell command or a script: the agent can do this in Obsidian, so Anur
   * never refuses it (Repo rule: never worse than Obsidian). It lands as
   * Anur's edits do: with the setting on, kept and noted with Undo; else
   * the earlier text goes back and the agent's version is its proposal.
   * Returns false when it can't be read as the thread's edit.
   */
  private async adopt(change: DocChange, thread: string): Promise<boolean> {
    const live = this.live.get(thread);
    if (!live?.turn) return false;
    // Only when this turn's own tool call names the file: a person editing in
    // Obsidian meanwhile is not the agent, and their edit is never undone.
    const name = path.basename(change.rel);
    const named = [...live.tools.values()].some((t) =>
      JSON.stringify(t.input ?? "").includes(name),
    );
    if (!named) return false;
    if (change.before === null) return this.adoptNew(change.rel, change.after, thread, live);
    const full = path.join(this.d.folder, change.rel);
    const at = await this.d.locate(change.rel, change.before);
    if (!at) return false;
    const touched = previewParts(change.before, change.after, Threads.spans(at)).map((p) => p.path);
    if (this.editsLand(thread)) {
      const undo = `u${randomBytes(6).toString("hex")}`;
      this.autoUndo.set(undo, { rel: change.rel, before: change.before, after: change.after });
      await this.append(live.doc, thread, {
        kind: "auto-used",
        doc: change.rel,
        sections: touched.length > 0 ? touched : [[change.rel]],
        undo,
      });
      await this.copyFollows(thread, live, change);
      await this.refresh(live.rel, live.docText, thread);
      return true;
    }
    // Back to the text before the write; the write becomes the proposal.
    this.ownWrite(change.rel, change.before);
    await writeFileAtomic(full, change.before);
    const existing = await this.previews.read(at.doc, thread);
    const current = withPreview(change.before, existing?.parts ?? [], Threads.byId(at));
    const proposed = merge3(change.before, current, change.after, "theirs").text;
    await this.previews.write(
      at.doc,
      thread,
      previewParts(change.before, proposed, Threads.spans(at)),
    );
    this.d.previewsChanged(change.rel);
    return true;
  }

  /**
   * A write the thread made straight to a doc and that stayed: its working copy of the doc,
   * where it hasn't edited it, follows, so what it reads there next is what it wrote.
   */
  private async copyFollows(thread: string, live: Live, change: DocChange): Promise<void> {
    const copy = path.join(this.copiesOf(thread), change.rel);
    const text = await readFile(copy, "utf8").catch(() => null);
    if (text === null || text !== change.before) return;
    if (change.rel === live.rel) live.copyStart = change.after;
    else {
      const start = path.join(this.startsOf(thread), change.rel);
      await mkdir(path.dirname(start), { recursive: true });
      await writeFile(start, change.after);
    }
    await writeFile(copy, change.after);
  }

  /**
   * A doc written straight to disk while these threads' turns ran. With one
   * thread running, the write is most likely its own: adopted as its edit.
   * Anything else (a new file, git, another app) is left as it landed.
   */
  private async flag(change: DocChange, threads: string[]): Promise<void> {
    const [only] = threads;
    if (threads.length === 1 && only) await this.adopt(change, only);
  }

  /** Every thread's working copies live here, outside the folder; each thread has its own. */
  private get copiesRoot() {
    return path.join(this.d.appSupport, "agent", "copies");
  }

  private copiesOf(thread: string) {
    return path.join(this.copiesRoot, thread);
  }

  /** Each working copy's text as the hook made it, by the same path: outside the copies, so never merged as one. */
  private startsOf(thread: string) {
    return path.join(this.d.appSupport, "agent", "starts", thread);
  }

  /** Docs whose `.anur/` was found by looking, as a thread's after a restart. */
  private readonly docDirs = new Map<DocId, string>();

  /** The `.anur/` a doc's threads, inputs and previews live in: its home's (18.15.2). */
  private anurOf(doc: DocId): string {
    return this.docDirs.get(doc) ?? this.d.anurDirOf?.(doc) ?? path.join(this.d.folder, ANUR_DIR);
  }

  /** The doc's home: the folder its `.anur/` is in, such as a repo (18.15.6). */
  private homeDirOf(doc: DocId): string {
    return path.dirname(this.anurOf(doc));
  }

  /** Where a thread's agent runs: the home it started in, else the opened folder. */
  private cwdOf(lines: readonly KnownThreadLine[]): string {
    const start = lines.find((l) => l.kind === "thread");
    const at = start?.kind === "thread" ? start.cwd : undefined;
    return at ? path.join(this.d.folder, at) : this.d.folder;
  }

  private async anurDirsAll(): Promise<string[]> {
    return (await this.d.anurDirs?.()) ?? [path.join(this.d.folder, ANUR_DIR)];
  }

  private threadsDir(doc: DocId) {
    return path.join(this.anurOf(doc), anurPaths.doc(doc), "threads");
  }

  /** A home's private chats: this Mac's app data, never the folder, so nothing syncs them. */
  private privateOf(anurDir: string): string {
    const key = createHash("sha256").update(anurDir).digest("hex").slice(0, 16);
    return path.join(this.d.appSupport, "private-chats", key);
  }

  private privateThreadsDir(doc: DocId) {
    return path.join(this.privateOf(this.anurOf(doc)), anurPaths.doc(doc), "threads");
  }

  /** Private chats started here and not written yet: their first line goes to the private place. */
  private readonly startingPrivate = new Set<string>();

  /** Started private for good, as on a website (`LOCKED_PRIVATE` in its private folder). */
  private lockedPrivate(doc: DocId, thread: string): boolean {
    return existsSync(path.join(this.privateThreadsDir(doc), thread, LOCKED_PRIVATE));
  }

  private isPrivate(doc: DocId, thread: string): boolean {
    return (
      this.startingPrivate.has(thread) || existsSync(path.join(this.privateThreadsDir(doc), thread))
    );
  }

  /** Where a thread's lines are: its private place, or the folder's. */
  private threadDir(doc: DocId, thread: string) {
    const root = this.isPrivate(doc, thread) ? this.privateThreadsDir(doc) : this.threadsDir(doc);
    return path.join(root, thread);
  }

  /** Every thread on a doc: the folder's, and this person's private ones. */
  private async threadNames(doc: DocId): Promise<string[]> {
    const [shared, own] = await Promise.all(
      [this.threadsDir(doc), this.privateThreadsDir(doc)].map((d) =>
        readdir(d).catch(() => [] as string[]),
      ),
    );
    return [...new Set([...(shared ?? []), ...(own ?? [])])];
  }

  private async linesOf(doc: DocId, thread: string): Promise<KnownThreadLine[]> {
    const dir = this.threadDir(doc, thread);
    let names: string[];
    try {
      names = (await readdir(dir)).filter((n) => n.endsWith(".jsonl"));
    } catch {
      return [];
    }
    const all = await Promise.all(
      names.map(async (n) => (await readJsonlFile(path.join(dir, n), ThreadLine)).lines),
    );
    return all
      .flat()
      .filter((l): l is KnownThreadLine => "kind" in l && KNOWN.has(l.kind))
      .sort(compareLines);
  }

  private async append(
    doc: DocId,
    thread: string,
    line: Record<string, unknown>,
  ): Promise<{ id: string }> {
    const file = path.join(
      this.threadDir(doc, thread),
      path.basename(anurPaths.thread(doc, thread, this.d.device)),
    );
    return this.appendTo(file, line);
  }

  /** The doc's own inputs file: what people added to its sections, one file per device (10.1). */
  private sectionInputsDir(doc: DocId) {
    return path.join(this.anurOf(doc), anurPaths.doc(doc), "inputs");
  }

  private async sectionInputLines(doc: DocId): Promise<KnownThreadLine[]> {
    const dir = this.sectionInputsDir(doc);
    let names: string[];
    try {
      names = (await readdir(dir)).filter((n) => n.endsWith(".jsonl"));
    } catch {
      return [];
    }
    const all = await Promise.all(
      names.map(async (n) => (await readJsonlFile(path.join(dir, n), ThreadLine)).lines),
    );
    return all
      .flat()
      .filter((l): l is KnownThreadLine => "kind" in l && KNOWN.has(l.kind))
      .sort(compareLines);
  }

  private async appendTo(file: string, line: Record<string, unknown>): Promise<{ id: string }> {
    let w = this.writers.get(file);
    if (!w) {
      w = JsonlWriter.open(file, this.d.device);
      this.writers.set(file, w);
    }
    return (await w).append(line);
  }

  /** Every thread on the doc, each with its section's heading path in `text`. */
  /**
   * One session kept open ahead, on the agent the message box shows, for the next thread:
   * its first message then skips the session's start. Main reserves the
   * thread's ID now; the session holds nothing until a thread takes it.
   */
  private async ensureSpare(): Promise<void> {
    const agent =
      this.spareFor && runsThreads(this.spareFor) ? this.spareFor : this.d.defaultAgent();
    if (this.spare?.agent === agent || this.spareOpening || this.closed) return;
    if (!runsThreads(agent) || this.d.hub.status(agent).connected !== true) return;
    if (this.spare) this.d.hub.send({ type: "close", thread: this.spare.thread });
    this.spareOpening = true;
    try {
      const thread = newThreadId();
      const spec = await this.spec(thread, agent, null);
      // Its copies folder is there when the session opens, as it is for a thread's own session.
      await mkdir(this.copiesOf(thread), { recursive: true });
      // The folder may have closed while the spec was written.
      if (this.isClosed()) return;
      this.d.hub.send({ type: "warm", spec });
      this.spare = { thread, agent };
    } finally {
      this.spareOpening = false;
    }
  }

  private endDraft(thread: string, live: Live): void {
    delete live.drafting;
    this.draftBase.delete(live.rel);
    this.d.draftChanged?.(live.rel, thread, null);
  }

  /**
   * A box to ask in is up, showing `agent` (the default when not said): the spare
   * opens on it now, so the question skips the session's start.
   */
  warm(agent?: AgentId): void {
    if (agent) this.spareFor = agent;
    void this.d.hub
      .connect(agent ?? this.spareFor ?? this.d.defaultAgent())
      .then(() => this.ensureSpare())
      .catch(() => undefined);
  }

  /** The agent's models changed, as after its update: the spare opened before runs the old ones. */
  renewSpare(agent: AgentId): void {
    if (this.spare?.agent !== agent) return;
    this.d.hub.send({ type: "close", thread: this.spare.thread });
    this.spare = null;
    void this.ensureSpare().catch(() => undefined);
  }

  private isClosed(): boolean {
    return this.closed;
  }

  /** The doc's chats as they are now, read with no side effects (list() also refreshes state). */
  private async docViews(rel: string, text: string): Promise<ThreadView[]> {
    const at = await this.d.locate(rel, text);
    if (!at) return [];
    const names = await this.threadNames(at.doc);
    const views = await Promise.all(names.map((t) => this.view(at, rel, text, t)));
    return views.filter((v): v is ThreadView => v !== null);
  }

  async list(rel: string, said: string): Promise<ThreadView[]> {
    void this.ensureSpare();
    // While a new map's draft shows, the page's text is the draft: the doc is still as it was.
    const text = this.draftBase.get(rel) ?? said;
    for (const live of this.live.values()) if (live.rel === rel) live.docText = text;
    const at = await this.d.locate(rel, text);
    if (!at) return [];
    // An edit that landed on the page may have brought boxes with held marks.
    if (this.heldMarks.has(rel)) void this.setHeldMarks(rel, text);
    const names = await this.threadNames(at.doc);
    const views = await Promise.all(names.map((t) => this.view(at, rel, text, t)));
    return views.filter((v): v is ThreadView => v !== null);
  }

  /**
   * Every thread in the opened folder, newest first, for Think's Recent list:
   * its name, where it lives (a section, a whole doc, or the whole folder),
   * when it last moved, and its last words. Closed ones are left out.
   */
  async recent(limit = 60, withSaid = false): Promise<RecentThread[]> {
    const out: RecentThread[] = [];
    const who = await this.whoIs();
    const texts = new Map<string, Promise<Located | null>>();
    const locate = (rel: string) => {
      let at = texts.get(rel);
      if (!at) {
        at = readFile(path.join(this.d.folder, rel), "utf8").then(
          (text) => this.d.locate(rel, text),
          () => null,
        );
        texts.set(rel, at);
      }
      return at;
    };
    for (const anurDir of await this.anurDirsAll()) {
      const own = this.privateOf(anurDir);
      const docs = new Set(
        (
          await Promise.all(
            [anurDir, own].map((a) => readdir(path.join(a, "docs")).catch(() => [] as string[])),
          )
        ).flat(),
      );
      for (const name of docs) {
        const parsed = DocId.safeParse(name);
        if (!parsed.success) continue;
        const doc = parsed.data;
        const names = [
          ...new Set(
            (
              await Promise.all(
                [anurDir, own].map((a) =>
                  readdir(path.join(a, anurPaths.doc(doc), "threads")).catch(() => [] as string[]),
                ),
              )
            ).flat(),
          ),
        ];
        if (!names.length) continue;
        const rel = (await this.d.relOf?.(doc).catch(() => null)) ?? null;
        if (!rel || rel === SYSTEM_DOC) continue;
        // A doc moved into another repo or deleted outside Anur: its old threads aren't recent.
        if (rel !== FOLDER_DOC && !existsSync(path.join(this.d.folder, rel))) continue;
        this.docDirs.set(doc, anurDir);
        const at = rel === FOLDER_DOC ? null : await locate(rel);
        for (const thread of names) {
          const lines = await this.linesOf(doc, thread);
          const start = lines.find((l) => l.kind === "thread");
          if (start?.kind !== "thread") continue;
          if (lines.findLast((l) => l.kind === "state")?.state === "closed") continue;
          // A chat that only held another chat's tasks, every one decided: nothing in it to go back to.
          if (holderDone(start, lines)) continue;
          const said = lines.findLast((l) => l.kind === "message" && l.role === "agent");
          const index = at ? indexIn(at, start.section) : -1;
          const where: RecentThread["where"] =
            rel === FOLDER_DOC
              ? { kind: "folder" }
              : index <= 0 || start.start === "ask"
                ? { kind: "doc" }
                : { kind: "section", path: at?.tree.sections[index]?.path ?? [] };
          out.push({
            id: thread,
            path: rel,
            title: lines.findLast((l) => l.kind === "renamed")?.title ?? shownTitle(start, lines),
            where,
            at: lines.reduce((m, l) => (l.at > m ? l.at : m), start.at),
            last: said?.kind === "message" ? said.text.replace(/\s+/g, " ").slice(0, 140) : null,
            agent:
              lines.flatMap((l) =>
                l.kind === "turn" && l.event === "start" && l.agent && isAgentId(l.agent.name)
                  ? [l.agent.name]
                  : [],
              )[0] ?? this.agentOf(thread, lines),
            by: who(start.dev),
            owner: who(start.dev) === OTHER_DEVICE ? null : who(start.dev),
            ...(this.live.get(thread)?.turn ? { busy: true as const } : {}),
            ...(this.isPrivate(doc, thread) ? { private: true as const } : {}),
            ...(this.lockedPrivate(doc, thread) ? { privateLocked: true as const } : {}),
            ...(start.about ? { about: start.about } : {}),
            messages: lines.filter((l) => l.kind === "message").length,
            ...(withSaid ? { said: saidIn(lines) } : {}),
          });
        }
      }
    }
    return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  }

  /** A thread's name, as the person last set it, else its first message. */
  private async titleOf(doc: DocId, thread: string): Promise<string> {
    const lines = await this.linesOf(doc, thread);
    const start = lines.find((l) => l.kind === "thread");
    return (
      lines.findLast((l) => l.kind === "renamed")?.title ??
      (start?.kind === "thread" ? start.title : "an earlier thread")
    );
  }

  private peopleSeen: { at: number; who: (dev: string) => string | null } | null = null;

  /**
   * A line's author, by name, when it isn't this person: null for their own,
   * on this device or another one under their name.
   */
  private async whoIs(): Promise<(dev: string) => string | null> {
    if (this.peopleSeen && Date.now() - this.peopleSeen.at < 3000) return this.peopleSeen.who;
    const people = (await this.d.people?.().catch(() => null)) ?? null;
    const me = people?.me ?? null;
    const who = (dev: string) => {
      if (dev === this.d.device) return null;
      const name = people?.byDevice.get(dev) ?? null;
      if (name && me && name === me) return null;
      return name ?? OTHER_DEVICE;
    };
    this.peopleSeen = { at: Date.now(), who };
    return who;
  }

  /** A device's person by name, this person included: for decisions an agent reads. */
  private async nameOf(dev: string): Promise<string> {
    const people = (await this.d.people?.().catch(() => null)) ?? null;
    if (dev === this.d.device) return people?.me ?? "you";
    return people?.byDevice.get(dev) ?? "a teammate";
  }

  private async view(at: Located, rel: string, text: string, thread: string) {
    const offering = new Set<KnownThreadLine>(this.live.get(thread)?.offering?.values() ?? []);
    const lines = [...(await this.linesOf(at.doc, thread)), ...offering];
    const start = lines.find((l) => l.kind === "thread");
    if (!start) return null;
    const who = await this.whoIs();
    const index = indexIn(at, start.section);
    const items: ThreadItem[] = [];
    let closed = false;
    const used = new Map<string, string>();
    const undone = new Set(lines.flatMap((l) => (l.kind === "auto-undone" ? [l.used] : [])));
    const back = new Set(lines.flatMap((l) => (l.kind === "page-back" ? [l.gone] : [])));
    const explored = new Set<string>();
    /** Parts the person skipped, the latest Skip or Undo deciding. */
    const skipped = new Set<string>();
    // When each option was last used: a choice switched to another option shows the latest.
    const usedAt = new Map<string, number>();
    /** When and by whom each option was last kept or dropped (31.2). */
    const decided = new Map<string, { at: string; by: string | null }>();
    // Options anyone ever kept, dropped, took back or explored: a set that lands does so once.
    const touched = new Set<string>();
    lines.forEach((l, n) => {
      if (
        l.kind === "option-used" ||
        l.kind === "option-unused" ||
        l.kind === "option-skipped" ||
        l.kind === "option-explored"
      )
        touched.add(l.option);
      if (l.kind === "option-used" || (l.kind === "option-skipped" && l.skipped))
        decided.set(l.option, { at: l.at, by: who(l.dev) });
      if (l.kind === "option-unused" || (l.kind === "option-skipped" && !l.skipped))
        decided.delete(l.option);
      if (l.kind === "option-used") {
        used.set(l.option, l.how);
        // Added beside the pick isn't the pick: only a use in its place is.
        if (l.how !== "also") usedAt.set(l.option, n);
      }
      if (l.kind === "option-unused") {
        used.delete(l.option);
        usedAt.delete(l.option);
      }
      if (l.kind === "option-explored") explored.add(l.option);
      if (l.kind === "option-skipped") {
        if (l.skipped) skipped.add(l.option);
        else skipped.delete(l.option);
      }
    });
    // Tasks proposed for another box: that box's path, while its heading is in the doc.
    const boxFor = (box: SectionId | undefined) => {
      const i = box && box !== start.section ? indexIn(at, box) : -1;
      const path = i >= 0 && i !== index ? at.tree.sections[i]?.path : undefined;
      return path ? { box: path } : {};
    };
    const ran = new Map(
      lines.flatMap((l) => (l.kind === "action-run" ? [[l.action, l.thread] as const] : [])),
    );
    // A proposal that landed after it was noted (edits land: main on a closed doc, the page
    // on an open one) waits no more: its row keeps only the sections still waiting.
    const landedLater = new Map<number, Set<string>>();
    const landed = new Set<string>();
    for (let n = lines.length - 1; n >= 0; n--) {
      const l = lines[n];
      if (l?.kind === "auto-used") for (const s of l.sections) landed.add(landedKey(l.doc, s));
      if (l?.kind === "proposed") landedLater.set(n, new Set(landed));
    }
    for (const [n, l] of lines.entries()) {
      if (l.kind === "action-proposed") {
        items.push({
          kind: "proposed-action",
          id: l.action,
          title: l.title,
          what: l.what,
          path: l.path ?? null,
          run: ran.get(l.action) ?? null,
          service: l.service ?? null,
          ...(skipped.has(l.action) ? { skipped: true } : {}),
        });
        continue;
      }
      if (l.kind === "added-input" && l.thread === thread && l.source !== "link")
        items.push({ kind: "attached", source: l.source, label: l.label });
      else if (l.kind === "message")
        items.push({
          kind: "message",
          turn: l.turn,
          role: l.role,
          text: l.text,
          at: l.at,
          ...(l.role === "person" && who(l.dev) ? { by: who(l.dev) } : {}),
        });
      else if (l.kind === "tool")
        items.push({
          kind: "tool",
          turn: l.turn,
          toolUse: l.toolUse,
          title: l.name,
          status: l.status,
        });
      else if (l.kind === "turn" && l.event === "end" && l.stopReason?.startsWith("error:"))
        items.push({ kind: "error", turn: l.turn, text: l.stopReason.slice(6).trim() });
      else if (l.kind === "state") closed = l.state === "closed";
      else if (l.kind === "check")
        items.push({ kind: "check", turn: l.turn, claims: l.claims, corrected: l.corrected });
      else if (l.kind === "finding") {
        const last = lines.findLast((d) => d.kind === "finding-decided" && d.finding === l.id);
        const from = l.from ? lines.find((m) => m.id === l.from) : undefined;
        items.push({
          kind: "finding",
          id: l.id,
          claim: last?.kind === "finding-decided" && last.claim ? last.claim : l.claim,
          source: l.source,
          status: last?.kind === "finding-decided" ? last.status : "proposed",
          // How far it reaches (18.3): as last set, else as the agent judged it.
          scope:
            lines.findLast(
              (d): d is Extract<typeof d, { kind: "finding-decided" }> =>
                d.kind === "finding-decided" && d.finding === l.id && d.scope !== undefined,
            )?.scope ??
            l.scope ??
            "section",
          ...(l.by === "person"
            ? {
                by: "person" as const,
                quote: l.quote ?? null,
                instead: l.instead ?? null,
                until: l.until ?? null,
                who: who(from?.dev ?? l.dev),
                auto: last?.kind === "finding-decided" && last.how === "auto",
                // How the agent works: the person's own rule, never a decision of the team (2026-12-11).
                ...(l.concerns === "work" ? { personal: true } : {}),
                // Said in a private chat: kept in `.anur/personal/`, only this person sees it.
                ...(this.isPrivate(at.doc, thread) ? { private: true } : {}),
              }
            : {}),
        });
      } else if (l.kind === "used-all")
        items.push({
          kind: "used-all",
          id: l.id,
          docs: l.docs,
          kept: l.kept,
          undoable: l.undo !== null && this.groupUndo.has(l.undo) && !undone.has(l.id),
          undone: undone.has(l.id),
        });
      else if (l.kind === "proposed") {
        const later = landedLater.get(n);
        const waiting = l.sections.filter((s) => !later?.has(landedKey(l.doc, s)));
        if (waiting.length > 0) items.push({ kind: "proposed", doc: l.doc, sections: waiting });
      } else if (l.kind === "created")
        items.push({
          kind: "created",
          id: l.id,
          doc: l.doc,
          undoable: l.undo !== null && this.createdUndo.has(l.undo) && !undone.has(l.id),
          undone: undone.has(l.id),
        });
      else if (l.kind === "page-gone")
        items.push({ kind: "page-gone", id: l.id, doc: l.doc, why: l.why, back: back.has(l.id) });
      else if (l.kind === "auto-used")
        items.push({
          kind: "auto-used",
          id: l.id,
          doc: l.doc,
          sections: l.sections,
          undoable: l.undo !== null && this.autoUndo.has(l.undo) && !undone.has(l.id),
          undone: undone.has(l.id),
        });
      else if (l.kind === "options") {
        // Tasks never wait to be kept (2026-12-17): a set of them lands, older ones too.
        const tasks = l.lands === true || start.plans === true || l.options.every((o) => o.task);
        items.push({
          kind: "options",
          turn: l.turn,
          options: l.options,
          used: l.several
            ? null
            : (l.options
                .filter((o) => usedAt.has(o.id))
                .sort((a, b) => (usedAt.get(b.id) ?? 0) - (usedAt.get(a.id) ?? 0))[0]?.id ?? null),
          explored: l.options.filter((o) => explored.has(o.id)).map((o) => o.id),
          // A task that landed and was taken back with ⌘Z is gone (2026-12-12).
          skipped: l.options
            .filter((o) => skipped.has(o.id) || (tasks && touched.has(o.id) && !used.has(o.id)))
            .map((o) => o.id),
          decided: Object.fromEntries(
            l.options.flatMap((o) => {
              const d = decided.get(o.id);
              return d ? [[o.id, d] as const] : [];
            }),
          ),
          within: l.within ?? null,
          heading: l.heading ?? null,
          several: l.several ?? false,
          ...boxFor(l.box),
          ...(offering.has(l) ? { drafting: true } : {}),
          ...(tasks && !offering.has(l) && l.options.some((o) => !touched.has(o.id))
            ? { lands: true }
            : {}),
          // A set of parts: every one added. A choice: those added beside its pick.
          added: l.options
            .filter((o) => (l.several ? used.has(o.id) : used.get(o.id) === "also"))
            .map((o) => o.id),
        });
      }
    }
    // A narrower option picked settles the set it was explored from too.
    for (const item of items) {
      if (item.kind !== "options" || item.used !== null) continue;
      const settled = item.explored.find((id) =>
        items.some((x) => x.kind === "options" && x.within === id && x.used !== null),
      );
      if (settled) item.used = settled;
    }
    const live = this.live.get(thread);
    if (live?.turn) {
      for (const [toolUse, t] of live.tools)
        if (!live.written.has(toolUse))
          items.push({ kind: "tool", turn: live.turn, toolUse, title: t.title, status: t.status });
      if (live.text)
        items.push({ kind: "message", turn: live.turn, role: "agent", text: live.text });
    } else {
      // A turn this Mac started, with no end and nothing running: Anur closed during it.
      const last = lines.findLast((l) => l.kind === "turn");
      if (last?.kind === "turn" && last.event === "start" && last.dev === this.d.device)
        items.push({ kind: "error", turn: last.turn, text: "Anur closed during this reply." });
    }
    const reads =
      index >= 0
        ? buildBundle({
            text,
            tree: at.tree,
            index,
            docPath: rel,
            // As the run's own is built, so the line shows what it was sent.
            chat: !start.purpose,
            ownOnly: start.purpose === "build",
          }).parts.map((p) => ({
            label: p.label,
            detail: p.detail,
          }))
        : [];
    const view: ThreadView = {
      id: thread,
      section: start.section,
      path: index >= 0 ? (at.tree.sections[index]?.path ?? null) : null,
      // The person's own name for it, if they gave one; else its first message.
      title: lines.findLast((l) => l.kind === "renamed")?.title ?? shownTitle(start, lines),
      lastAt: lines.at(-1)?.at ?? null,
      lastReply:
        items.findLast((i) => i.kind === "message" && i.role === "agent")?.kind === "message"
          ? (
              items.findLast((i) => i.kind === "message" && i.role === "agent") as {
                text: string;
              }
            ).text
              .replace(/[#*_`>]/g, "")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 160)
          : null,
      branchedFrom: start.branchedFrom
        ? {
            thread: start.branchedFrom.thread,
            title: await this.titleOf(at.doc, start.branchedFrom.thread),
            upTo: Number(start.branchedFrom.line),
          }
        : null,
      closed,
      busy: Boolean(live?.turn),
      busySince: live?.turn ? (live.turnAt ?? null) : null,
      changeSet: await this.changeSetOf(thread, rel, text),
      reads,
      items,
      options: this.optionsOf(thread, this.agentOf(thread, lines)),
      agent: this.agentOf(thread, lines),
      session: this.sessionOf(thread, lines),
      turnAgents: Object.fromEntries(
        lines.flatMap((l) =>
          l.kind === "turn" && l.event === "start" && l.agent && isAgentId(l.agent.name)
            ? [[l.turn, l.agent.name] as const]
            : [],
        ),
      ),
      tokens: tokensOf(lines, this.agentOf(thread, lines)),
      purpose: start.purpose ?? null,
      explores: start.explores ?? null,
      ...(start.plans ? { plans: true } : {}),
      action: start.purpose
        ? actionOf(lines, Boolean(live?.turn), this.asking.get(thread), items, this.d.device)
        : null,
      by: who(start.dev),
      // Someone else's, by name: only they delete, rename or hide it.
      owner: who(start.dev) === OTHER_DEVICE ? null : who(start.dev),
      ...(this.isPrivate(at.doc, thread) ? { private: true } : {}),
      ...(this.lockedPrivate(at.doc, thread) ? { privateLocked: true } : {}),
      startedAt: start.at,
      ...(start.about ? { about: start.about } : {}),
    };
    return view;
  }

  /**
   * Sends a thread's view as it is now. Without the page's text (a change from Recent,
   * on a doc that isn't open) only a running thread's is known; the others are read fresh
   * when their doc opens.
   */
  private async refresh(rel: string, said: string | undefined, thread: string): Promise<void> {
    const live = said === undefined ? this.live.get(thread) : undefined;
    if (said === undefined && !live) return;
    if (live) rel = live.rel;
    const text = said ?? live?.docText ?? "";
    const at = await this.d.locate(rel, text);
    const v = at ? await this.view(at, rel, text, thread) : null;
    if (v) this.d.emit({ kind: "thread", path: rel, thread: v });
  }

  /** Start a thread on the section at `index`, whose heading path must be `sectionPath`. */
  async start(
    rel: string,
    text: string,
    sectionRef: { index: number; path: string[] },
    message: string,
    agent?: AgentId,
    options: { id: string; value: string }[] = [],
    purpose?: Purpose,
    /** Branch (10.5): the thread this one comes from, and the item it branches after. */
    branch?: { thread: string; upTo: number },
    /** Files and folders attached in the composer: the thread's own inputs (10.4). */
    files: readonly string[] = [],
    /** Exploring another thread's option: the thread and option, and what the person sees sent. */
    explore?: { thread: string; option: string; shown: string },
    /** Asked from the map, as /deeper (smart map 31.5): the person sees it as asked. */
    asked = false,
    /** /plan on the map (smart map 31.7): tasks offered, none run. */
    plan = false,
    /** A task run as one step of a plan (33.4): the steps before it and what they made. */
    earlier: readonly EarlierStep[] = [],
    /** Asked by voice: the agent is told its answer is heard, and the chat shows only the words said. */
    byVoice: false | { seen: string; style?: string | undefined; page?: boolean } = false,
    /** Private (owned chats): kept on this Mac, never in the folder; "locked" stays private for good. */
    privately: boolean | "locked" = false,
    /** On the whole folder: the file with no map it's about, whose chat it is (a path, or a website). */
    about?: string,
    /** The agent's command picked from the `/` list, by what runs it. */
    command?: string,
  ): Promise<{ kind: "started"; thread: ThreadView } | { kind: "refused"; reason: string }> {
    if (purpose && this.d.features?.().actions === false)
      return { kind: "refused", reason: "Build and check is off in Settings → Core plugins." };
    const at = await this.d.locate(rel, text);
    if (!at)
      return {
        kind: "refused",
        reason: "Resolve the doc's merge conflict before starting a thread.",
      };
    const node = at.tree.sections[sectionRef.index];
    const same = node && node.path.join("\u0000") === sectionRef.path.join("\u0000");
    const index = same
      ? sectionRef.index
      : at.tree.sections.findIndex((s) => s.path.join("\u0000") === sectionRef.path.join("\u0000"));
    const section = at.ids[index];
    if (index < 0 || !section)
      return { kind: "refused", reason: "That section changed; try again." };
    // The spare session, if one is open on this agent: the thread takes its ID.
    const runOn = agent ?? this.d.defaultAgent();
    // A repo's doc runs its agent in the repo; the spare runs in the opened folder.
    const home = this.homeDirOf(at.doc);
    const cwd =
      home === this.d.folder ? null : path.relative(this.d.folder, home).split(path.sep).join("/");
    // The spare is a thinking chat's session: an Execute or Fact-check opens its own, with every tool.
    const spare = !purpose && this.spare?.agent === runOn && cwd === null ? this.spare : null;
    if (spare) this.spare = null;
    const thread = spare?.thread ?? newThreadId();
    const name = at.tree.sections[index]?.path.at(-1) ?? "this section";
    if (privately) this.startingPrivate.add(thread);
    await this.append(at.doc, thread, {
      kind: "thread",
      thread,
      doc: at.doc,
      section,
      title: purpose
        ? (runStart({ kind: purpose, box: name, note: "", host: "doc" }).title ?? name)
        : explore
          ? chatTitle(explore.shown)
          : chatTitle(message),
      start: branch ? "branch" : "new",
      branchedFrom: branch ? { thread: branch.thread, line: String(branch.upTo) } : null,
      ...(purpose ? { purpose } : {}),
      ...(explore ? { explores: { thread: explore.thread, option: explore.option } } : {}),
      ...(plan ? { plans: true } : {}),
      ...(asked ? { asks: true } : {}),
      ...(cwd ? { cwd } : {}),
      ...(about && rel === FOLDER_DOC ? { about } : {}),
    });
    if (privately === "locked")
      await writeFile(path.join(this.threadDir(at.doc, thread), LOCKED_PRIVATE), "");
    this.startingPrivate.delete(thread);
    if (files.length) await this.addTo(at, rel, section, thread, files, []);
    // A branch's agent starts from the bundle and the chat up to the branch point, quoted (10.5).
    if (branch) {
      const from = await this.view(at, rel, text, branch.thread);
      const said = (from?.items ?? [])
        .slice(0, branch.upTo + 1)
        .flatMap((i) =>
          i.kind === "message"
            ? [`${i.role === "person" ? "The person" : "You"}: ${i.text}`]
            : i.kind === "tool"
              ? [`(You used: ${i.title})`]
              : [],
        );
      if (said.length > 0) {
        const shownBranch = message;
        message = [
          "This thread branches from an earlier thread on this section. That thread's chat, up to where it branches, was:",
          said.join("\n\n"),
          "Nothing after that point happened in this thread. The person now says:",
          shownBranch,
        ].join("\n\n");
        this.picked.set(thread, agent ?? this.d.defaultAgent());
        for (const o of options) this.setOption(thread, o.id, o.value);
        await this.send(thread, rel, text, message, at.doc, undefined, shownBranch, false);
        void this.ensureSpare();
        const v = await this.view(at, rel, text, thread);
        return v
          ? { kind: "started", thread: v }
          : { kind: "refused", reason: "The chat couldn't be read back." };
      }
    }
    // An action: Anur writes what it asks for; the person's words ride along.
    const note = message === "-" ? "" : message.trim();
    // Context (run pipeline): what the run is asked and shown as.
    const kind = purpose ?? (plan ? "plan" : asked ? "ask" : null);
    const box = at.tree.sections[index];
    const start = kind
      ? runStart({
          kind,
          box: name,
          note,
          host: "doc",
          earlier,
          ...(box ? { sectionText: sectionBody(text, box) } : {}),
          ...(box && kind === "build"
            ? { tasksAfter: tasksUnder(at.tree.sections, box).map((t) => t.path.at(-1) ?? "") }
            : {}),
        })
      : null;
    let shown = start?.shown ?? explore?.shown;
    if (start) message = start.prompt;
    else if (byVoice) {
      this.byVoice.add(thread);
      shown ??= message;
      message = voiceMessage(message, byVoice.seen, undefined, byVoice.style, byVoice.page);
    }
    this.picked.set(thread, agent ?? this.d.defaultAgent());
    // Picks made before the first message: the host sets them as the session opens.
    for (const o of options) this.setOption(thread, o.id, o.value);
    await this.send(
      thread,
      rel,
      text,
      message,
      at.doc,
      undefined,
      shown,
      // Words Anur wrote, or said aloud, are never a command of the agent's.
      start || byVoice || explore ? false : command,
    );
    void this.ensureSpare();
    const v = await this.view(at, rel, text, thread);
    return v
      ? { kind: "started", thread: v }
      : { kind: "refused", reason: "The chat couldn't be read back." };
  }

  /** The next message in a thread. */
  async send(
    thread: string,
    rel: string,
    text: string,
    message: string,
    knownDoc?: DocId,
    exploring?: string,
    /** What the thread shows as the person's message, when Anur wrote the one sent (an action). */
    shown?: string,
    /** The agent's command picked from the `/` list, by what runs it; false when it can be none. */
    picked?: string | false,
  ): Promise<{ kind: "sent" } | { kind: "refused"; reason: string }> {
    // One sent while a reply runs goes once it ends, never refused.
    while (this.live.get(thread)?.turn)
      await new Promise<void>((done) => {
        this.afterTurn.set(thread, [...(this.afterTurn.get(thread) ?? []), done]);
      });
    const at = await this.d.locate(rel, text);
    if (!at) return { kind: "refused", reason: "Resolve the doc's merge conflict first." };
    const doc = knownDoc ?? at.doc;
    const lines = await this.linesOf(doc, thread);
    const start = lines.find((l) => l.kind === "thread");
    if (!start) return { kind: "refused", reason: "That chat isn't in this doc." };
    let live = this.live.get(thread);
    // Another send took the turn meanwhile: this one waits its turn again.
    if (live?.turn)
      return this.send(thread, rel, text, message, knownDoc, exploring, shown, picked);
    live ??= {
      threadId: thread,
      doc,
      rel,
      turn: null,
      text: "",
      tools: new Map(),
      written: new Set(),
      lastPieces: null,
      pending: null,
      docText: text,
      copyStart: null,
      watching: null,
      merged: new Map(),
    };
    live.cwd = this.cwdOf(lines);
    live.explores = Boolean(start.explores);
    live.rel = rel;
    live.docText = text;
    this.live.set(thread, live);

    // A thread started to explore an option explores it every turn: what it offers goes within it.
    const within = exploring ?? start.explores?.option;
    if (within) this.exploring.set(thread, within);
    else this.exploring.delete(thread);
    const turn = newTurnId();
    live.turn = turn;
    live.turnAt = Date.now();
    live.sent = false;
    live.text = "";
    live.tools = new Map();
    live.written = new Set();
    live.pending = { message, docText: text };
    const agent = this.agentOf(thread, lines);
    live.window =
      tokensOf(
        lines.filter((l): l is KnownThreadLine => "kind" in l),
        agent,
      )?.window ??
      this.windows.get(agent) ??
      null;
    void this.runStatus(thread, doc, live.rel, text, "start");
    const status = this.d.hub.status(agent);
    await this.append(doc, thread, {
      kind: "turn",
      turn,
      event: "start",
      agent: status.agent ? { name: agent, version: status.agent.agent } : null,
      adapter: status.agent ? { name: `${agent}-acp`, version: status.agent.adapter } : null,
      model: null,
      stopReason: null,
      usage: null,
    });
    await this.append(doc, thread, {
      kind: "message",
      turn,
      role: "person",
      text: shown ?? message,
    });
    // A link in what the person wrote is an input of the thread: no attaching needed (10.4).
    const known = new Set(lines.flatMap((l) => (l.kind === "added-input" ? [l.ref] : [])));
    const links = linksIn(shown ?? message).filter((u) => !known.has(u));
    if (links.length) await this.addTo(at, rel, start.section, thread, [], links);
    await this.turnWatch.start(thread);

    // This device's last session for the thread, if any: sessions live on the machine that ran them.
    // A session on another agent can't be resumed here: the thread is rebuilt on this one
    // from its bundle and chat, which Anur keeps whatever the agent.
    const sessions = lines.filter((l) => l.kind === "session");
    const session = sessions.filter((l) => l.dev === this.d.device).at(-1) ?? sessions.at(-1);
    const resume =
      session?.kind === "session" && agentOfLine(session) === agent ? session.session : null;
    // What became of the edits it proposed last turn (4.6).
    const still = ((await this.previews.read(doc, thread))?.parts ?? []).map(
      (p) => p.path.at(-1) ?? "the doc",
    );
    const gone = (live.proposed ?? []).filter((p) => !still.includes(p));
    live.waiting = live.proposed?.length ? { still, gone } : null;
    live.carried = await this.carriedFor(at, start.section, thread);
    // One that needs a look doesn't carry until someone keeps it (18.2).
    live.findings = (await this.findingsFor(at, start.section, rel)).filter((f) => !f.lapsed);
    const standard = pluginContext((await this.d.plugins?.standard?.().catch(() => [])) ?? []);
    live.pluginLines = [
      ...((await this.d.plugins
        ?.context(rel, at.tree.sections[indexIn(at, start.section)]?.path ?? [])
        .catch(() => [])) ?? []),
      ...(standard ? [standard] : []),
    ];
    live.linked = await this.linkedFor(at, start.section, rel, text);
    // An embedded base reaches the agent as its table, not as the embed line (4.11).
    live.embeds = new Map();
    for (const target of new Set(embedTargets(text).filter((t) => /\.base(#|$)/i.test(t)))) {
      const table = await this.d.baseTables?.(rel, target);
      if (table) live.embeds.set(target, table);
    }
    live.runs = Boolean(start.purpose);
    live.builds = start.purpose === "build";
    // The doc as the agent left it last turn, its own edits in it: what it knows of the doc.
    const view = await this.agentView(thread, live);
    // Picked up again, as after a restart: what was last sent is read back, so it isn't sent twice.
    if (resume !== null && live.lastPieces === null) live.lastPieces = await this.readSent(thread);
    await this.makeWorkingCopy(thread, live, at);
    // What the person attached to this message goes with it, as in a chat (10.4).
    const lastSaid = lines.findLastIndex((l) => l.kind === "message" && l.role === "person");
    const attachedNow = lines
      .slice(lastSaid + 1)
      .filter((l) => l.kind === "added-input" && l.thread === thread && l.source !== "link");
    const files = attachedNow.length ? await this.attachedBlock(attachedNow, live.carried) : null;
    // One of the agent's own commands or skills: it goes in a part of its own, last, so the agent
    // runs it, and what it is given is only the words after it (2027-01-02).
    const command =
      picked === false
        ? null
        : commandOf(message, this.d.hub.commands(agent, live.cwd ?? this.d.folder) ?? [], picked);
    if (command) live.pending.command = command;
    const prompt = this.promptFor(
      at,
      start.section,
      rel,
      text,
      files ? `${files}\n\n${message}` : message,
      live,
      resume === null ? lines : null,
      view,
      command ? { skill: isSkill(command.command), name: command.command.name, files } : null,
    );
    if (prompt === null) {
      await this.endTurn(thread, live, "error: The section this chat is on is gone.");
      return { kind: "sent" };
    }
    this.d.hub.route(thread, (m) => {
      // In order: a session line and the turn's end must land as they came.
      const next = (this.fromHost.get(thread) ?? Promise.resolve())
        .then(() => this.onHost(thread, m))
        .catch(() => undefined)
        .finally(() => {
          if (this.fromHost.get(thread) === next) this.fromHost.delete(thread);
        });
      this.fromHost.set(thread, next);
    });
    const spec = await this.spec(thread, agent, resume, live.cwd, start.purpose ?? null);
    // Stopped while it was being prepared: nothing goes to the agent.
    if (live.turn !== turn) return { kind: "sent" };
    live.sent = true;
    this.d.hub.send({
      type: "prompt",
      spec,
      turn,
      text: prompt,
      ...(command ? { command: { invoke: command.command.invoke, input: command.input } } : {}),
    });
    this.later(this.refresh(rel, text, thread));
    if (this.d.namesChats) this.later(this.nameFromFirst(thread, live, message));
    return { kind: "sent" };
  }

  /** The thread's bundle for this doc text, with everything it carries now. */
  private liveBundle(at: Located, index: number, rel: string, text: string, live: Live): Bundle {
    return buildBundle({
      text,
      tree: at.tree,
      index,
      // Named from where the agent runs, so a path it reads from there finds the doc.
      docPath: live.cwd
        ? path.relative(live.cwd, path.join(this.d.folder, rel)).split(path.sep).join("/")
        : rel,
      workingCopy: isVirtualDoc(rel) ? null : path.join(this.copiesOf(live.threadId), rel),
      // A third of the model's window (4.2): this thread's, else the agent's last, else the default.
      budget: budgetFor(live.context?.size ?? live.window ?? null),
      inputs: live.carried ?? [],
      findings: (live.findings ?? []).map((f) => ({
        claim: f.claim,
        source: f.source,
        section: f.section,
        by: f.by,
        who: f.who,
        when: new Date(f.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
        instead: f.instead,
        until: f.until,
        ...(f.concerns ? { concerns: f.concerns } : {}),
        disputed: f.disputed ? { claim: f.disputed.claim, who: f.disputed.who } : null,
      })),
      embeds: live.embeds ?? new Map(),
      extra: live.pluginLines ?? [],
      linked: live.linked?.linked ?? [],
      chat: !live.runs,
      ownOnly: live.builds === true,
      broken: live.linked?.broken ?? [],
      notes: this.notesBeside(rel),
    });
  }

  /** The doc's pieces in the agent's copy that it changed from how the copy began. */
  private ownPieces(
    view: AgentView,
    section: SectionId,
    rel: string,
    live: Live,
  ): BundlePiece[] | null {
    const i = indexIn(view.at, section);
    const j = indexIn(view.startAt, section);
    if (i < 0 || j < 0) return null;
    const began = new Map(
      bundlePieces(this.liveBundle(view.startAt, j, rel, view.startText, live).blocks).map((p) => [
        p.key,
        p.text,
      ]),
    );
    return bundlePieces(this.liveBundle(view.at, i, rel, view.text, live).blocks).filter(
      (p) => p.doc && began.get(p.key) !== p.text,
    );
  }

  /** Where a thread's last-sent bundle is kept, outside the folder: it's this Mac's, never shared. */
  private sentFile(thread: string) {
    return path.join(this.d.appSupport, "agent", "bundles", `${thread}.json`);
  }

  private async saveSent(thread: string, pieces: BundlePiece[]): Promise<void> {
    const file = this.sentFile(thread);
    await mkdir(path.dirname(file), { recursive: true }).catch(() => undefined);
    await writeFile(file, JSON.stringify(pieces)).catch(() => undefined);
  }

  private async readSent(thread: string): Promise<BundlePiece[] | null> {
    try {
      const v = JSON.parse(await readFile(this.sentFile(thread), "utf8")) as unknown;
      return Array.isArray(v) ? (v as BundlePiece[]) : null;
    } catch {
      return null;
    }
  }

  private async forgetSent(thread: string): Promise<void> {
    await rm(this.sentFile(thread), { force: true }).catch(() => undefined);
  }

  /**
   * The agent's working copy as it left it last turn, and as that turn started: the sections
   * that differ are the ones it wrote. Null with no copy, or none from this run of Anur.
   */
  private async agentView(thread: string, live: Live): Promise<AgentView | null> {
    if (isVirtualDoc(live.rel) || live.copyStart === null) return null;
    const copy = await readFile(path.join(this.copiesOf(thread), live.rel), "utf8").catch(
      () => null,
    );
    if (copy === null || copy === live.copyStart) return null;
    const at = await this.d.locate(live.rel, copy);
    const startAt = await this.d.locate(live.rel, live.copyStart);
    return at && startAt ? { at, text: copy, startAt, startText: live.copyStart } : null;
  }

  /**
   * What the agent is sent: on a new session, the bundle, then (for a
   * rebuilt one) the chat so far, then the message; later, the message, with
   * only what changed since the agent last knew it (bundle-changes.ts).
   */
  private promptFor(
    at: Located,
    section: SectionId,
    rel: string,
    text: string,
    message: string,
    live: Live,
    rebuildFrom: KnownThreadLine[] | null,
    view: AgentView | null = null,
    /** The agent's command the message runs: this then gives only what goes before it. */
    runs: { skill: boolean; name: string; files: string | null } | null = null,
  ): string | null {
    const index = indexIn(at, section);
    if (index < 0) return null;
    // One of the agent's own, such as /compact, in a chat it knows: alone, as below.
    if (runs && !runs.skill && !rebuildFrom) {
      if (FORGETS.has(runs.name)) {
        live.lastPieces = null;
        void this.forgetSent(live.threadId);
      }
      return runs.files ?? "";
    }
    // A command for the agent (/compact, /clear) runs only as the whole message: it goes alone,
    // and what Anur would have said waits for the next turn, nothing marked as sent.
    const command = rebuildFrom || runs ? null : agentCommand(message);
    if (command) {
      if (FORGETS.has(command)) {
        live.lastPieces = null;
        void this.forgetSent(live.threadId);
      }
      return message.trim();
    }
    const made = this.liveBundle(at, index, rel, text, live);
    // The doc's pieces the agent wrote itself: its copy's, where they differ from how the copy began.
    const viewPieces = view ? this.ownPieces(view, section, rel, live) : null;
    const bundle = made.markdown;
    const parts: string[] = [];
    if (rebuildFrom) {
      parts.push(bundle);
      const begun = rebuildFrom.find((l) => l.kind === "thread");
      const purpose = begun?.kind === "thread" ? begun.purpose : undefined;
      const said = rebuildFrom.flatMap((l) => (l.kind === "message" ? [l] : []));
      // An action's first message is shown short; the agent gets what Anur sent.
      const first = said.findIndex((l) => l.role === "person");
      if (purpose && first >= 0) {
        const m = said[first];
        const note =
          m?.text.replace(/^((Build|Check) this section|Do it|Execute|Fact-check):? ?/, "") ?? "";
        const name = at.tree.sections[index]?.path.at(-1) ?? "";
        if (m)
          said[first] = {
            ...m,
            text: runStart({ kind: purpose, box: name, note, host: "doc" }).prompt,
          };
      }
      if (said.length > 0) {
        parts.push(
          "Earlier in this thread:",
          said.map((l) => `${l.role === "person" ? "The person" : "You"}: ${l.text}`).join("\n\n"),
        );
      }
      // What it read, searched and ran then, so it starts from there, not from nothing.
      const used = usedText(rebuildFrom);
      if (used) parts.push(used);
    } else {
      // Only what changed since the agent last knew it, when the agent reports its context, so a
      // compaction can be heard. One that never has gets the whole bundle again when it changed.
      const change = bundleChange(made, { sent: live.lastPieces, view: viewPieces });
      const told = live.context
        ? change
        : change.kind === "none"
          ? change
          : bundleChange(made, { sent: null });
      if (told.kind !== "none") parts.push(told.text);
    }
    live.lastPieces = bundlePieces(made.blocks);
    void this.saveSent(live.threadId, live.lastPieces);
    // What became of its proposed edits since its last turn (4.6).
    const w = live.waiting;
    if (w && (w.gone.length > 0 || w.still.length > 0)) {
      const names = (xs: string[]) => xs.map((x) => `"${x}"`).join(", ");
      parts.push(
        [
          w.gone.length > 0
            ? `Since your last turn the person used or set aside your edit to ${names(w.gone)}; the doc as it is now is what counts.`
            : "",
          w.still.length > 0
            ? `Your edit to ${names(w.still)} is still waiting for them to use; your working copy starts with it.`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    }
    // How its edits reach the doc in the person's mode now, told again when that changes (30.38).
    const lands = this.editsLand(live.threadId);
    if (rebuildFrom || live.toldLands !== lands) {
      parts.push(landingNote(lands));
      live.toldLands = lands;
    }
    if (runs) return [...parts, ...(runs.files ? [runs.files] : [])].join("\n\n");
    parts.push(parts.length > 0 ? `---\n\n${message}` : message);
    return parts.join("\n\n");
  }

  private async spec(
    thread: string,
    agent: AgentId,
    resume: string | null,
    cwd: string = this.d.folder,
    /** An Execute or Fact-check: every tool. A thinking chat gets fewer, so each prompt costs less. */
    purpose: Purpose | null = null,
  ): Promise<SessionSpec> {
    const dir = path.join(this.d.appSupport, "agent", "hooks");
    await mkdir(dir, { recursive: true });
    const config = path.join(dir, `${thread}.json`);
    const anurDir = path.join(this.d.folder, ANUR_DIR);
    const anurDirs = await this.anurDirsAll();
    await writeFile(
      config,
      JSON.stringify({
        folder: this.d.folder,
        anurDir,
        // Every home's `.anur/` is the agent's to leave alone, not only the folder's (18.15.2).
        anurDirs,
        thread,
        log: path.join(dir, `${thread}.log.jsonl`),
        copies: this.copiesOf(thread),
        copiesRoot: this.copiesRoot,
        starts: this.startsOf(thread),
        denies: await this.ownDenyRules(),
      }),
    );
    const mcp = this.d.mcp ?? null;
    let token = this.tokens.get(thread);
    if (mcp && !token) {
      token = mcp.socket.issue((tool, args) => this.tool(thread, tool, args));
      this.tokens.set(thread, token);
    }
    return {
      thread,
      agent,
      cwd,
      resume,
      // The token travels in the environment, never on the command line.
      mcp:
        mcp && token
          ? {
              command: this.d.node,
              args: [mcp.script],
              env: [
                ...Object.entries(this.d.asNode ?? ELECTRON_AS_NODE).map(([name, value]) => ({
                  name,
                  value,
                })),
                { name: "ANUR_SOCKET", value: mcp.socket.path },
                { name: "ANUR_TOKEN", value: token },
                { name: "ANUR_PLUGINS", value: (this.d.plugins?.ids() ?? []).join(",") },
                { name: "ANUR_FOLDER", value: this.d.folder },
                // With voice mode switched on (Settings → Voice), a chat may be a voice chat, which
                // runs the app's actions on most turns: that tool is in its prompt. A session is
                // opened before its chat is known, so this can't wait to learn which it is.
                ...(this.d.voiceOn?.() ? [{ name: "ANUR_VOICE", value: "1" }] : []),
                // Off, the browser's tool isn't listed at all; a session started before it's on gets it next time.
                ...(this.d.browserOn?.() ? [{ name: "ANUR_BROWSER", value: "1" }] : []),
              ],
            }
          : null,
      hookLog: path.join(dir, `${thread}.log.jsonl`),
      ...(purpose ? {} : { tools: THINKING_TOOLS }),
      // The agent's adapter puts this into that agent's own settings.
      guard: {
        hook: hookCommand(
          this.d.node,
          this.d.hookScript,
          config,
          process.platform,
          this.d.asNode ?? ELECTRON_AS_NODE,
        ),
        config,
        anurDir,
        anurDirs,
        copies: this.copiesOf(thread),
      },
    };
  }

  stop(thread: string): void {
    this.d.hub.send({ type: "cancel", thread });
    const live = this.live.get(thread);
    if (!live) return;
    // Still being prepared, so the agent has nothing to cancel: the turn ends here.
    if (live.turn && !live.sent)
      void this.endTurn(thread, live, "cancelled").catch(() => undefined);
    // Already over, but the page missed it: show it as it is.
    else if (!live.turn) void this.refresh(live.rel, live.docText, thread).catch(() => undefined);
  }

  /**
   * One question to the person's own agent, outside any thread (20.6): a
   * fresh session that may use no tools (each permission ask is refused),
   * closed once it answers. Resolves with the answer's text.
   */
  async askOnce(
    text: string,
    timeoutMs = 180_000,
    bare = false,
    /**
     * Who answers, and on which of its choices (its model, its effort); null for the agent a new
     * chat runs on, as it comes. With no agent, the choices are for that same agent.
     */
    as: { agent: AgentId | null; picks: readonly { id: string; value: string }[] } | null = null,
    /**
     * `tokens`: what the answer took in all (in, out and cached), when the agent says.
     * `working`: who answers once asked, and again once its answer starts coming.
     */
    hear: {
      tokens?: (count: number) => void;
      working?: (w: { agent: AgentId; writing: boolean }) => void;
    } = {},
  ): Promise<string> {
    const thread = `ask-${randomBytes(6).toString("hex")}`;
    const turn = randomBytes(6).toString("hex");
    const agent = as?.agent ?? this.d.defaultAgent();
    const full = await this.spec(thread, agent, null);
    // Bare: no tools, no MCP servers, none of the person's settings or CLAUDE.md, and a
    // one-line system prompt, so it answers from the prompt alone at a fraction of the tokens.
    const spec = bare ? { ...full, tools: [], mcp: null, bare: true } : full;
    // Said before the session opens: the host sets each as the session starts, where the agent
    // offers it. The model first, since it decides which efforts there are.
    const picks = [...(as?.picks ?? [])].sort(
      (a, b) => Number(b.id === "model") - Number(a.id === "model"),
    );
    for (const p of picks) this.d.hub.send({ type: "option", thread, id: p.id, value: p.value });
    return new Promise((resolve, reject) => {
      let out = "";
      const finish = () => {
        clearTimeout(timer);
        this.d.hub.drop(thread); // Closes the session too.
      };
      const timer = setTimeout(() => {
        finish();
        reject(new Error("The agent took over three minutes to answer."));
      }, timeoutMs);
      this.d.hub.route(thread, (m) => {
        if (m.type === "text") {
          if (!out && m.text) hear.working?.({ agent, writing: true });
          out += m.text;
        } else if (m.type === "permission")
          this.d.hub.send({ type: "permission", request: m.request, option: null });
        else if (m.type === "turn-end") {
          finish();
          if (m.usage) {
            const u = m.usage;
            hear.tokens?.(u.input + u.output + u.cacheRead + u.cacheWrite);
          }
          resolve(out);
        } else if (m.type === "error") {
          finish();
          reject(new Error(m.message));
        }
      });
      hear.working?.({ agent, writing: false });
      this.d.hub.send({ type: "prompt", spec, turn, text });
    });
  }

  /** The session kept open for short questions (intent): started once, used for a few, then replaced. */
  private kept: {
    thread: string;
    agent: AgentId;
    turns: number;
    spec: SessionSpec;
    ready: Promise<void>;
  } | null = null;
  private keptLine: Promise<unknown> = Promise.resolve();

  private async keptSession(system: string, modelLike: string | null) {
    const agent = this.d.defaultAgent();
    // A few questions a session: each carries the ones before, so a long one slows.
    if (this.kept?.agent === agent && this.kept.turns < 10) return this.kept;
    if (this.kept) this.d.hub.drop(this.kept.thread);
    const thread = `intent-${randomBytes(6).toString("hex")}`;
    const full = await this.spec(thread, agent, null);
    const spec: SessionSpec = { ...full, tools: [], mcp: null, system };
    const ready = new Promise<void>((resolve) => {
      // An agent that offers no choices is asked on its default.
      const timer = setTimeout(resolve, 5000);
      this.d.hub.route(thread, (m) => {
        if (m.type !== "options") return;
        const opt = m.options.find((o) => o.id === "model" || /model/i.test(o.name));
        const like = modelLike ? new RegExp(modelLike, "i") : null;
        const want = like
          ? opt?.choices.find((c) => like.test(c.value) || like.test(c.name))
          : null;
        if (opt && want && opt.current !== want.value)
          this.d.hub.send({ type: "option", thread, id: opt.id, value: want.value });
        clearTimeout(timer);
        resolve();
      });
    });
    this.d.hub.send({ type: "warm", spec });
    this.kept = { thread, agent, turns: 0, spec, ready };
    return this.kept;
  }

  /** The agent a new chat would run on now. */
  agentNow(): AgentId {
    return this.d.defaultAgent();
  }

  /** Open the kept session ahead, so the first told line doesn't wait for it. */
  warmKept(system: string, modelLike: string | null): void {
    void this.keptSession(system, modelLike).catch(() => undefined);
  }

  /**
   * One short question on the kept session, with no tools: the answer's text.
   * One at a time; a slow or failed one closes the session, and the next opens another.
   */
  askKept(system: string, text: string, modelLike: string | null, timeoutMs = 12_000) {
    const run = this.keptLine.then(async () => {
      const s = await this.keptSession(system, modelLike);
      await s.ready;
      s.turns += 1;
      const turn = randomBytes(6).toString("hex");
      return new Promise<string>((resolve, reject) => {
        let out = "";
        const lose = (why: string) => {
          clearTimeout(timer);
          this.d.hub.drop(s.thread);
          if (this.kept === s) this.kept = null;
          reject(new Error(why));
        };
        const timer = setTimeout(() => {
          lose("The agent took too long.");
        }, timeoutMs);
        this.d.hub.route(s.thread, (m) => {
          if (m.type === "text") out += m.text;
          else if (m.type === "permission")
            this.d.hub.send({ type: "permission", request: m.request, option: null });
          else if (m.type === "turn-end") {
            clearTimeout(timer);
            resolve(out);
          } else if (m.type === "error") lose(m.message);
        });
        this.d.hub.send({ type: "prompt", spec: s.spec, turn, text });
      });
    });
    this.keptLine = run.catch(() => undefined);
    return run;
  }

  private async endTurn(thread: string, live: Live, stopReason: string, usage: unknown = null) {
    this.asking.delete(thread);
    const turn = live.turn;
    if (!turn) return;
    // Findings the reply ends with become findings to keep (run pipeline, Check), out of its text.
    const said = findingsInReply(live.text);
    if (said.text)
      await this.append(live.doc, thread, {
        kind: "message",
        turn,
        role: "agent",
        text: said.text,
      });
    for (const f of said.findings)
      await this.append(live.doc, thread, {
        kind: "finding",
        turn,
        claim: f.claim,
        source: f.source,
      });
    await this.append(live.doc, thread, {
      kind: "turn",
      turn,
      event: "end",
      agent: null,
      adapter: null,
      model: null,
      stopReason,
      usage,
      context: live.context ?? null,
    });
    // The reply is on disk; the thread stays busy until its edits are a preview,
    // so nothing reads it finished with its preview still missing.
    live.text = "";
    const pushed = turnPushed(live.tools.values());
    live.tools = new Map();
    this.turnWatch.stop(thread);
    await this.mergeCopies(thread, live).catch((e: unknown) => {
      console.error("Anur couldn't turn the thread's edits into a preview:", e);
    });
    await this.setHeldMarks();
    live.proposed = ((await this.previews.read(live.doc, thread))?.parts ?? []).map(
      (p) => p.path.at(-1) ?? "the doc",
    );
    live.turn = null;
    live.pending = null;
    const waiting = this.afterTurn.get(thread) ?? [];
    this.afterTurn.delete(thread);
    for (const go of waiting) go();
    this.watchCopies(thread, live);
    await this.refresh(live.rel, live.docText, thread);
    await this.runStatus(thread, live.doc, live.rel, live.docText, "end");
    // A push, by hand or through Git, leaves this turn's last lines (and by hand, .anur/) behind.
    if (pushed) void this.syncAfterPush();
  }

  private async syncAfterPush(): Promise<void> {
    const on = (await this.d.plugins?.standard?.().catch(() => [])) ?? [];
    if (!on.some((p) => p.id === GIT)) return;
    const said = await this.d.plugins?.act?.(GIT, "syncNow").catch((e: unknown) => String(e));
    if (said) console.log(`Anur: Git sync after a push by hand: ${said}`);
  }

  /** Where each part's section is in the doc, by section ID. */
  private static byId(at: Located) {
    return (part: PreviewPart) => {
      const i = part.section ? indexIn(at, part.section) : -1;
      return i >= 0 ? (at.tree.sections[i]?.subtreeRange ?? null) : null;
    };
  }

  private static spans(at: Located) {
    return at.tree.sections.map((s, i) => ({
      id: at.ids[i] as SectionId,
      path: s.path,
      subtreeRange: s.subtreeRange,
    }));
  }

  /** The doc with this thread's preview made, written where the agent will edit it. */
  private async makeWorkingCopy(thread: string, live: Live, at: Located): Promise<void> {
    // The system map's doc is never a file: the agent works in the repos (29.1).
    if (live.rel === SYSTEM_DOC) return;
    const dir = this.copiesOf(thread);
    // A new turn: the last one's copies stop being watched, and start again from the doc.
    live.watching?.stop();
    live.watching = null;
    live.merged.clear();
    await rm(dir, { recursive: true, force: true });
    await rm(this.startsOf(thread), { recursive: true, force: true });
    // The whole folder's doc isn't a file either: docs it edits are copied in as it reads them.
    if (live.rel === FOLDER_DOC) {
      await mkdir(dir, { recursive: true });
      return;
    }
    const preview = await this.previews.read(at.doc, thread);
    const start = withPreview(live.docText, preview?.parts ?? [], Threads.byId(at));
    const copy = path.join(dir, live.rel);
    await mkdir(path.dirname(copy), { recursive: true });
    await writeFile(copy, start);
    live.copyStart = start;
  }

  /**
   * The turn is over: what the agent changed in each working copy is merged
   * onto that doc as it is now, with the thread's preview, and becomes the
   * thread's new preview of it.
   */
  private async mergeCopies(
    thread: string,
    live: Live,
    linked = false,
    /** Mid-turn: only the thread's own doc, so the map shows each edit as it's saved. */
    ownOnly = false,
  ): Promise<void> {
    const dir = this.copiesOf(thread);
    const files = ownOnly ? [live.rel] : await listFiles(dir);
    const madeBefore = new Set(live.created?.keys() ?? []);
    for (const rel of files) {
      const copy = await readFile(path.join(dir, rel), "utf8").catch(() => null);
      if (copy === null || !rel.toLowerCase().endsWith(".md")) continue;
      const own = rel === live.rel;
      // The thread's own doc: the page's text. Another doc: the file as it is now.
      const decided = own
        ? live.docText
        : await readFile(path.join(this.d.folder, rel), "utf8").catch(() => null);
      const made = live.created?.get(rel);
      if (made && decided !== null && decided === live.merged.get(rel)) {
        // A doc this thread made, revised before anyone touched it: revised in place.
        if (copy !== decided) await this.reviseCreated(made, rel, copy, live);
        continue;
      }
      if (decided === null) {
        // A doc the agent made (15.6): nothing to propose against, so it's
        // kept in the folder as made, and noted in the thread with Undo. Never
        // in attachments or an attached folder: beside the doc instead (30.41).
        const home = pageHome(rel, live.rel, await this.keptFolders(thread, live));
        // Made for a section removed while this ran (30.43): newer wins, so it isn't kept.
        if (!live.created?.has(home)) {
          if (live.skipped?.has(home)) continue;
          const before = live.copyStart ?? live.docText;
          if (staleFor(home, copy, live.rel, before, live.docText)) {
            (live.skipped ??= new Set()).add(home);
            await this.append(live.doc, thread, {
              kind: "page-gone",
              doc: home,
              why: "skipped",
              text: copy,
            });
            await this.refresh(live.rel, live.docText, thread);
            continue;
          }
        }
        if (home !== rel) {
          await mkdir(path.dirname(path.join(dir, home)), { recursive: true });
          await rename(path.join(dir, rel), path.join(dir, home));
          const made = live.created?.get(home);
          if (made) await this.reviseCreated(made, home, copy, live);
          else live.merged.set(home, await this.keepCreated(thread, live, home, copy));
          continue;
        }
        live.merged.set(rel, await this.keepCreated(thread, live, rel, copy));
        continue;
      }
      // Another doc's copy is merged from the text the hook made it from: the doc may have
      // changed since, and from the doc as it is now a stale copy would read as undoing that.
      const start = own
        ? (live.copyStart ?? decided)
        : ((await readFile(path.join(this.startsOf(thread), rel), "utf8").catch(() => null)) ??
          decided);
      const last = live.merged.get(rel);
      if (copy === start || last === copy) continue;
      live.merged.set(rel, copy);
      const at = await this.d.locate(rel, decided);
      if (!at) continue;
      const existing = await this.previews.read(at.doc, thread);
      const current = withPreview(decided, existing?.parts ?? [], Threads.byId(at));
      // Merged as git would: where the copy clashes with newer text, the newer wins (30.42).
      // Its earlier edit this turn is in the doc already (edits land): what it wrote since
      // goes onto that, or the two would clash where they overlap and the later one be lost.
      const landed = last !== undefined && merge3(start, decided, last, "ours").text === decided;
      const parts = partsFromCopy(decided, landed ? last : start, current, copy, Threads.spans(at));
      await this.previews.write(at.doc, thread, parts);
      this.d.previewsChanged(rel);
      // An edit to another doc shows on that doc's page; the thread says where.
      const sections = parts.map((p) => p.path);
      const said = live.proposedTo?.get(rel);
      if (!own && sections.length > 0 && said !== JSON.stringify(sections)) {
        (live.proposedTo ??= new Map()).set(rel, JSON.stringify(sections));
        await this.append(live.doc, thread, { kind: "proposed", doc: rel, sections });
      }
      // The setting: edits are used as they land. An open doc's page applies
      // them itself, as the only writer of an open doc's file; here, the rest.
      if (this.editsLand(thread) && !this.d.isOpen?.(rel)) await this.applyToFile(rel, thread);
    }
    if (ownOnly) return;
    // Notes made this turn are linked from the thread's section by Anur (33.8), as part of
    // its edit of the doc, which lands or waits by the mode as any edit does.
    const madeNow = [
      ...[...(live.created?.keys() ?? [])].filter((r) => !madeBefore.has(r)),
      ...(live.shellMade ?? []),
    ];
    delete live.shellMade;
    // An Execute's result line names the notes it reported making (38.13): only the rest are linked.
    const reported = live.builds ? outcomeOf(await this.linesOf(live.doc, thread)) : null;
    const name = (r: string) => path.basename(r).replace(/\.md$/i, "").toLowerCase();
    const toLink = madeNow.filter((r) => !reported?.made?.some((m) => name(m) === name(r)));
    if (!linked && toLink.length > 0 && (await this.linkNotes(thread, live, toLink)))
      await this.mergeCopies(thread, live, true);
  }

  /** The thread's working copy of its doc, with links to `notes` in its section; true when it changed. */
  private async linkNotes(thread: string, live: Live, notes: readonly string[]): Promise<boolean> {
    const file = path.join(this.copiesOf(thread), live.rel);
    const text = (await readFile(file, "utf8").catch(() => null)) ?? live.copyStart ?? live.docText;
    const begun = (await this.linesOf(live.doc, thread)).find((l) => l.kind === "thread");
    if (begun?.kind !== "thread") return false;
    const at = await this.d.locate(live.rel, text);
    const section = at ? at.tree.sections[indexIn(at, begun.section)] : undefined;
    if (!section || section.index === 0) return false;
    const next = withNoteLinks(text, section, notes);
    if (next === text) return false;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, next);
    return true;
  }

  /**
   * The turn is over, but a background shell or subagent it started may
   * still edit the copies: watch them for a while, and merge each change
   * into the preview too. The next turn starts fresh copies (3.6).
   */
  private watchCopies(thread: string, live: Live): void {
    live.watching?.stop();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let watcher: FSWatcher;
    try {
      watcher = watch(this.copiesOf(thread), { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!live.turn) void this.mergeCopies(thread, live).catch(() => undefined);
        }, 800);
      });
      watcher.on("error", () => undefined);
    } catch {
      return; // No copies were made this turn.
    }
    const stop = () => {
      clearTimeout(timer);
      clearTimeout(end);
      watcher.close();
      if (live.watching === handle) live.watching = null;
    };
    const end = setTimeout(stop, WATCH_AFTER_TURN_MS);
    const handle = { stop };
    live.watching = handle;
    // An edit made while the turn wrapped up, or before the Mac's watcher woke, sends no
    // event: one merge soon after catches it; unchanged copies are skipped.
    timer = setTimeout(() => {
      if (!live.turn) void this.mergeCopies(thread, live).catch(() => undefined);
    }, 800);
  }

  /** The person picked a mode or model for the thread. */
  /** A thread's mode and model: its session's, else the agent's last known, so a reopened thread can pick. */
  private optionsOf(thread: string, agent: AgentId): SessionOption[] {
    return this.options.get(thread) ?? this.d.knownOptions?.(agent) ?? [];
  }

  /** Of these threads, those whose mode lands edits as they come (the open page asks). */
  landing(threads: readonly string[]): string[] {
    return threads.filter((t) => this.editsLand(t));
  }

  /**
   * Edits land as they come in a mode that acts without asking; otherwise they're proposals.
   * An edit from the person's terminal always lands: that agent could write the file
   * itself, so holding its edit for approval would only add a step (P0.5).
   */
  private editsLand(thread: string): boolean {
    if (thread === TERMINAL_EDIT) return true;
    // An agent whose threads always run in its auto mode lands its edits as auto does.
    if (autoOnly(this.picked.get(thread) ?? this.ranOn.get(thread) ?? this.d.defaultAgent()))
      return true;
    return editsLand(
      this.options.get(thread) ??
        this.d.knownOptions?.(this.picked.get(thread) ?? this.d.defaultAgent()),
    );
  }

  /** A prompt waiting on the person in each thread (a plan to approve, a question), for its map box. */
  /** A box's status as an Execute on it began, by thread: what "nothing to do" goes back to. */
  private readonly beforeRun = new Map<string, SectionStatus | null>();
  /** Runs started on a task with no text and nothing under it (31.16). */
  private readonly emptyRun = new Set<string>();
  private readonly asking = new Map<string, { request: string; option: string }>();

  /** Whether any thread is working, or waiting on the person, so nothing should restart under it. */
  busy(): boolean {
    return this.asking.size > 0 || [...this.live.values()].some((l) => l.turn !== null);
  }

  /** The person answered a prompt: its thread no longer waits on them. */
  answered(request: string): void {
    for (const [thread, a] of this.asking)
      if (a.request === request) {
        this.asking.delete(thread);
        const live = this.live.get(thread);
        if (live) void this.refresh(live.rel, live.docText, thread).catch(() => undefined);
      }
  }

  /** A proposed action was run: the proposing thread links its Build, and its box goes. */
  async actionRun(rel: string, text: string, thread: string, action: string, run: string) {
    const at = await this.d.locate(rel, text);
    if (!at) return;
    await this.append(at.doc, thread, { kind: "action-run", action, thread: run });
    await this.refresh(rel, text, thread);
  }

  /**
   * Voice mode asks in this chat: from here it answers on voice's own agent, model and
   * thinking level, whatever it was on, so a spoken answer comes as fast anywhere (Harshit,
   * 2026-12-10). They stay voice's own picks, not what the person's next chat starts on.
   * Asked again with nothing changed, it does nothing.
   */
  voiceTakes(
    thread: string,
    agent: AgentId,
    picks: readonly { id: string; value: string }[],
  ): void {
    this.byVoice.add(thread);
    if ((this.picked.get(thread) ?? this.ranOn.get(thread)) !== agent) this.setAgent(thread, agent);
    for (const p of picks) {
      const now = this.options.get(thread)?.find((o) => o.id === p.id)?.current;
      if (now !== p.value) this.setOption(thread, p.id, p.value);
    }
  }

  setOption(thread: string, id: string, value: string): void {
    const now =
      this.options.get(thread) ??
      this.d.knownOptions?.(this.picked.get(thread) ?? this.d.defaultAgent());
    if (now)
      this.options.set(
        thread,
        now.map((o) => (o.id === id ? { ...o, current: value } : o)),
      );
    this.d.hub.send({ type: "option", thread, id, value });
  }

  private async onHost(thread: string, m: ToMain): Promise<void> {
    const live = this.live.get(thread);
    if (m.type === "options") {
      this.options.set(thread, m.options);
      if (live) {
        const lines = await this.linesOf(live.doc, thread);
        // A voice chat's quick model and low thinking are voice's own: not what the next chat starts on.
        if (!this.byVoice.has(thread))
          this.d.rememberOptions?.(this.agentOf(thread, lines), m.options);
      }
      if (live) await this.refresh(live.rel, live.docText, thread);
      return;
    }
    if (!live?.turn) return;
    switch (m.type) {
      case "session":
        await this.append(live.doc, thread, {
          kind: "session",
          session: m.session,
          event: m.event,
          agent: m.agent,
        });
        // The session now says which agent the thread is on.
        this.ranOn.set(thread, m.agent);
        this.picked.delete(thread);
        return;
      case "text":
        live.text += m.text;
        this.d.emit({ kind: "text", thread, turn: m.turn, text: m.text });
        return;
      case "tool": {
        const prev = live.tools.get(m.toolUse);
        // What the agent wrote before this step is kept as its own message,
        // where it was written: a reloaded thread reads as it ran, a note
        // and then its steps, never all the notes piled before the report.
        const said = prev ? "" : live.text.trim();
        if (said) {
          live.text = "";
          await this.append(live.doc, thread, {
            kind: "message",
            turn: m.turn,
            role: "agent",
            text: said,
          });
        }
        // A path into the working copies reads as what it is: the working copy of that doc.
        const title = (m.title || prev?.title || "A tool")
          .split(`${this.copiesOf(thread)}/`)
          .join("working copy of ");
        // A tool's input comes on its first updates, its output on the last: keep both.
        const input = m.input ?? prev?.input ?? null;
        const toolName = m.name ?? prev?.name ?? null;
        live.tools.set(m.toolUse, { title, status: m.status, input, name: toolName });
        this.d.emit({
          kind: "tool",
          thread,
          turn: m.turn,
          toolUse: m.toolUse,
          title,
          status: m.status,
        });
        if ((m.status === "completed" || m.status === "failed") && !live.written.has(m.toolUse)) {
          live.written.add(m.toolUse);
          // The Write is done or failed: the page goes back to the doc, and its edit lands as any does.
          if (live.drafting?.toolUse === m.toolUse) this.endDraft(thread, live);
          // An options call that failed: its cards go.
          if (live.offering?.delete(m.toolUse)) await this.refresh(live.rel, live.docText, thread);
          // What it brought in from outside the bundle is an input (4.3).
          const captured =
            m.status === "completed"
              ? classify({
                  name: toolName,
                  input,
                  output: m.output,
                  folder: this.d.folder,
                  copies: this.copiesOf(thread),
                  doc: live.rel,
                  made: live.made ?? new Set(),
                })
              : null;
          // Files the thread writes are its own work: reading them back brings nothing in.
          const fields: Record<string, unknown> =
            typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
          const written = fields.file_path;
          const edited =
            m.status === "completed" &&
            typeof written === "string" &&
            /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(toolName ?? "")
              ? path.resolve(this.d.folder, written)
              : null;
          if (edited) (live.made ??= new Set()).add(edited);
          // A file is kept as it is on disk: the agent's read tool numbers its lines.
          const content =
            captured?.source === "file"
              ? ((await readFile(
                  path.isAbsolute(captured.ref)
                    ? captured.ref
                    : path.join(this.d.folder, captured.ref),
                  "utf8",
                ).catch(() => null)) ?? captured.text)
              : (captured?.text ?? null);
          const hash =
            content != null
              ? await this.storeFor(captured?.local).put(new TextEncoder().encode(content))
              : null;
          await this.append(live.doc, thread, {
            kind: "tool",
            turn: m.turn,
            toolUse: m.toolUse,
            name: title.slice(0, 200),
            input,
            status: m.status,
            result: hash,
          });
          if (captured)
            await this.append(live.doc, thread, {
              kind: "input",
              turn: m.turn,
              toolUse: m.toolUse,
              source: captured.source,
              label: captured.label,
              ref: captured.ref,
              hash,
              trust: captured.trust,
              ...(captured.local ? { local: true } : {}),
            });
          // An edit to its own doc shows on the map now, not when the turn ends: the shell
          // can write it too (a heredoc), and an unchanged copy is skipped.
          if (
            edited === path.join(this.copiesOf(thread), live.rel) ||
            (m.status === "completed" && toolName === "Bash")
          )
            await this.mergeCopies(thread, live, false, true).catch((e: unknown) => {
              console.error("Anur couldn't show the thread's edit yet:", e);
            });
        }
        return;
      }
      case "draft": {
        const own = path.resolve(m.path) === path.join(this.copiesOf(thread), live.rel);
        if (!own || m.turn !== live.turn || !this.d.draftChanged || !this.editsLand(thread)) return;
        // A new map only: the doc had its title, properties or a template's headings, nothing more.
        const from = live.copyStart ?? "";
        if (!isNewMap(from)) return;
        if (live.drafting && Date.now() - live.drafting.at < 500) return;
        const text = m.adds ? `${from}${m.text}` : draftOver(from, m.text);
        if (text.trim() === from.trim()) return;
        live.drafting = { toolUse: m.toolUse, at: Date.now() };
        if (!this.draftBase.has(live.rel)) this.draftBase.set(live.rel, live.docText);
        this.d.draftChanged(live.rel, thread, text);
        return;
      }
      case "draft-call": {
        if (m.tool !== "anur_offer_options" || m.turn !== live.turn) return;
        const options = optionsSoFar(m.args.options).map(({ why, ...o }) => ({
          ...o,
          ...(why ? { why } : {}),
        }));
        if (options.length === 0) return;
        const was = live.offering?.get(m.toolUse);
        (live.offering ??= new Map()).set(m.toolUse, {
          id: `draft${m.toolUse}`.slice(0, 64),
          at: new Date().toISOString(),
          dev: this.d.device,
          seq: 0,
          kind: "options",
          turn: m.turn,
          options: options.map((o, i) => ({
            ...o,
            id: was?.options[i]?.title === o.title ? was.options[i].id : optionId(),
          })),
          within: this.exploring.get(thread) ?? null,
          heading: headingOf(m.args.heading),
          several: true,
        });
        await this.refresh(live.rel, live.docText, thread);
        return;
      }
      case "permission": {
        const allow =
          m.options.find((o) => o.kind === "allow_once") ??
          m.options.find((o) => o.kind.startsWith("allow"));
        if (allow) {
          this.asking.set(thread, { request: m.request, option: allow.id });
          void this.refresh(live.rel, live.docText, thread).catch(() => undefined);
        }
        this.d.emit({
          kind: "permission",
          thread,
          request: m.request,
          title: m.title,
          options: m.options,
          plan: m.plan ?? null,
        });
        return;
      }
      case "turn-end":
        if (live.drafting) this.endDraft(thread, live);
        live.offering?.clear();
        await this.endTurn(thread, live, m.stopReason, m.usage);
        return;
      case "compacted":
        // The agent compacted: its summary may have dropped the bundle, so the next turn sends it whole.
        live.lastPieces = null;
        await this.forgetSent(thread);
        return;
      case "context": {
        // The context shrank by half or more: the agent compacted it, and the
        // bundle may be summarised away, so the next turn sends it again (4.7).
        if (live.context && m.used < live.context.used / 2) {
          live.lastPieces = null;
          void this.forgetSent(thread);
        }
        live.context = { used: m.used, size: m.size };
        const lines = await this.linesOf(live.doc, thread);
        this.windows.set(this.agentOf(thread, lines), m.size);
        return;
      }
      case "error": {
        if (m.message === "resume-failed" && live.pending) {
          // The saved session is gone, as after Claude Code removes old transcripts: rebuild it.
          const { message, docText, command } = live.pending;
          const at = await this.d.locate(live.rel, docText);
          const lines = await this.linesOf(live.doc, thread);
          const start = lines.find((l) => l.kind === "thread");
          const prompt =
            at && start?.kind === "thread"
              ? this.promptFor(
                  at,
                  start.section,
                  live.rel,
                  docText,
                  message,
                  live,
                  lines.slice(0, -1),
                  null,
                  command
                    ? { skill: isSkill(command.command), name: command.command.name, files: null }
                    : null,
                )
              : null;
          if (prompt) {
            this.d.hub.send({
              type: "prompt",
              spec: await this.spec(
                thread,
                this.agentOf(thread, lines),
                null,
                this.cwdOf(lines),
                start?.kind === "thread" ? (start.purpose ?? null) : null,
              ),
              turn: live.turn,
              text: prompt,
              ...(command
                ? { command: { invoke: command.command.invoke, input: command.input } }
                : {}),
            });
            return;
          }
        }
        const said =
          m.message === "sign-in-required"
            ? "The agent isn't signed in. Sign in above, then send your message again."
            : m.message;
        await this.endTurn(thread, live, `error: ${said}`);
        return;
      }
    }
  }

  /** The doc's previews, each part's heading path as it is in `text`. */
  async listPreviews(rel: string, text: string) {
    const at = await this.d.locate(rel, text);
    if (!at) return [];
    const previews = await this.previews.list(at.doc);
    return Promise.all(
      previews.map(async (p) => {
        const start = (await this.linesOf(at.doc, p.thread)).find((l) => l.kind === "thread");
        return {
          thread: p.thread,
          lands: p.thread !== UNSAVED_EDIT && this.editsLand(p.thread),
          at: p.at,
          title:
            p.thread === UNSAVED_EDIT
              ? "Your unsaved edit"
              : p.thread === TERMINAL_EDIT
                ? "From your terminal"
                : start?.kind === "thread"
                  ? start.title
                  : "A thread",
          parts: partsOnDoc(at, p.parts),
        };
      }),
    ).then((list) => list.filter((p) => p.parts.length > 0));
  }

  /**
   * The person's unsaved typing clashed with an outside change: their
   * version of the clashing lines becomes a preview on its section, beside
   * any earlier unsaved edit on other sections (3.10).
   */
  async keepUnsaved(rel: string, text: string, proposed: string): Promise<boolean> {
    const at = await this.d.locate(rel, text);
    if (!at) return false;
    const fresh = previewParts(text, proposed, Threads.spans(at));
    if (fresh.length === 0) return false;
    const touched = new Set(fresh.map((p) => p.section));
    const earlier = (await this.previews.read(at.doc, UNSAVED_EDIT))?.parts ?? [];
    await this.previews.write(at.doc, UNSAVED_EDIT, [
      ...earlier.filter((p) => !touched.has(p.section)),
      ...fresh,
    ]);
    this.d.previewsChanged(rel);
    return true;
  }

  async updatePreview(rel: string, text: string, thread: string, parts: PreviewPart[]) {
    const at = await this.d.locate(rel, text);
    if (!at) return;
    const now = await this.previews.read(at.doc, thread);
    await this.previews.write(at.doc, thread, parts, now?.summary ?? null);
    // Think's cards and the map's boxes follow what's left of the preview.
    this.d.previewsChanged(rel);
  }

  /**
   * The person's own deny rules for Read and Edit, from their Claude Code
   * settings and the folder's, read fresh each turn (3.3).
   */
  private ownDenyRules(): Promise<DenyRule[]> {
    return ownDenyRules(this.d.folder);
  }

  /**
   * The inputs a thread on `section` receives (4.4): those that threads on
   * that section or any section above it picked up, never a sibling's, less
   * any a person removed. The latest of each source stays.
   */
  /**
   * Committed decisions and kept findings on this section or above it, as
   * the opened folder collects them (18.14): a teammate's arrive with a
   * pull. Ones already here from this folder's own threads aren't repeated.
   */
  private async committedFor(
    at: Located,
    index: number,
    rel: string,
    local: readonly KeptFinding[],
  ): Promise<KeptFinding[]> {
    const collected = this.d.committed?.collected;
    if (!collected) return [];
    const here = at.tree.sections[index]?.path ?? [];
    const seen = new Set(local.map((f) => f.id));
    const me = (await this.d.people?.().catch(() => null))?.me ?? null;
    const out: KeptFinding[] = [];
    const parts = this.d.liveParts?.() ?? null;
    // A box on the system map (29.8): its decisions, its parts', its lines' from both sides, its repo's.
    const shape = rel === SYSTEM_DOC ? (this.d.systemShape?.() ?? null) : null;
    const box = rel === SYSTEM_DOC ? (at.ids[index] ?? null) : null;
    for (const e of await collected().catch(() => [])) {
      if (e.ref && seen.has(e.ref)) continue;
      if (rel === SYSTEM_DOC) {
        const r = shape && box ? systemReach(e, box, shape) : null;
        if (!r) continue;
        const decision = e.kind === "decision";
        out.push({
          id: e.id,
          thread: "",
          claim: decision ? e.decision : e.claim,
          source: decision ? null : e.source,
          section: r.label,
          at: e.at,
          by: decision ? "person" : "source",
          quote: decision ? e.quote : null,
          who: decision ? e.who : null,
          // A work rule here is one's own: the store reads no one else's.
          mine: decision && (isWorkRule(e) || (!!me && e.who === me)),
          instead: decision ? e.instead : null,
          until: decision ? e.until : null,
          ...(decision && e.concerns ? { concerns: e.concerns } : {}),
          // Read from the person's own `.anur/personal/` file: never anyone else's.
          ...(e.local === true ? { private: true } : {}),
          reach: r.reach,
          lapsed: decision && untilPassed(e.until, e.at) ? "until" : null,
          home: e.home,
          against: e.against ?? null,
          ref: e.ref,
        });
        continue;
      }
      // On a section of this doc, or a part, that is gone (18.2): shown, never silently lost.
      const gone = goneFrom(e, rel, at, parts);
      const label = gone ?? appliesTo(e.scope, e.home, rel, here, e);
      if (label === null) continue;
      const decision = e.kind === "decision";
      out.push({
        id: e.id,
        thread: "",
        claim: decision ? e.decision : e.claim,
        source: decision ? null : e.source,
        section: label,
        at: e.at,
        by: decision ? "person" : "source",
        quote: decision ? e.quote : null,
        who: decision ? e.who : null,
        mine: decision && (isWorkRule(e) || (!!me && e.who === me)),
        instead: decision ? e.instead : null,
        until: decision ? e.until : null,
        ...(decision && e.concerns ? { concerns: e.concerns } : {}),
        // Read from the person's own `.anur/personal/` file: never anyone else's.
        ...(e.local === true ? { private: true } : {}),
        reach: reachOf(e.scope, here),
        lapsed: gone !== null ? "gone" : decision && untilPassed(e.until, e.at) ? "until" : null,
        home: e.home,
        against: e.against ?? null,
        ref: e.ref,
      });
    }
    return out;
  }

  /**
   * Findings kept on a section or the sections above it (16.1), oldest
   * first: each claim as the person kept it, with its source. Dropped ones,
   * and ones never decided, don't carry.
   */
  async findingsFor(at: Located, section: SectionId, rel?: string): Promise<KeptFinding[]> {
    const index = indexIn(at, section);
    if (index < 0) return [];
    const above = new Set<string>();
    for (let i: number | null = index; i !== null; i = at.tree.sections[i]?.parent ?? null) {
      const id = at.ids[i];
      if (id) above.add(id);
    }
    // A doc with no threads yet still gets the committed ones, a teammate's too.
    const names = await this.threadNames(at.doc);
    const out: KeptFinding[] = [];
    for (const t of names) {
      const lines = await this.linesOf(at.doc, t);
      const start = lines.find((l) => l.kind === "thread");
      if (start?.kind !== "thread") continue;
      // A thread on this section or above carries all it kept; one elsewhere, only what reaches the whole doc.
      const onPath = above.has(canonIn(at, start.section));
      const sectionName =
        at.tree.sections[indexIn(at, start.section)]?.path.at(-1) ?? "an earlier section";
      for (const l of lines) {
        if (l.kind !== "finding") continue;
        const last = lines.findLast((d) => d.kind === "finding-decided" && d.finding === l.id);
        if (last?.kind !== "finding-decided" || last.status !== "kept") continue;
        // The reach the person kept it with, else the agent's; a section's own when neither says.
        const scope = last.scope ?? l.scope ?? "section";
        if (!onPath && scope === "section") continue;
        const from = l.from ? lines.find((m) => m.id === l.from) : undefined;
        const mine = l.by === "person" && (await this.whoIs())(from?.dev ?? l.dev) === null;
        // A rule for how the agent works is its person's own (2026-12-11): a teammate's never reaches here.
        if (l.by === "person" && l.concerns === "work" && !mine) continue;
        // Kept again with a new "until" (18.2), counted from then.
        const renewed = lines.findLast(
          (d) => d.kind === "finding-decided" && d.finding === l.id && d.until !== undefined,
        );
        const until =
          renewed?.kind === "finding-decided" && renewed.until !== undefined
            ? renewed.until
            : (l.until ?? null);
        out.push({
          id: l.id,
          thread: t,
          claim: last.claim ?? l.claim,
          source: l.source,
          section: sectionName,
          at: l.at,
          by: l.by ?? "source",
          quote: l.quote ?? null,
          who: l.by === "person" ? await this.nameOf(from?.dev ?? l.dev) : null,
          mine,
          instead: l.instead ?? null,
          until,
          ...(l.by === "person" && l.concerns ? { concerns: l.concerns } : {}),
          ...(this.isPrivate(at.doc, t) ? { private: true } : {}),
          reach: !onPath ? 2 : canonIn(at, start.section) === canonIn(at, section) ? 0 : 1,
          lapsed: untilPassed(until, renewed?.at ?? l.at) ? "until" : null,
          against: l.against ?? null,
        });
      }
    }
    if (rel) out.push(...(await this.committedFor(at, index, rel, out)));
    // Nearest first, then oldest first (18.3); disagreeing pairs marked (18.4).
    return markDisputes(out).sort((a, b) => a.reach - b.reach || a.at.localeCompare(b.at));
  }

  /** The kept findings on a section, for Think's list (16.1). */
  async listFindings(rel: string, text: string, sectionIndex: number, sectionPath: string[]) {
    const at = await this.d.locate(rel, text);
    if (!at) return [];
    const node = at.tree.sections[sectionIndex];
    const index =
      node && node.path.join("\u0000") === sectionPath.join("\u0000")
        ? sectionIndex
        : at.tree.sections.findIndex((s) => s.path.join("\u0000") === sectionPath.join("\u0000"));
    const section = at.ids[index];
    return section ? this.findingsFor(at, section, rel) : [];
  }

  /**
   * A decision that needs a look (18.2): kept again with no "until", kept
   * for the whole doc when its section is gone, or dropped. One kept in a
   * thread here changes there and in the committed copy; one only committed,
   * as a teammate's, changes in the committed files.
   */
  async reviseFinding(
    where: { thread: string } | { home: string },
    id: string,
    action: "keep" | "doc" | "drop",
  ): Promise<{ kind: "ok" } | { kind: "refused"; reason: string }> {
    if ("home" in where) {
      const revise = this.d.committed?.revise;
      if (!revise) return { kind: "refused", reason: "Decisions aren't committed in this folder." };
      if (action === "drop") await revise(where.home, id, "drop");
      else if (action === "keep") await revise(where.home, id, { until: null });
      else {
        const e = (await this.d.committed?.collected?.().catch(() => []))?.find(
          (x) => x.id === id && x.home === where.home,
        );
        const doc = e ? /^section:([^#]+)#/.exec(e.scope)?.[1] : undefined;
        if (!doc) return { kind: "refused", reason: "It isn't on a doc's section." };
        await revise(where.home, id, { scope: `section:${doc}#` });
      }
      return { kind: "ok" };
    }
    if (action === "drop")
      return this.decideFinding(where.thread, { id, status: "dropped", claim: null });
    if (action === "doc")
      return this.decideFinding(where.thread, { id, status: "kept", claim: null, scope: "doc" });
    const own = await this.docOfThread(where.thread);
    if (!own) return { kind: "refused", reason: "That chat isn't in this folder." };
    await this.append(own, where.thread, {
      kind: "finding-decided",
      finding: id,
      status: "kept",
      claim: null,
      how: "person",
      until: null,
    });
    await this.commitDecided(where.thread, id, "kept");
    return { kind: "ok" };
  }

  /**
   * A person decides on a finding (16.1): keep it, perhaps reworded, or drop
   * it. `add` is a finding the person makes themselves, such as from a
   * Check's verdict (16.2): it is recorded and kept at once.
   */
  async decideFinding(
    thread: string,
    decision:
      | { id: string; status: "kept" | "dropped"; claim: string | null; scope?: DecisionScope }
      | { add: { claim: string; source: string | null } },
  ): Promise<{ kind: "ok" } | { kind: "refused"; reason: string }> {
    const own = await this.docOfThread(thread);
    if (!own) return { kind: "refused", reason: "That chat isn't in this folder." };
    let id: string;
    let status: "kept" | "dropped";
    let claim: string | null;
    let scope: DecisionScope | undefined;
    if ("add" in decision) {
      const line = await this.append(own, thread, {
        kind: "finding",
        turn: "person",
        claim: decision.add.claim.trim().slice(0, 600),
        source: decision.add.source,
      });
      id = line.id;
      status = "kept";
      claim = null;
    } else {
      ({ id, status, claim, scope } = decision);
    }
    await this.append(own, thread, {
      kind: "finding-decided",
      finding: id,
      status,
      claim: claim?.trim() ? claim.trim().slice(0, 600) : null,
      ...(scope ? { scope } : {}),
    });
    await this.commitDecided(thread, id, status);
    // Every window showing the thread hears it, running or not: else one
    // opened again still asks to keep what was kept.
    const live = this.live.get(thread);
    if (live) await this.refresh(live.rel, live.docText, thread);
    else {
      const rel = (await this.d.relOf?.(own).catch(() => null)) ?? null;
      if (rel && rel !== SYSTEM_DOC) {
        const text =
          rel === FOLDER_DOC
            ? ""
            : await readFile(path.join(this.d.folder, rel), "utf8").catch(() => null);
        if (text !== null) await this.refresh(rel, text, thread);
      }
    }
    return { kind: "ok" };
  }

  /**
   * A finding kept or dropped reaches the committed file (18.9): a kept
   * decision or finding is added; a drop or Undo takes it back. Never
   * fails the decision itself: the thread line is the record.
   */
  private async commitDecided(thread: string, finding: string, status: "kept" | "dropped") {
    const c = this.d.committed;
    if (!c) return;
    // A thread that isn't open, as after a restart, still reaches the
    // committed copy: its doc found from its ID, its text from disk.
    const live = this.live.get(thread);
    const doc = live?.doc ?? (await this.docOfThread(thread));
    if (!doc) return;
    const rel = live?.rel ?? (await this.d.relOf?.(doc)) ?? null;
    if (!rel) return;
    try {
      // A thread on a box of the system map (29.1): kept on the box, in its repo.
      if (rel === SYSTEM_DOC) {
        await this.commitOnBox(c, doc, thread, finding, status);
        return;
      }
      if (status === "dropped") {
        await c.drop(rel, finding);
        return;
      }
      const docText =
        live?.docText ??
        (rel === FOLDER_DOC ? "" : await readFile(path.join(this.d.folder, rel), "utf8"));
      const lines = await this.linesOf(doc, thread);
      const f = lines.find((l) => l.kind === "finding" && l.id === finding);
      if (f?.kind !== "finding") return;
      const decided = lines.findLast((d) => d.kind === "finding-decided" && d.finding === finding);
      const claim = (decided?.kind === "finding-decided" && decided.claim) || f.claim;
      // As the person last set it, else as the agent judged it, else the section (18.3).
      const scoped = lines.findLast(
        (d) => d.kind === "finding-decided" && d.finding === finding && d.scope !== undefined,
      );
      const scope =
        (scoped?.kind === "finding-decided" ? scoped.scope : undefined) ?? f.scope ?? "section";
      const start = lines.find((l) => l.kind === "thread");
      const at = await this.d.locate(rel, docText);
      const section =
        at && start?.kind === "thread"
          ? (at.tree.sections[indexIn(at, start.section)]?.path ?? []).join(" › ")
          : "";
      const from = f.from ? lines.find((m) => m.id === f.from) : undefined;
      const renewed = lines.findLast(
        (d) => d.kind === "finding-decided" && d.finding === finding && d.until !== undefined,
      );
      const until =
        renewed?.kind === "finding-decided" && renewed.until !== undefined
          ? renewed.until
          : (f.until ?? null);
      const entry =
        f.by === "person"
          ? {
              kind: "decision" as const,
              decision: claim,
              quote: f.quote ?? null,
              instead: f.instead ?? null,
              until,
              who: await this.nameOf(from?.dev ?? f.dev),
              ...(f.concerns ? { concerns: f.concerns } : {}),
              ...(f.against ? { against: f.against } : {}),
              ...(this.isPrivate(doc, thread) ? { private: true } : {}),
            }
          : ({
              kind: "finding",
              claim,
              source: f.source,
              ...(this.isPrivate(doc, thread) ? { private: true } : {}),
            } as const);
      // A thread on the whole folder keeps it for the whole folder.
      if (rel === FOLDER_DOC && scope !== "everywhere" && c.keepFor)
        await c.keepFor("", finding, entry);
      else await c.keep(rel, section, finding, entry, scope);
    } catch {
      // The committed copy is best effort; the thread keeps the decision.
    }
  }

  /**
   * A decision or finding kept in a thread on a box (29.1): on that part, as
   * `part:<id>`, or for that repo, in the repo's own committed file, so it
   * reaches every agent working there, with or without Anur. Kept for
   * everywhere, it's the person's own, as any decision is.
   */
  private async commitOnBox(
    c: NonNullable<ThreadDeps["committed"]>,
    doc: DocId,
    thread: string,
    finding: string,
    status: "kept" | "dropped",
  ): Promise<void> {
    const shape = this.d.systemShape?.();
    const lines = await this.linesOf(doc, thread);
    const start = lines.find((l) => l.kind === "thread");
    if (!shape || start?.kind !== "thread" || !c.keepFor) return;
    const box: string = start.section;
    const dir = shape.repoDir.get(box);
    if (dir === undefined) return;
    const here = path.join(dir, ".anur-here");
    if (status === "dropped") {
      await c.drop(here, finding);
      return;
    }
    const f = lines.find((l) => l.kind === "finding" && l.id === finding);
    if (f?.kind !== "finding") return;
    const decided = lines.findLast((d) => d.kind === "finding-decided" && d.finding === finding);
    const claim = (decided?.kind === "finding-decided" && decided.claim) || f.claim;
    const scoped = lines.findLast(
      (d) => d.kind === "finding-decided" && d.finding === finding && d.scope !== undefined,
    );
    const scope = (scoped?.kind === "finding-decided" ? scoped.scope : undefined) ?? f.scope;
    const renewed = lines.findLast(
      (d) => d.kind === "finding-decided" && d.finding === finding && d.until !== undefined,
    );
    const until =
      renewed?.kind === "finding-decided" && renewed.until !== undefined
        ? renewed.until
        : (f.until ?? null);
    const from = f.from ? lines.find((m) => m.id === f.from) : undefined;
    const entry: KeptEntry =
      f.by === "person"
        ? {
            kind: "decision",
            decision: claim,
            quote: f.quote ?? null,
            instead: f.instead ?? null,
            until,
            who: await this.nameOf(from?.dev ?? f.dev),
            ...(f.concerns ? { concerns: f.concerns } : {}),
            ...(f.against ? { against: f.against } : {}),
            ...(this.isPrivate(doc, thread) ? { private: true } : {}),
          }
        : {
            kind: "finding",
            claim,
            source: f.source,
            ...(this.isPrivate(doc, thread) ? { private: true } : {}),
          };
    if (scope === "everywhere") {
      await c.keep(here, "", finding, entry, "everywhere");
      return;
    }
    await c.keepFor(
      dir,
      finding,
      entry,
      box.startsWith("part:")
        ? {
            kind: "part",
            scope: box as `part:${string}`,
            on: shape.names.get(box) ?? box,
            repo: dir,
            dir: shape.dirs.get(box) ?? dir,
          }
        : null,
    );
  }

  /**
   * anur_note_decision: the agent records a decision the person made, in
   * their exact words. It settles by itself, with Undo, when the words are
   * theirs, not a question, and the agent is sure (core settleRule);
   * otherwise it waits for their Keep. Words they never typed are refused.
   */
  private async noteDecisionTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live?.turn) return { error: "Decisions can only be recorded during a turn." };
    const a = (args ?? {}) as Record<string, unknown>;
    const str = (v: unknown, n: number) =>
      typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null;
    const quote = str(a.quote, 600);
    const decision = str(a.decision, 400);
    if (!quote || !decision) return { error: "Give the person's exact words and the decision." };
    const confidence = typeof a.confidence === "number" ? a.confidence : 0;
    const lines = await this.linesOf(live.doc, thread);
    const said = lines.flatMap((l) =>
      l.kind === "message" && l.role === "person" ? [{ id: l.id, text: l.text }] : [],
    );
    const rule = settleRule(quote, confidence, said);
    if (rule.kind === "refuse") return { error: rule.reason };
    const wording = decisionWordingProblem(decision);
    if (wording) return { error: wording };
    // Never wider than the person's words: a folder they didn't name is the doc.
    const scope = scopeFromWords(
      quote,
      DecisionScope.safeParse(a.scope).data,
      a.concerns === "work" ? "work" : undefined,
    );
    // Going against one already kept (18.4): named by its words as listed.
    const againstWords = str(a.against, 600);
    const decidedHere = (live.findings ?? []).filter((f) => f.by === "person");
    const against = againstWords
      ? decisionNamed(
          againstWords,
          decidedHere.map((f) => ({ id: f.id, claim: f.claim })),
        )
      : null;
    if (againstWords && !against)
      return {
        error: `No decision listed under "Decided on this section" reads "${againstWords}" alone. Give its words as listed there.`,
      };
    // The person changing their own decision replaces it; only someone else's makes a dispute.
    const own = against ? decidedHere.find((f) => f.id === against && f.mine) : undefined;
    const replaces = own && rule.kind === "settle" ? own : undefined;
    const line = await this.append(live.doc, thread, {
      kind: "finding",
      turn: live.turn,
      claim: decision,
      source: null,
      by: "person",
      quote,
      from: rule.from,
      instead: str(a.instead, 300),
      until: str(a.until, 200),
      ...(a.concerns === "work" ? { concerns: "work" as const } : {}),
      scope,
      ...(against && !replaces ? { against } : {}),
    });
    if (replaces)
      await this.reviseFinding(
        replaces.home !== undefined ? { home: replaces.home } : { thread: replaces.thread },
        replaces.id,
        "drop",
      );
    if (rule.kind === "settle")
      await this.append(live.doc, thread, {
        kind: "finding-decided",
        finding: line.id,
        status: "kept",
        claim: null,
        how: "auto",
      });
    if (rule.kind === "settle") await this.commitDecided(thread, line.id, "kept");
    await this.refresh(live.rel, live.docText, thread);
    return {
      text: replaces
        ? "Recorded as decided, in place of the decision you named: it was the person's own, and they changed it. It reaches every new thread on this section."
        : against
          ? "Recorded. It disagrees with the decision you named, so neither holds: both show to the person, who picks one. Until then, tell them both stand and don't rely on either."
          : rule.kind === "settle"
            ? "Recorded as decided, shown to the person with Undo. It reaches every new thread on this section."
            : rule.why === "question"
              ? "Their words read as a question, so it's shown to them to keep; nothing settles until they do."
              : "Shown to the person to keep; nothing settles until they do.",
    };
  }

  /** anur_propose_finding (16.1): the agent proposes a claim it established, with its source. */
  private async proposeFindingTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live?.turn) return { error: "Findings can only be proposed during a turn." };
    const a = (args ?? {}) as { claim?: unknown; source?: unknown };
    if (typeof a.claim !== "string" || !a.claim.trim())
      return { error: "Give the claim, one or two sentences." };
    // Not one the chat already holds: its decisions and findings not dropped, and those carried in.
    const lines = await this.linesOf(live.doc, thread);
    const dropped = new Set(
      lines.flatMap((l) =>
        l.kind === "finding-decided" && l.status === "dropped" ? [l.finding] : [],
      ),
    );
    const held = [
      ...lines.flatMap((l) => (l.kind === "finding" && !dropped.has(l.id) ? [l.claim] : [])),
      ...(live.findings ?? []).map((f) => f.claim),
    ];
    const repeats = findingRepeats(a.claim, held);
    if (repeats)
      return {
        error: `That says again what this chat already holds: "${repeats}". Leave it out; propose a finding only for what it adds that a later chat would need.`,
      };
    await this.append(live.doc, thread, {
      kind: "finding",
      turn: live.turn,
      claim: a.claim.trim().slice(0, 600),
      source:
        typeof a.source === "string" && a.source.trim() ? a.source.trim().slice(0, 300) : null,
    });
    await this.refresh(live.rel, live.docText, thread);
    return {
      text: "Shown to the person as a finding to keep or drop. Kept, it reaches every new thread on this section.",
    };
  }

  async carriedFor(at: Located, section: SectionId, except: string | null): Promise<Carried[]> {
    const index = indexIn(at, section);
    if (index < 0) return [];
    const above = new Set<string>();
    for (let i: number | null = index; i !== null; i = at.tree.sections[i]?.parent ?? null) {
      const id = at.ids[i];
      if (id) above.add(id);
    }
    // No threads yet still leaves what people added to the section.
    const names = await this.threadNames(at.doc);
    const found: Carried[] = [];
    const removed = new Set<string>();
    // What people added to this section or one above it (10.1).
    for (const l of await this.sectionInputLines(at.doc)) {
      if (l.kind === "input-removed") removed.add(l.input);
      else if (l.kind === "added-input" && above.has(l.section)) found.push(addedCarried(l));
    }
    for (const t of names) {
      const lines = await this.linesOf(at.doc, t);
      for (const l of lines) if (l.kind === "input-removed") removed.add(l.input);
      const start = lines.find((l) => l.kind === "thread");
      if (start?.kind !== "thread" || !above.has(canonIn(at, start.section))) continue;
      // What a person added to a thread reaches it, and new threads; its agent's own reads don't come back to it.
      for (const l of lines) if (l.kind === "added-input") found.push(addedCarried(l));
      if (t === except) continue;
      for (const l of lines)
        if (l.kind === "input")
          found.push({
            id: l.id,
            thread: t,
            source: l.source,
            label: l.label,
            ref: l.ref,
            hash: l.hash,
            trust: l.trust,
            local: l.local ?? false,
            at: l.at,
          });
    }
    const latest = new Map<string, Carried>();
    for (const c of found
      .filter((c) => !removed.has(c.id))
      .sort((a, b) => a.at.localeCompare(b.at)))
      latest.set(`${c.source}\u0000${c.ref}`, c);
    return [...latest.values()];
  }

  /** The folder's links, parsed once per file change (group 8). */
  private get links(): LinkIndex {
    this.linkIndex ??= new LinkIndex(this.d.folder);
    return this.linkIndex;
  }
  private linkIndex: LinkIndex | null = null;

  /**
   * What a thread's section links to in other docs, one link deep (8.2):
   * each linked section's text, or a whole doc's, labelled with its file;
   * and the links that go nowhere. Links within the doc aren't here: the
   * bundle carries the doc itself.
   */
  async linkedFor(
    at: Located,
    section: SectionId,
    rel: string,
    text: string,
  ): Promise<{
    linked: { label: string; path: string; text: string; nameOnly?: boolean }[];
    broken: string[];
  }> {
    // Links as context off: a thread reads its own doc only.
    if (this.d.features?.().links === false) return { linked: [], broken: [] };
    const index = indexIn(at, section);
    const node = at.tree.sections[index];
    if (!node) return { linked: [], broken: [] };
    const out = await this.links.linksOut(rel, node.path, text);
    // Read at once: an offloaded iCloud file waits on its download, and one by one those add up.
    const bodies = new Map(
      [...new Set(out.flatMap((l) => (l.doc && l.doc !== rel ? [l.doc] : [])))].map((d) => [
        d,
        readFile(path.join(this.d.folder, d), "utf8").catch(() => null),
      ]),
    );
    const linked: { label: string; path: string; text: string; nameOnly?: boolean }[] = [];
    const broken: string[] = [];
    const seen = new Set<string>();
    for (const l of out) {
      if (l.doc === rel) continue;
      const key = `${l.doc ?? ""}#${l.heading ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (l.doc === null) {
        broken.push(l.written);
        continue;
      }
      const body = (await bodies.get(l.doc)) ?? null;
      if (body === null) continue;
      const tree = buildSectionTree(body, { fileName: path.basename(l.doc) });
      if (l.heading === null) {
        const from = tree.frontmatter ? tree.frontmatter.to : 0;
        linked.push({ label: l.doc, path: l.doc, text: body.slice(from).trim() });
        continue;
      }
      const hit = resolveHeading(tree.sections, l.heading);
      const target = hit === null ? undefined : tree.sections[hit];
      if (!target) {
        broken.push(l.written);
        continue;
      }
      linked.push({
        label: `${l.doc} › ${target.path.slice(1).join(" › ") || target.path.join(" › ")}`,
        path: l.doc,
        text: body.slice(target.subtreeRange.from, target.subtreeRange.to).trim(),
      });
    }
    return { linked, broken };
  }

  /** A section's links out and in, for Think and `anur_links` (8.3, 8.4). */
  async linksAround(rel: string, text: string, sectionPath: string[]) {
    const out = await this.links.linksOut(rel, sectionPath, text);
    const into = await this.links.linksIn(rel, sectionPath);
    return { out, into };
  }

  /** The inputs new threads on a section receive, for Think's list (4.4). */
  async listInputs(rel: string, text: string, sectionIndex: number, sectionPath: string[]) {
    const at = await this.d.locate(rel, text);
    if (!at) return [];
    const node = at.tree.sections[sectionIndex];
    const index =
      node && node.path.join("\u0000") === sectionPath.join("\u0000")
        ? sectionIndex
        : at.tree.sections.findIndex((s) => s.path.join("\u0000") === sectionPath.join("\u0000"));
    const section = at.ids[index];
    return section ? this.carriedFor(at, section, null) : [];
  }

  /** A person removed an input: recorded on its thread, or the doc's inputs file, so it doesn't come back (4.4). */
  async removeInput(rel: string, text: string, thread: string, input: string): Promise<boolean> {
    const at = await this.d.locate(rel, text);
    if (!at) return false;
    if (thread === "")
      await this.appendTo(path.join(this.sectionInputsDir(at.doc), `${this.d.device}.jsonl`), {
        kind: "input-removed",
        input,
      });
    else await this.append(at.doc, thread, { kind: "input-removed", input });
    return true;
  }

  /**
   * A person adds inputs (10.1, 10.2): files and links, to a section or to
   * one of its threads. A file inside the folder is kept as a pointer; one
   * from outside is copied into the folder's attachments folder first, so it
   * stays a plain file the person owns.
   */
  async addInputs(
    rel: string,
    text: string,
    sectionIndex: number,
    sectionPath: string[],
    thread: string | null,
    files: readonly string[],
    links: readonly string[],
  ): Promise<{ added: number } | { error: string }> {
    const at = await this.d.locate(rel, text);
    if (!at) return { error: "Resolve the doc's merge conflict first." };
    const node = at.tree.sections[sectionIndex];
    const index =
      node && node.path.join("\u0000") === sectionPath.join("\u0000")
        ? sectionIndex
        : at.tree.sections.findIndex((s) => s.path.join("\u0000") === sectionPath.join("\u0000"));
    const section = at.ids[index];
    if (!section) return { error: "That section changed; try again." };
    return { added: await this.addTo(at, rel, section, thread, files, links) };
  }

  /**
   * What the person attached to this message, as the agent reads it: a text
   * file's content in full (up to a limit), and for an image or a folder its
   * name and the input ID to open it with, so "What's this?" is about them.
   */
  private async attachedBlock(
    lines: KnownThreadLine[],
    carried: readonly Carried[] | undefined,
  ): Promise<string> {
    const parts = ["The person attached these to this message; their question is about them."];
    for (const l of lines) {
      if (l.kind !== "added-input") continue;
      const id = carried?.find((c) => c.id === l.id)?.id ?? l.id;
      if (l.local) {
        const bytes = l.hash ? await this.localSnapshots.get(l.hash) : null;
        parts.push(
          bytes && bytes.length <= ATTACH_INLINE
            ? `### Chat: ${l.label}\n\`\`\`\n${new TextDecoder().decode(bytes)}\n\`\`\``
            : `### Chat: ${l.label}\nRead it with Anur's anur_read_input tool, ID ${id}.`,
        );
        continue;
      }
      const full = path.join(this.d.folder, l.ref);
      const kind = await lstat(full).catch(() => null);
      const ext = path.extname(l.ref).toLowerCase();
      if (kind?.isDirectory()) {
        const files = (await listFolder(full)) ?? [];
        parts.push(
          `### Folder ${l.ref}\nIn the opened folder; read its files with your own tools.\n${files.join("\n")}`,
        );
      } else if (IMAGE_TYPES[ext]) {
        parts.push(`### Image ${l.ref}\nLook at it with Anur's anur_read_input tool, ID ${id}.`);
      } else if (kind?.isFile() && kind.size <= ATTACH_INLINE && TEXT_EXT.test(ext)) {
        const raw = await readFile(full, "utf8");
        const body = /^\.html?$/.test(ext) ? pageText(raw) : raw;
        parts.push(`### ${l.ref}\n\`\`\`\n${body}\n\`\`\``);
      } else {
        parts.push(
          `### ${l.ref}\nOpen it with Anur's anur_read_input tool, ID ${id}, or your own tools.`,
        );
      }
    }
    return parts.join("\n\n");
  }

  /** Attach files or folders to a thread before its next message (10.4). */
  async attach(
    rel: string,
    text: string,
    thread: string,
    files: readonly string[],
  ): Promise<number> {
    if (files.length === 0) return 0;
    const at = await this.d.locate(rel, text);
    if (!at) return 0;
    const start = (await this.linesOf(at.doc, thread)).find((l) => l.kind === "thread");
    return start?.kind === "thread" ? this.addTo(at, rel, start.section, thread, files, []) : 0;
  }

  /** Write added-input lines; returns how many were added. */
  private async addTo(
    at: Located,
    rel: string,
    section: SectionId,
    thread: string | null,
    files: readonly string[],
    links: readonly string[],
  ): Promise<number> {
    const root = await realpath(this.d.folder);
    const lines: Record<string, unknown>[] = [];
    for (const file of files) {
      const real = await realpath(file).catch(() => null);
      const kind = real ? await lstat(real) : null;
      if (!real || !kind || (!kind.isFile() && !kind.isDirectory())) continue;
      // A folder from outside is copied in whole, up to a limit; it's a pointer once inside.
      if (
        kind.isDirectory() &&
        !real.startsWith(root + path.sep) &&
        (await sizeOf(real)) > FOLDER_LIMIT
      )
        continue;
      // A past chat stays on this device: its text in the local store, a pointer in the line.
      const chats = this.d.localChats ? await realpath(this.d.localChats).catch(() => null) : null;
      if (chats && kind.isFile() && real.startsWith(chats + path.sep)) {
        const text = await readFile(real);
        const hash = await this.localSnapshots.put(new Uint8Array(text));
        const name = path.basename(real);
        lines.push({
          ...addedLine(section, thread, "attachment", name),
          label: name.replace(/\.md$/i, ""),
          hash,
          local: true,
        });
        continue;
      }
      if (real.startsWith(root + path.sep)) {
        const inFolder = path.relative(root, real).split(path.sep).join("/");
        if (inFolder.split("/").some((p) => p.startsWith("."))) continue;
        lines.push(addedLine(section, thread, "file", inFolder));
        continue;
      }
      // Obsidian's attachments folder when the folder has one set; else attachments/ (10.2).
      const dir =
        (await attachmentFolder(this.d.folder)) === null
          ? "attachments"
          : await attachmentDir(this.d.folder, rel);
      const into = path.join(this.d.folder, dir);
      await mkdir(into, { recursive: true });
      const ext = path.extname(real);
      const stem = path.basename(real, ext);
      let made: string | null = null;
      for (let n = 0; n < 1000 && !made; n++) {
        const name = n === 0 ? `${stem}${ext}` : `${stem} ${String(n)}${ext}`;
        try {
          await cp(real, path.join(into, name), {
            errorOnExist: true,
            force: false,
            recursive: true,
          });
          made = path.posix.join(dir, name);
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ERR_FS_CP_EEXIST") throw e;
        }
      }
      if (made) lines.push(addedLine(section, thread, "attachment", made));
    }
    for (const link of links) {
      try {
        const url = new URL(link.trim());
        if (url.protocol === "http:" || url.protocol === "https:")
          lines.push(addedLine(section, thread, "link", url.href));
      } catch {
        // Not an address: left out.
      }
    }
    for (const line of lines) {
      if (thread) await this.append(at.doc, thread, line);
      else
        await this.appendTo(
          path.join(this.sectionInputsDir(at.doc), `${this.d.device}.jsonl`),
          line,
        );
    }
    return lines.length;
  }

  /** anur_list_inputs: the inputs this thread received, with their IDs. */
  private listInputsTool(thread: string): ToolAnswer {
    const carried = this.live.get(thread)?.carried ?? [];
    if (carried.length === 0) return { text: NO_INPUTS };
    return { text: carried.map(inputListLine).join("\n") };
  }

  /**
   * anur_read_input: a carried input's content. A file or doc is read as it
   * is now, with a note when it changed since it was picked up; anything
   * else is its snapshot.
   */
  private async readInputTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const id = (args as { id?: unknown } | null)?.id;
    const c = (this.live.get(thread)?.carried ?? []).find((x) => x.id === id);
    if (!c) return { error: NO_SUCH_INPUT };
    const head = inputHead(c);
    const store = this.storeFor(c.local);
    // An image a person added reaches the agent as an image (10.3).
    const imageType = IMAGE_TYPES[path.extname(c.ref).toLowerCase()];
    if (!c.local && (c.source === "attachment" || c.source === "file") && imageType) {
      const bytes = await readFile(path.join(this.d.folder, c.ref)).catch(() => null);
      if (!bytes) return { error: `${c.label} is gone from the folder.` };
      if (bytes.length > 5 * 1024 * 1024)
        return {
          text: `${head}\nAn image over 5 MB, too big to send; it's at ${c.ref} in the folder.`,
        };
      await store.put(new Uint8Array(bytes));
      return {
        text: `${head}\nThe image is attached.`,
        image: { data: bytes.toString("base64"), mimeType: imageType },
      };
    }
    if (c.source === "link") {
      const page = await readLink(c.ref);
      if ("error" in page) return { error: page.error };
      await store.put(new TextEncoder().encode(page.text));
      return { text: `${head}\nFetched now.\n\n${page.text}` };
    }
    if (!c.local && (c.source === "file" || c.source === "doc" || c.source === "attachment")) {
      const file = path.isAbsolute(c.ref) ? c.ref : path.join(this.d.folder, c.ref);
      // A folder: what's in it, to read with your own tools or anur_read_input.
      const entries = await listFolder(file);
      if (entries)
        return {
          text: `${head}\nA folder in the opened folder, at ${c.ref}. Its files (read any you need with your own read tool):\n${entries.join("\n")}`,
        };
      const now = await readFile(file, "utf8").catch(() => null);
      if (now === null) {
        const old = c.hash ? await store.get(c.hash) : null;
        return old
          ? {
              text: `${head}\nThe file is gone; this is the snapshot from when it was read.\n\n${new TextDecoder().decode(old)}`,
            }
          : { error: `${c.label} is gone, and no snapshot of it was kept.` };
      }
      const hash = await store.put(new TextEncoder().encode(now));
      const changed =
        c.hash !== null && c.hash !== hash ? "\nIt changed since an earlier thread read it." : "";
      return { text: `${head}${changed}\n\n${now}` };
    }
    const bytes = c.hash ? await store.get(c.hash) : null;
    if (bytes) return { text: `${head}\n\n${new TextDecoder().decode(bytes)}` };
    return c.local
      ? {
          error: `${c.label} was read on another person's machine, and its content stays there. Run or read it again yourself if you need it.`,
        }
      : { error: `The snapshot of ${c.label} was deleted.` };
  }

  /** The agent offers options for its section: they show as cards in the thread and on the map. */
  private async offerOptions(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live?.turn) return { error: "Options can only be offered during a turn." };
    const raw = (args ?? {}) as { options?: unknown; heading?: unknown };
    const heading = headingOf(raw.heading);
    const read = readOptions(raw.options);
    if ("error" in read) return read;
    // The cards shown while it was written keep their ids, so one kept early stays kept.
    const drafted = [...(live.offering ?? [])].find(
      ([, d]) => d.options[0]?.title === read[0]?.title,
    );
    if (drafted) live.offering?.delete(drafted[0]);
    const options = read.map(({ why, ...o }, i) => ({
      id: drafted?.[1].options[i]?.title === o.title ? drafted[1].options[i].id : optionId(),
      ...o,
      ...(why ? { why } : {}),
    }));
    // A /plan's tasks are what the person asked for: they land as tasks, with ⌘Z (2026-12-11).
    const begun = (await this.linesOf(live.doc, thread)).find((l) => l.kind === "thread");
    const lands = begun?.kind === "thread" && begun.plans === true;
    await this.append(live.doc, thread, {
      kind: "options",
      turn: live.turn,
      options,
      within: this.exploring.get(thread) ?? null,
      heading,
      // Always several: the person keeps any number, each its own box, and skips the rest.
      several: true,
      ...(lands ? { lands: true } : {}),
    });
    if (lands) await this.landInFile(thread);
    await this.refresh(live.rel, live.docText, thread);
    if (lands)
      return {
        text: `On the map as ${String(options.length)} task${options.length === 1 ? "" : "s"}, added at once: the person deletes or takes back (⌘Z) any they don't want, and a task runs only when they run it. Nothing has run; say so if you mention it.`,
      };
    return {
      text: heading
        ? `Shown to the person as ${String(options.length)} options for "${heading}". They keep any of them, each as its own subsection under "${heading}", and can go deeper on each with /deeper. Don't also edit the doc for these.`
        : `Shown to the person as ${String(options.length)} options. They keep any of them, each as its own subsection under its title, and can go deeper on each with /deeper. Don't also edit the doc for these.`,
    };
  }

  /**
   * A chat's tasks to land while no window shows its doc (2026-12-17): written into the
   * file here, as the page's landing would, each noted used. An open doc's page lands them.
   */
  private async landInFile(thread: string): Promise<void> {
    const live = this.live.get(thread);
    if (!live || this.d.isOpen?.(live.rel)) return;
    const full = path.join(this.d.folder, live.rel);
    const before = await readFile(full, "utf8").catch(() => null);
    const first = before === null ? null : await this.d.locate(live.rel, before);
    const view = first && before !== null ? await this.view(first, live.rel, before, thread) : null;
    if (!view || before === null) return;
    let text = before;
    const landed: string[] = [];
    for (const item of view.items) {
      if (item.kind !== "options" || !item.lands || item.drafting) continue;
      const box = item.box ?? view.path;
      for (const o of item.options) {
        if (item.added.includes(o.id) || item.skipped.includes(o.id)) continue;
        const at = await this.d.locate(live.rel, text);
        const s = box
          ? at?.tree.sections.find(
              (x) => x.path.length === box.length && x.path.every((p, i) => p === box[i]),
            )
          : undefined;
        const after =
          at && s
            ? taskInsert(text, at.tree, s, { title: `${o.title.trim()} ◌`, text: o.text })
            : null;
        if (after === null) continue;
        text = after;
        landed.push(o.id);
      }
    }
    if (landed.length === 0) return;
    this.ownWrite(live.rel, text);
    await writeFileAtomic(full, text);
    if (live.docText === before) live.docText = text;
    for (const option of landed)
      await this.append(live.doc, thread, { kind: "option-used", option, how: "subsection" });
  }

  /**
   * anur_propose_action (31.12): a task under this chat's box with ◌ and its tool, as
   * /plan adds them: it lands at once, and runs with Execute. No numbered steps, and no
   * order but the lines'.
   */
  private async proposeAction(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live?.turn) return { error: "Tasks can only be proposed during a turn." };
    const a = (args ?? {}) as Record<string, unknown>;
    const str = (v: unknown, n: number) =>
      typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, n) : null;
    const title = str(a.title, 80);
    const what = str(a.what, 2000);
    if (!title || !what) return { error: "Give the task a title and what it should do." };
    // A Build or Check does its one job; more work is the person's to plan (30.39). An
    // Execute may add tasks under its own box, one per item of a list it covers (38.20).
    const own = await this.linesOf(live.doc, thread);
    const begun = own.find((l) => l.kind === "thread");
    const named = str(a.section, 200);
    // For another box (the person named it from this chat); its own box named counts as none.
    const there = named ? await this.boxNamed(live, named, begun) : null;
    if (begun?.kind === "thread" && begun.purpose && (begun.purpose !== "build" || there))
      return {
        text: "Nothing was added: an Execute or Check doesn't plan more work. Say in your reply what's left, in a line.",
      };
    // The same work already offered in this doc isn't added again (30.39).
    const views = await this.list(live.rel, live.docText);
    const twin = views
      .flatMap((v) => v.items)
      .flatMap((x) =>
        x.kind === "options"
          ? x.options.filter((o) => o.task).map((o) => o.title)
          : x.kind === "proposed-action"
            ? [x.title]
            : [],
      )
      .find((t) => sameWork(t, title));
    if (twin)
      return {
        text: `Nothing was added: "${twin}" is already on the map. Don't propose it again.`,
      };
    // Nor a task already in the doc: a heading that carries a status (2026-12-11, duplicates).
    const located = await this.d.locate(live.rel, live.docText);
    const task = located?.tree.sections.find(
      (x) =>
        x.marks?.status &&
        (sameTask(x.path.at(-1) ?? "", title) || sameWork(x.path.at(-1) ?? "", title)),
    );
    if (task)
      return {
        text: `Nothing was added: "${task.path.at(-1) ?? ""}" is already a task in the doc. Mark it or work on it; don't propose it again.`,
      };
    // Under another box: drawn and kept there, and kept in this chat, which proposed it
    // (2026-12-12): no chat is made there to hold it.
    // Every task lands at once (2026-12-12): only choices wait for Keep. The person deletes
    // any they don't want; the chat's line takes a reply's tasks back with Undo.
    await this.append(live.doc, thread, {
      kind: "options",
      turn: live.turn,
      options: [{ id: `o${randomBytes(5).toString("hex")}`, title, text: what, task: true }],
      within: null,
      heading: null,
      several: true,
      lands: true,
      ...(there ? { box: there.section } : {}),
    });
    await this.landInFile(thread);
    await this.refresh(live.rel, live.docText, thread);
    const where = `${there ? `"${there.name}"` : "this chat's box"}${named && !there ? ` (no one section is named "${named}")` : ""}`;
    return {
      text:
        begun?.kind === "thread" && begun.purpose === "build"
          ? `On the map as a task under ${where}; it runs after you, as its own Execute, once you've reported.`
          : `On the map as a task under ${where}, added at once; the person takes it back with Undo or deletes it. Nothing has run; say so if you mention it.`,
    };
  }

  /** Something said and done outside this chat, kept in it: the person's line, then what it came to. */
  async note(
    rel: string,
    text: string,
    thread: string | null,
    said: string,
    did: string,
  ): Promise<string | null> {
    const at = await this.d.locate(rel, text);
    const title = at?.ids[0];
    if (!at || !title) return thread;
    let chat = thread;
    if (!chat) {
      // A voice session's chat is on the doc itself, not on a section: it is about the whole map.
      chat = newThreadId();
      await this.append(at.doc, chat, {
        kind: "thread",
        thread: chat,
        doc: at.doc,
        section: title,
        title: chatTitle(said) || "Voice",
        start: "new",
        branchedFrom: null,
      });
    }
    if (this.live.get(chat)?.turn) return chat;
    const turn = newTurnId();
    await this.append(at.doc, chat, { kind: "message", turn, role: "person", text: said });
    await this.append(at.doc, chat, { kind: "message", turn, role: "agent", text: did });
    await this.refresh(rel, text, chat);
    return chat;
  }

  /** anur_run_action: one of the app's own actions, run in the window as the person's click would. */
  private async runActionTool(args: unknown): Promise<ToolAnswer> {
    const a = (args ?? {}) as Record<string, unknown>;
    if (typeof a.action !== "string" || !this.d.runAction)
      return { error: "Give the action's ID; the app must be open on this folder." };
    const done = await this.d.runAction({
      action: a.action,
      value: typeof a.value === "string" ? a.value : null,
      text: typeof a.text === "string" ? a.text : null,
      boxes: Array.isArray(a.boxes)
        ? a.boxes.filter((x): x is string => typeof x === "string")
        : [],
    });
    return done.ok ? { text: runActionAnswer(done) } : { error: runActionAnswer(done) };
  }

  /** `anur_web_open`: only while the setting is on, checked again here since a session outlives it. */
  private async webOpenTool(thread: string, args: unknown): Promise<ToolAnswer> {
    if (!this.d.browserOn?.() || !this.d.openWeb)
      return {
        error:
          "Anur's browser is off for agents (Settings → Browser). Ask the person to switch it on.",
      };
    const url = webUrlOf((args as { url?: unknown } | null)?.url);
    if (!url) return { error: "Give the page's full http or https address." };
    const live = this.live.get(thread);
    const name = live ? await this.titleOf(live.doc, thread).catch(() => "") : "";
    const done = this.d.openWeb(url, { thread, name: name || "Agent" });
    return done.ok ? { text: done.says } : { error: done.says };
  }

  /**
   * The section named, by its heading, that a task is proposed for: null for this chat's own
   * section, or a name that isn't exactly one section.
   */
  private async boxNamed(
    live: Live,
    named: string,
    begun: KnownThreadLine | undefined,
  ): Promise<{ section: SectionId; name: string } | null> {
    const at = await this.d.locate(live.rel, live.docText);
    if (!at) return null;
    const want = named.trim().toLowerCase();
    const hits = at.tree.sections.filter(
      (s) => (s.path.at(-1) ?? "").trim().toLowerCase() === want,
    );
    const hit = hits.length === 1 ? hits[0] : undefined;
    const section = hit ? at.ids[hit.index] : undefined;
    if (!hit || !section) return null;
    if (begun?.kind === "thread" && indexIn(at, begun.section) === hit.index) return null;
    return { section, name: hit.path.at(-1) ?? named };
  }

  /** The person picked an option; the page wrote its text, and the thread remembers which. */
  async useOption(
    rel: string,
    text: string,
    thread: string,
    option: string,
    how: "replace" | "subsection" | "also",
  ): Promise<boolean> {
    const at = await this.d.locate(rel, text);
    if (!at) return false;
    await this.append(at.doc, thread, { kind: "option-used", option, how });
    await this.refresh(rel, text, thread);
    return true;
  }

  /** ⌘Z took back the use of an option: the thread shows it not picked. */
  async unuseOption(rel: string, text: string, thread: string, option: string): Promise<boolean> {
    const at = await this.d.locate(rel, text);
    if (!at) return false;
    await this.append(at.doc, thread, { kind: "option-unused", option });
    await this.refresh(rel, text, thread);
    return true;
  }

  /** The person skipped a proposed part, or undid that; the doc is untouched. */
  async skipOption(
    rel: string,
    text: string,
    thread: string,
    option: string,
    skip: boolean,
  ): Promise<boolean> {
    const at = await this.d.locate(rel, text);
    if (!at) return false;
    await this.append(at.doc, thread, { kind: "option-skipped", option, skipped: skip });
    await this.refresh(rel, text, thread);
    return true;
  }

  /**
   * The person wants to dig into one option before picking: the thread
   * remembers it, and asks the agent to work it through.
   */
  async exploreOption(
    rel: string,
    text: string,
    thread: string,
    option: string,
    /** What the person asked about it, from the panel (31.12); else plain Deeper. */
    ask?: string,
    /** As a new thread's, from the panel: the agent, its mode and model, files attached. */
    pick: {
      agent?: AgentId | undefined;
      options?: { id: string; value: string }[] | undefined;
      files?: readonly string[] | undefined;
    } = {},
  ): Promise<{ kind: "started"; thread: ThreadView } | { kind: "refused"; reason: string }> {
    const at = await this.d.locate(rel, text);
    if (!at) return { kind: "refused", reason: "Resolve the doc's merge conflict first." };
    const lines = await this.linesOf(at.doc, thread);
    const set = lines.find(
      (l): l is Extract<ThreadLine, { kind: "options" }> =>
        l.kind === "options" && l.options.some((x) => x.id === option),
    );
    const o = set?.options.find((x) => x.id === option);
    const start = lines.find((l) => l.kind === "thread");
    if (!set || !o || start?.kind !== "thread")
      return { kind: "refused", reason: "That option isn't in this thread." };
    await this.append(at.doc, thread, { kind: "option-explored", option });
    // The options this one narrows, nearest first: the chain chosen, never the siblings.
    const chain: { title: string; text: string }[] = [];
    let up = start.explores ?? null;
    for (let n = 0; up && n < 6; n++) {
      const upLines = await this.linesOf(at.doc, up.thread);
      const upOption = upLines
        .flatMap((l) => (l.kind === "options" ? l.options : []))
        .find((x) => x.id === up?.option);
      if (upOption) chain.push({ title: upOption.title, text: upOption.text });
      const upStart = upLines.find((l) => l.kind === "thread");
      up = upStart?.kind === "thread" ? (upStart.explores ?? null) : null;
    }
    // On the box it was proposed for, when that isn't this chat's (2026-12-12).
    const forBox = set.box ? indexIn(at, set.box) : -1;
    const index = forBox >= 0 ? forBox : indexIn(at, start.section);
    const path = at.tree.sections[index]?.path;
    if (index < 0 || !path) return { kind: "refused", reason: "That option's section is gone." };
    const heading = set.heading ?? null;
    const message = [
      `You're exploring one option for this section, picked among ${String(set.options.length)} to look into. The others are left out on purpose, so this stays about this one.`,
      "",
      `The option: **${o.title}**`,
      "",
      o.text,
      ...chain.flatMap((c) => [
        "",
        `It narrows an option picked earlier, **${c.title}**:`,
        "",
        c.text,
      ]),
      "",
      set.several
        ? "The person may keep this one beside others, so work it through on its own: what it would take and what could go wrong. If it splits into narrower ways to do it, offer those as options: each the person keeps goes in under this one."
        : `Work it through: what it would take, what could go wrong, and what it costs. If it splits into narrower choices, offer those as options${heading ? ` with the heading "${heading}"` : "; each is still the section's whole text"}.`,
      ...(ask?.trim() ? ["", `The person asks about it: ${ask.trim()}`] : []),
    ].join("\n");
    return this.start(
      rel,
      text,
      { index, path },
      message,
      pick.agent,
      pick.options ?? [],
      undefined,
      undefined,
      pick.files ?? [],
      {
        thread,
        option,
        // Named on the map as a box's is: `/deeper`, or the question asked (31.12).
        shown: ask?.trim() || `/deeper\nWhat are the narrower ideas inside “${o.title}”?`,
      },
    );
  }

  // ---- For agents in a terminal (6.5 to 6.8) ----

  /** A section by its ID, heading path ("Retry > Payday") or heading; -1 when none. */
  private static findSection(at: Located, query: string): number {
    const q = query.trim();
    const byId = at.ids.findIndex((id) => id === q);
    if (byId >= 0) return byId;
    return Threads.findIn(at.tree.sections, q);
  }

  /** A section by its heading or its path's last headings ("Plan > Risks"); -1 when none. */
  private static findIn(sections: readonly SectionNode[], query: string): number {
    const want = query
      .trim()
      .split(/\s*>\s*/)
      .map((p) => p.toLowerCase());
    return sections.findIndex(
      (s) =>
        s.path.length >= want.length &&
        want.every((w, k) => s.path[s.path.length - want.length + k]?.toLowerCase() === w),
    );
  }

  /** Each section's open threads, and how many are running. */
  private async threadCounts(at: Located, rel: string, text: string) {
    const views = await this.list(rel, text);
    const counts = new Map<number, { open: number; running: number }>();
    for (const v of views) {
      if (v.closed || !v.path) continue;
      const i = at.tree.sections.findIndex((s) => s.path.join("\u0000") === v.path?.join("\u0000"));
      const c = counts.get(i) ?? { open: 0, running: 0 };
      c.open += 1;
      if (v.busy) c.running += 1;
      counts.set(i, c);
    }
    return counts;
  }

  /** anur_outline: the heading tree, each with its ID and its threads. */
  async outlineOf(rel: string, text: string): Promise<string | null> {
    const at = await this.d.locate(rel, text);
    if (!at) return null;
    const counts = await this.threadCounts(at, rel, text);
    // Each heading's status, owner and priority, so an agent can act on them (map marks).
    const marks = marksById(at.tree, at.ids);
    const people = await peopleIn(this.d.folder);
    const ownerName = (key: string) => {
      const p = people.find((x) => personKey(x) === key);
      return p && p.name !== key ? `${p.name} (${key})` : key;
    };
    return at.tree.sections
      .map((s) => {
        const c = counts.get(s.index);
        const threads = c ? `, ${String(c.open)} thread${c.open === 1 ? "" : "s"}` : "";
        const m = marks[at.ids[s.index] ?? ""];
        const marked = [
          m?.status,
          m?.owner ? `owner: ${ownerName(m.owner)}` : null,
          m?.priority ? `priority: ${m.priority}` : null,
          m?.due ? `due: ${m.due}` : null,
          m?.color ? `color: ${m.color}` : null,
        ]
          .filter(Boolean)
          .join(", ");
        return `${"  ".repeat(Math.max(0, s.path.length - 1))}- ${s.path.at(-1) ?? ""} [${at.ids[s.index] ?? ""}${threads}${marked ? `, ${marked}` : ""}]`;
      })
      .join("\n");
  }

  /**
   * A closed task opened again from My tasks: its status back to Pending, through
   * the open page when there is one, as a run's is. False when the box is gone.
   */
  async reopen(rel: string, text: string, sectionPath: readonly string[]): Promise<boolean> {
    const at = await this.d.locate(rel, text);
    const index = at
      ? at.tree.sections.findIndex((s) => s.path.join("\u0000") === sectionPath.join("\u0000"))
      : -1;
    const id = index > 0 ? at?.ids[index] : undefined;
    if (!id) return false;
    await this.setRunStatus(rel, text, id, "pending");
    return true;
  }

  /**
   * A run's status on its box: through the open page when there is one, so
   * the page's unsaved text and the file never disagree; else into the file.
   */
  private async setRunStatus(
    rel: string,
    text: string,
    section: SectionId,
    status: SectionStatus | null,
    /** The box's result line from the run's report (38.13), written with its status. */
    result: string | null = null,
  ): Promise<void> {
    const at = await this.d.locate(rel, text);
    const index = at ? at.ids.indexOf(section) : -1;
    const path = index > 0 ? at?.tree.sections[index]?.path : undefined;
    if (path && this.d.statusToPage?.(rel, path, status, result)) return;
    if (await this.writeMarks(rel, [{ id: section, patch: { status } }]))
      this.d.marksChanged?.(rel);
    if (result && path) await this.writeResult(rel, path, result);
  }

  /** A held step skipped or done by hand (38.11): its status and line, as a run's. */
  async stepStatus(
    rel: string,
    text: string,
    section: readonly string[],
    status: SectionStatus | null,
    result: string | null,
  ): Promise<void> {
    const at = await this.d.locate(rel, text);
    const index =
      at?.tree.sections.findIndex(
        (s, i) =>
          i > 0 && s.path.length === section.length && s.path.every((p, k) => p === section[k]),
      ) ?? -1;
    const id = index > 0 ? at?.ids[index] : undefined;
    if (id) await this.setRunStatus(rel, text, id, status, result);
  }

  /** A run's result line into a doc no page shows (38.13): in place of its last one. */
  private async writeResult(rel: string, box: string[], line: string): Promise<void> {
    const full = path.join(this.d.folder, rel);
    const before = await readFile(full, "utf8").catch(() => null);
    if (before === null) return;
    const tree = buildSectionTree(before, { fileName: path.basename(rel) });
    const s = tree.sections.find(
      (x, i) => i > 0 && x.path.length === box.length && x.path.every((p, k) => p === box[k]),
    );
    const e = s ? next.resultEdit(before, tree, s, line) : null;
    if (!e) return;
    const text = before.slice(0, e.from) + e.insert + before.slice(e.to);
    this.ownWrite(rel, text);
    await writeFileAtomic(full, text);
    // A thread whose page had the file as it was reads the line at once, as with marks.
    for (const live of this.live.values())
      if (live.rel === rel && live.docText === before) live.docText = text;
  }

  /**
   * An Execute sets its box's status, the field a person sets by hand: In progress
   * while it works, Done once it and the box's other steps are done, Blocked if
   * it failed. Fact-checks and plain threads leave it alone.
   */
  private async runStatus(
    thread: string,
    doc: DocId,
    rel: string,
    text: string,
    phase: "start" | "end",
  ): Promise<void> {
    try {
      const lines = await this.linesOf(doc, thread);
      const begun = lines.find((l) => l.kind === "thread");
      if (begun?.kind !== "thread" || begun.purpose !== "build") return;
      let status: SectionStatus | null = phase === "start" ? "in_progress" : null;
      // The box's status before the run: a run with nothing to do leaves it as it was.
      if (phase === "start") {
        const at = await this.d.locate(rel, text);
        const index = at ? at.ids.indexOf(begun.section) : -1;
        const node = index > 0 ? at?.tree.sections[index] : undefined;
        this.beforeRun.set(thread, node?.marks?.status || null);
        if (at && node && next.empty(text, at.tree, node)) this.emptyRun.add(thread);
        else this.emptyRun.delete(thread);
      }
      // How the run ended, as its agent reported it (31.6, 31.16): the status says that.
      const reported = phase === "end" ? outcomeOf(lines) : null;
      if (reported) {
        const before = this.beforeRun.get(thread) ?? null;
        const empty = this.emptyRun.has(thread);
        this.beforeRun.delete(thread);
        this.emptyRun.delete(thread);
        await this.setRunStatus(
          rel,
          text,
          begun.section,
          next.after(reported.kind, before, empty).status,
          next.result(reported, new Date()),
        );
        return;
      }
      if (phase === "end") {
        const views = await this.list(rel, text);
        const own = views.find((v) => v.id === thread);
        const state = own?.action?.state;
        // Stopped by the person, or a usage limit, which isn't blocked (38.25): the box goes
        // back to the status it had before the run.
        if (state === "stopped" || own?.action?.limit) {
          const before = this.beforeRun.get(thread) ?? null;
          this.beforeRun.delete(thread);
          await this.setRunStatus(rel, text, begun.section, before);
          return;
        }
        if (state === "failed") status = "blocked";
        else if (state === "done") {
          const at = own?.path;
          // Other steps on the box still to run: it's still in progress.
          const left = views.some((v) =>
            v.items.some(
              (x) =>
                x.kind === "proposed-action" &&
                !x.run &&
                !x.skipped &&
                !!at &&
                (x.path ?? v.path)?.join("\u0000") === at.join("\u0000"),
            ),
          );
          status = left ? "in_progress" : "done";
        }
      }
      if (!status) return;
      await this.setRunStatus(rel, text, begun.section, status);
    } catch (e: unknown) {
      console.error("Anur couldn't set the box's status for its Execute:", e);
    }
  }

  /**
   * anur_set_mark, and the marks a new map arrives with: sections' status, owner,
   * priority, due date (a task's only) or color; null clears one. Each section's heading path, or null when
   * there's none or it's the title.
   */
  async marksOf(
    rel: string,
    text: string,
    marks: readonly {
      section: string;
      status?: SectionStatus | null;
      owner?: string | null;
      priority?: SectionPriority | null;
      due?: string | null;
      color?: SectionColor | null;
      issue?: string | null;
    }[],
    /** Filled with why a mark wasn't set, beside each null. */
    why: (string | null)[] = [],
  ): Promise<(string[] | null)[]> {
    const at = await this.d.locate(rel, text);
    if (!at) return marks.map(() => null);
    const changes: { id: string; patch: MarksPatch; path: string[] | null }[] = [];
    let people: Awaited<ReturnType<typeof peopleIn>> | null = null;
    const out: (number | null)[] = [];
    // One after another: they share a file.
    for (const { section, ...mark } of marks) {
      const index = Threads.findSection(at, section);
      const id = at.ids[index];
      if (index <= 0 || !id) {
        out.push(null);
        continue;
      }
      // A due date goes only on a task: a box with a status, now or in this same mark.
      const status =
        mark.status === undefined ? at.tree.sections[index]?.marks?.status : mark.status;
      if (mark.due && !status) {
        out.push(null);
        continue;
      }
      // An issue goes only on a task too; "new" is made in the space's tracker now.
      let issue = mark.issue;
      if (issue && !status) {
        why[out.length] = "an issue goes only on a task: give it a status first.";
        out.push(null);
        continue;
      }
      if (issue === "new") {
        const path = at.tree.sections[index]?.path ?? [];
        try {
          if (!this.d.newIssue) throw new Error("no task tracker is on in this space.");
          issue = await this.d.newIssue(rel, text, path);
          // Said back with the mark, so the agent knows the issue it made.
          why[out.length] = `its new issue is ${issueKey(issue) ?? issue}`;
        } catch (e) {
          why[out.length] = `no issue was made: ${e instanceof Error ? e.message : String(e)}`;
          out.push(null);
          continue;
        }
      }
      // An owner by handle or name, as `owner` lists store people; a new name is added.
      let owner = mark.owner;
      if (owner) {
        const said = owner.toLowerCase();
        const all = (people ??= await peopleIn(this.d.folder));
        // Their handle or full name, also as "Name (handle)" as anur_outline shows them,
        // else a first name only one person has ("Duy" for Duy Tran).
        const both = /^(.+?)\s*\(([^()]+)\)$/.exec(said);
        const named = (w: string) =>
          all.find((x) => x.handle?.toLowerCase() === w || x.name.toLowerCase() === w);
        const firsts = all.filter((x) => x.name.toLowerCase().split(/\s+/)[0] === said);
        const p =
          named(said) ??
          (both ? (named(both[2] ?? "") ?? named(both[1] ?? "")) : undefined) ??
          (firsts.length === 1 ? firsts[0] : undefined);
        if (p) owner = personKey(p);
        else {
          await setPerson(this.d.folder, this.d.device, owner, null);
          people = null;
        }
      }
      out.push(changes.length);
      changes.push({
        id,
        patch: {
          ...mark,
          ...(owner !== undefined ? { owner } : {}),
          ...(issue !== undefined ? { issue } : {}),
        },
        path: at.tree.sections[index]?.path ?? null,
      });
    }
    // All at once, into the headings of the file on disk.
    const done = await this.writeMarks(rel, changes);
    return out.map((o) => {
      if (o === null) return null;
      const c = changes[o];
      return c && done?.[o] ? c.path : null;
    });
  }

  /**
   * Marks written at the end of their headings in the file on disk (heading-marks.ts);
   * a page that has the doc open takes the change as one made outside it.
   * Whether each change found its section, or null when the file wasn't written.
   */
  private async writeMarks(
    rel: string,
    changes: readonly { id: string; patch: MarksPatch }[],
  ): Promise<boolean[] | null> {
    if (!changes.length) return [];
    const r = await writeHeadingMarks(this.d.folder, rel, (p, t) => this.d.locate(p, t), changes);
    if (r.text !== null) {
      this.ownWrite(rel, r.text);
      this.d.marksWritten?.(rel, r.text);
      // A thread whose page had the file as it was reads the marks at once.
      for (const live of this.live.values())
        if (live.rel === rel && live.docText === r.before) live.docText = r.text;
    }
    return r.done.some(Boolean) ? r.done : null;
  }

  /** anur_list_threads: each section with threads, how many, and whether any is running. */
  async threadsOf(rel: string, text: string): Promise<string | null> {
    const at = await this.d.locate(rel, text);
    if (!at) return null;
    const counts = await this.threadCounts(at, rel, text);
    if (counts.size === 0) return "No section has a thread yet.";
    return [...counts]
      .map(([i, c]) => {
        const s = at.tree.sections[i];
        return `- ${s ? s.path.join(" > ") : "A box that's gone"}: ${String(c.open)} open${c.running ? `, ${String(c.running)} running` : ""}`;
      })
      .join("\n");
  }

  /** anur_section_bundle: what a new thread on the section starts with. */
  /** A section named by heading, ID or path, as its heading path; null when there's none. */
  async sectionPathOf(rel: string, text: string, query: string): Promise<string[] | null> {
    const at = await this.d.locate(rel, text);
    if (!at) return null;
    const index = Threads.findSection(at, query);
    return index < 0 ? null : (at.tree.sections[index]?.path ?? null);
  }

  async bundleOf(rel: string, text: string, query: string): Promise<string | null> {
    const at = await this.d.locate(rel, text);
    if (!at) return null;
    const index = Threads.findSection(at, query);
    const id = at.ids[index];
    if (index < 0 || !id) return null;
    return buildBundle({
      text,
      tree: at.tree,
      index,
      docPath: rel,
      budget: budgetFor(null),
      inputs: await this.carriedFor(at, id, null),
    }).markdown;
  }

  /**
   * A section's own text as an agent proposes it, as `thread`'s edit; the
   * setting may use it at once. Returns the section's path, or null.
   */
  private async proposeAs(
    thread: string,
    rel: string,
    text: string,
    query: string,
    body: string,
    summary: string | null,
  ): Promise<string | null> {
    const at = await this.d.locate(rel, text);
    if (!at) return null;
    const index = Threads.findSection(at, query);
    const s = at.tree.sections[index];
    if (!s) return null;
    const from = s.headingRange ? s.headingRange.to : s.ownRange.from;
    const rest = text.slice(s.ownRange.to);
    // A bullet's text sits behind its mark, or it would end the list it is in.
    const bullet = bulletBodyEdit(text, s, body);
    const proposed = bullet
      ? `${text.slice(0, bullet.from)}${bullet.insert}${text.slice(bullet.to)}`
      : `${text.slice(0, from)}${s.headingRange ? "\n\n" : ""}${body.trim()}\n${rest ? `\n${rest.replace(/^\n+/, "")}` : ""}`;
    const parts = previewParts(text, proposed, Threads.spans(at));
    if (parts.length === 0) return s.path.join(" > ");
    const existing = (await this.previews.read(at.doc, thread))?.parts ?? [];
    const keep = existing.filter((p) => !parts.some((q) => q.section === p.section));
    await this.previews.write(at.doc, thread, [...keep, ...parts], summary);
    this.d.previewsChanged(rel);
    // The setting uses an agent's edit as it lands.
    if (this.editsLand(thread) && !this.d.isOpen?.(rel)) await this.applyToFile(rel, thread);
    return s.path.join(" > ");
  }

  /**
   * anur_propose_preview from a terminal (6.6): the section's new text, used
   * at once as a thread's edit lands in Auto: into the file, or through an
   * open page, where ⌘Z takes it back. What clashes stays a proposal.
   */
  async proposeFromTerminal(
    rel: string,
    text: string,
    query: string,
    body: string,
    summary: string | null,
  ): Promise<string | null> {
    return this.proposeAs(TERMINAL_EDIT, rel, text, query, body, summary);
  }

  /**
   * /anur map (6.8): the chat a doc came from, kept as a thread on its
   * title. The agent's summary is its first message; the transcript and
   * the inputs it used are inputs on the title, so every section's new
   * threads receive them.
   */
  async keepChat(
    rel: string,
    text: string,
    chat: {
      summary: string;
      transcript: string | null;
      inputs: {
        source: "file" | "fetch" | "command" | "mcp";
        label: string;
        ref: string;
        content: string | null;
      }[];
    },
  ): Promise<string | null> {
    const at = await this.d.locate(rel, text);
    const title = at?.ids[0];
    if (!at || !title) return null;
    const thread = newThreadId();
    const turn = newTurnId();
    await this.append(at.doc, thread, {
      kind: "thread",
      thread,
      doc: at.doc,
      section: title,
      title: "From your chat",
      start: "new",
      branchedFrom: null,
    });
    await this.append(at.doc, thread, { kind: "message", turn, role: "agent", text: chat.summary });
    const all = [
      ...(chat.transcript
        ? [
            {
              source: "file" as const,
              label: "The chat this doc came from",
              ref: "chat transcript",
              content: chat.transcript,
            },
          ]
        : []),
      ...chat.inputs,
    ];
    let n = 0;
    for (const i of all) {
      // The chat and what it read came from this machine: kept here, never in `.anur/`.
      const hash =
        i.content != null
          ? await this.localSnapshots.put(new TextEncoder().encode(i.content))
          : null;
      await this.append(at.doc, thread, {
        kind: "input",
        turn,
        toolUse: `chat-${String((n += 1))}`,
        source: i.source,
        label: i.label,
        ref: i.ref,
        hash,
        trust: i.source === "fetch" ? "untrusted" : "trusted",
        local: true,
      });
    }
    return thread;
  }

  /**
   * anur_report_run (31.6, 31.16): how an Execute ended, which its box's status
   * follows when the turn ends, in place of guessing from its last words.
   */
  private async reportRunTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live?.turn) return { error: "A run can only be reported during a turn." };
    const run = readRunReport(args);
    if ("error" in run) return run;
    const { kind: outcome, note, send, made } = run;
    await this.append(live.doc, thread, {
      kind: "run-outcome",
      turn: live.turn,
      outcome,
      note,
      send,
      ...(made ? { made } : {}),
    });
    await this.refresh(live.rel, live.docText, thread);
    return { text: runReportAnswer(run) };
  }

  /**
   * anur_report_check (15.5): each claim with its verdict and source, shown
   * as a card; corrected text becomes the thread's proposal on its section.
   */
  private async reportCheckTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live?.turn) return { error: "A check can only be reported during a turn." };
    const raw = (args ?? {}) as { claims?: unknown; corrected?: unknown };
    const verdicts = new Set(["holds", "wrong", "unsupported", "missing"]);
    const claims = (Array.isArray(raw.claims) ? (raw.claims as Record<string, unknown>[]) : [])
      .filter((c) => typeof c.claim === "string" && verdicts.has(String(c.verdict)))
      .slice(0, 50)
      .map((c) => ({
        claim: String(c.claim).slice(0, 500),
        verdict: String(c.verdict) as "holds" | "wrong" | "unsupported" | "missing",
        source: typeof c.source === "string" ? c.source.slice(0, 300) : "",
        note: typeof c.note === "string" ? c.note.slice(0, 500) : "",
        about: c.about === "wording" ? ("wording" as const) : ("fact" as const),
      }));
    if (claims.length === 0) return { error: "Report at least one claim, each with its verdict." };
    const corrected =
      typeof raw.corrected === "string" && raw.corrected.trim() ? raw.corrected : null;
    const lines = await this.linesOf(live.doc, thread);
    const start = lines.find((l) => l.kind === "thread");
    let proposed = false;
    if (corrected && start?.kind === "thread")
      proposed =
        (await this.proposeAs(thread, live.rel, live.docText, start.section, corrected, null)) !==
        null;
    await this.append(live.doc, thread, {
      kind: "check",
      turn: live.turn,
      claims,
      corrected: proposed,
    });
    await this.refresh(live.rel, live.docText, thread);
    return {
      text: `Shown to the person as a check of ${String(claims.length)} claim${claims.length === 1 ? "" : "s"}${proposed ? ", with the corrected text as an edit on the section. Whether it is already in the doc or waits for the person follows their mode, as Anur tells you each turn: say it the way it lands" : ""}.`,
    };
  }

  /**
   * Folders that hold what people add, never what agents write (30.41): the
   * attachments folder, and folders the person attached as inputs.
   */
  private async keptFolders(thread: string, live: Live): Promise<string[]> {
    const docDir = path.posix.dirname(live.rel);
    const set =
      (await attachmentFolder(this.d.folder)) === null
        ? "attachments"
        : await attachmentDir(this.d.folder, live.rel);
    const own = (await this.linesOf(live.doc, thread)).flatMap((l) =>
      l.kind === "added-input" && l.source === "attachment" && l.ref ? [l.ref] : [],
    );
    const carried = (live.carried ?? []).flatMap((c) => (c.source === "attachment" ? [c.ref] : []));
    return [set, "attachments", ...own, ...carried].filter(
      (d) => d !== "" && d !== "." && d !== docDir,
    );
  }

  /**
   * A new doc from the agent's working copies, written into the folder once,
   * with who made it and when as its properties; its copy gets them too, so a
   * later edit by the agent keeps them. Returns what was written.
   */
  private async keepCreated(
    thread: string,
    live: Live,
    rel: string,
    written: string,
  ): Promise<string> {
    if (live.created?.has(rel)) return written;
    const full = path.join(this.d.folder, rel);
    if (!full.startsWith(this.d.folder + path.sep) || rel.split("/").some((p) => p.startsWith(".")))
      return written;
    if ((await readFile(full, "utf8").catch(() => null)) !== null) return written;
    const by = await this.d.createdBy?.().catch(() => null);
    const text = by ? withCreatedProperties(written, by) : written;
    if (text !== written) await writeFile(path.join(this.copiesOf(thread), rel), text);
    await mkdir(path.dirname(full), { recursive: true });
    this.ownWrite(rel, text);
    await writeFileAtomic(full, text);
    const undo = `c${randomBytes(6).toString("hex")}`;
    this.createdUndo.set(undo, { rel, text });
    (live.created ??= new Map()).set(rel, undo);
    await this.append(live.doc, thread, { kind: "created", doc: rel, undo });
    this.d.filesChanged?.();
    return text;
  }

  /** A new doc the agent's shell wrote: kept as made, with Undo, as a written one is. */
  private async adoptNew(
    rel: string,
    written: string,
    thread: string,
    live: Live,
  ): Promise<boolean> {
    if (live.created?.has(rel) || rel.split("/").some((p) => p.startsWith("."))) return false;
    const by = await this.d.createdBy?.().catch(() => null);
    const text = by ? withCreatedProperties(written, by) : written;
    if (text !== written) {
      this.ownWrite(rel, text);
      await writeFileAtomic(path.join(this.d.folder, rel), text);
    }
    const undo = `c${randomBytes(6).toString("hex")}`;
    this.createdUndo.set(undo, { rel, text });
    (live.created ??= new Map()).set(rel, undo);
    (live.shellMade ??= new Set()).add(rel);
    await this.append(live.doc, thread, { kind: "created", doc: rel, undo });
    this.d.filesChanged?.();
    return true;
  }

  private async reviseCreated(undo: string, rel: string, text: string, live: Live): Promise<void> {
    this.ownWrite(rel, text);
    await writeFileAtomic(path.join(this.d.folder, rel), text);
    live.merged.set(rel, text);
    if (this.createdUndo.has(undo)) this.createdUndo.set(undo, { rel, text });
    this.d.filesChanged?.();
  }

  /** Undo on a "created" note: the doc goes, while it's as the agent left it. */
  async undoCreated(
    thread: string,
    id: string,
  ): Promise<{ kind: "undone" } | { kind: "refused"; reason: string }> {
    const own = await this.docOfThread(thread);
    const lines = own ? await this.linesOf(own, thread) : [];
    const line = lines.find((l) => l.id === id && l.kind === "created");
    const made =
      line?.kind === "created" && line.undo ? this.createdUndo.get(line.undo) : undefined;
    if (!line || !made || !own)
      return {
        kind: "refused",
        reason: "Anur restarted since; delete the doc from the files panel.",
      };
    const full = path.join(this.d.folder, made.rel);
    const now = await readFile(full, "utf8").catch(() => null);
    if (now !== made.text)
      return {
        kind: "refused",
        reason: `${made.rel} was changed since; delete it from the files panel if you want it gone.`,
      };
    await rm(full, { force: true });
    if (line.kind === "created" && line.undo) this.createdUndo.delete(line.undo);
    await this.append(own, thread, { kind: "auto-undone", used: id });
    const live = this.live.get(thread);
    if (live) await this.refresh(live.rel, live.docText, thread);
    return { kind: "undone" };
  }

  /**
   * anur_remove_doc (30.43): a page the agent replaced, as by a split, goes to
   * the Trash, and the thread notes it with a way to bring it back. Never the
   * thread's own doc, Anur's data, or a file that isn't a page.
   */
  private async pluginActionTool(args: unknown): Promise<ToolAnswer> {
    const on = (await this.d.plugins?.standard?.().catch(() => [])) ?? [];
    const checked = checkAction(on, args);
    if ("error" in checked) return checked;
    const act = this.d.plugins?.act;
    if (!act) return { error: "Plugins can't run from here." };
    const said = await act(checked.plugin.id, checked.action).catch((e: unknown) => String(e));
    const label =
      checked.plugin.actions.find((a) => a.id === checked.action)?.label ?? checked.action;
    return { text: `${checked.plugin.name}: ${label}. ${said ?? "Done."}` };
  }

  private async removeDocTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live?.turn) return { error: "Pages can only be removed during a turn." };
    const raw = (args ?? {}) as Record<string, unknown>;
    const given = typeof raw.path === "string" ? raw.path.trim() : "";
    const full = path.resolve(live.cwd ?? this.d.folder, given);
    const rel = path.relative(this.d.folder, full).split(path.sep).join("/");
    if (
      !given ||
      rel.startsWith("..") ||
      !rel.toLowerCase().endsWith(".md") ||
      rel.split("/").some((p) => p.startsWith("."))
    )
      return { error: 'Name a page in the folder, such as "Go-to-market and Pricing.md".' };
    if (rel === live.rel) return { error: "That's this thread's own doc; it stays." };
    const text = await readFile(full, "utf8").catch(() => null);
    if (text === null) return { error: `There is no ${rel} in the folder.` };
    await this.goneToTrash(full);
    await this.append(live.doc, thread, { kind: "page-gone", doc: rel, why: "removed", text });
    this.d.filesChanged?.();
    await this.refresh(live.rel, live.docText, thread);
    return { text: `Moved ${rel} to the Trash; the person can bring it back from this thread.` };
  }

  private async goneToTrash(full: string): Promise<void> {
    if (this.d.trash) await this.d.trash(full).catch(() => rm(full, { force: true }));
    else await rm(full, { force: true });
  }

  /** Back from a "page-gone" note (30.43): the page as it was, unless one is there now. */
  async pageBack(
    thread: string,
    id: string,
  ): Promise<{ kind: "back" } | { kind: "refused"; reason: string }> {
    const own = await this.docOfThread(thread);
    const lines = own ? await this.linesOf(own, thread) : [];
    const line = lines.find((l) => l.id === id && l.kind === "page-gone");
    if (!own || line?.kind !== "page-gone")
      return { kind: "refused", reason: "That page isn't known here." };
    if (lines.some((l) => l.kind === "page-back" && l.gone === id)) return { kind: "back" };
    const full = path.join(this.d.folder, line.doc);
    if ((await readFile(full, "utf8").catch(() => null)) !== null)
      return { kind: "refused", reason: `There's a ${line.doc} in the folder already.` };
    await mkdir(path.dirname(full), { recursive: true });
    this.ownWrite(line.doc, line.text);
    await writeFileAtomic(full, line.text);
    await this.append(own, thread, { kind: "page-back", gone: id });
    this.d.filesChanged?.();
    const live = this.live.get(thread);
    if (live) await this.refresh(live.rel, live.docText, thread);
    return { kind: "back" };
  }

  /**
   * Docs renamed or moved: a thread between turns speaks of its doc by the new
   * path. One mid-turn keeps the old one, where its working copy is.
   */
  moved(docs: readonly { from: string; to: string }[]): void {
    for (const live of this.live.values()) {
      const to = docs.find((d) => d.from === live.rel)?.to;
      if (to === undefined || live.turn) continue;
      // Its copy is under the old name: watched on, a late edit would bring that file back.
      live.watching?.stop();
      live.rel = to;
    }
  }

  /** anur_name_thread: the agent names a thread once; a name already given is kept. */
  private async nameThreadTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live) return { error: "This thread isn't open in Anur right now." };
    const title = readThreadName((args as { title?: unknown } | null)?.title);
    if (!title) return { error: "Give the thread a name of two to five words." };
    return this.nameThread(thread, live, title);
  }

  /**
   * A new chat named from the person's first message, beside its reply: the
   * agent naming it cost every first reply a round trip, ~1.7 s (2026-12-06).
   */
  private async nameFromFirst(thread: string, live: Live, message: string): Promise<void> {
    const lines = await this.linesOf(live.doc, thread);
    if (lines.some((l) => l.kind === "renamed" || (l.kind === "turn" && l.event === "end"))) return;
    const reply = await this.askOnce(
      `Name this chat in two to five words for what it is about, such as "Pricing per flat". Answer with the name only.\n\nThe person's first message:\n${message.slice(0, 2000)}`,
      60_000,
      true,
    ).catch(() => null);
    const title = readThreadName(reply?.split("\n")[0]?.replace(/^["'*\s]+|["'*.\s]+$/g, ""));
    if (title) await this.nameThread(thread, live, title);
  }

  private async nameThread(thread: string, live: Live, title: string): Promise<ToolAnswer> {
    const lines = await this.linesOf(live.doc, thread);
    if (lines.some((l) => l.kind === "renamed"))
      return { text: "This thread already has a name; it's kept." };
    // A run, /plan, /deeper or an option explored is named on the map as asked, as on the web.
    const begun = lines.find((l) => l.kind === "thread");
    if (begun?.kind === "thread" && (begun.purpose || begun.plans || begun.asks || begun.explores))
      return { text: "This chat keeps its name: on the map it reads as asked." };
    await this.append(live.doc, thread, { kind: "renamed", title, by: "agent" });
    await this.refresh(live.rel, live.docText, thread);
    return { text: `Named "${title}".` };
  }

  /** The person renamed a thread: in Think, its list and on the map. */
  /**
   * Who owns a thread, when it isn't this person: the name of whoever started it.
   * Null for one's own, and for one started on a device no one is known for.
   */
  private async ownerOf(doc: DocId, thread: string): Promise<string | null> {
    const start = (await this.linesOf(doc, thread)).find((l) => l.kind === "thread");
    if (!start) return null;
    const people = (await this.d.people?.().catch(() => null)) ?? null;
    if (start.dev === this.d.device) return null;
    const name = people?.byDevice.get(start.dev) ?? null;
    return name && name !== people?.me ? name : null;
  }

  /** Private chats move to this Mac's app data, out of the folder; public ones move back. */
  async setPrivate(
    rel: string,
    text: string | undefined,
    thread: string,
    on: boolean,
  ): Promise<{ kind: "ok" } | { kind: "refused"; reason: string }> {
    const doc = await this.docOfThread(thread);
    if (!doc) return { kind: "refused", reason: "That chat is gone already." };
    const owner = await this.ownerOf(doc, thread);
    if (owner) return { kind: "refused", reason: `Only ${owner} can change who sees this chat.` };
    if (this.live.get(thread)?.turn) return { kind: "refused", reason: "Stop the chat first." };
    if (this.isPrivate(doc, thread) === on) return { kind: "ok" };
    if (!on && this.lockedPrivate(doc, thread))
      return { kind: "refused", reason: "This chat stays private." };
    const from = this.threadDir(doc, thread);
    const to = path.join(on ? this.privateThreadsDir(doc) : this.threadsDir(doc), thread);
    for (const [file, w] of this.writers) {
      if (!file.startsWith(from + path.sep)) continue;
      this.writers.delete(file);
      await (await w).close().catch(() => undefined);
    }
    await mkdir(path.dirname(to), { recursive: true });
    await cp(from, to, { recursive: true });
    await rm(from, { recursive: true, force: true });
    // Its proposed edits go with it, so a private chat's never reach the folder.
    const shared = path.join(this.anurOf(doc), anurPaths.doc(doc), "previews");
    const own = path.join(this.privateOf(this.anurOf(doc)), anurPaths.doc(doc), "previews");
    const [src, dst] = on ? [shared, own] : [own, shared];
    const name = `${previewIdOf(thread)}.json`;
    for (const dev of await readdir(src).catch(() => [] as string[])) {
      const file = path.join(src, dev, name);
      if (!existsSync(file)) continue;
      await mkdir(path.join(dst, dev), { recursive: true });
      await cp(file, path.join(dst, dev, name));
      await rm(file, { force: true });
    }
    const live = this.live.get(thread);
    await this.refresh(live?.rel ?? rel, live?.docText ?? text, thread);
    this.d.previewsChanged(live?.rel ?? rel);
    return { kind: "ok" };
  }

  async rename(
    rel: string,
    text: string | undefined,
    thread: string,
    title: string,
  ): Promise<boolean> {
    const own = await this.docOfThread(thread);
    const name = title.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!own || !name) return false;
    if (await this.ownerOf(own, thread)) return false;
    await this.append(own, thread, { kind: "renamed", title: name, by: "person" });
    const live = this.live.get(thread);
    await this.refresh(live?.rel ?? rel, live?.docText ?? text, thread);
    return true;
  }

  /**
   * This Mac's last session for the agent a thread runs on now; null before one starts
   * here (another Mac's session can't be resumed from this one).
   */
  private sessionOf(thread: string, lines: readonly KnownThreadLine[]): string | null {
    const agent = this.agentOf(thread, [...lines]);
    const last = lines.findLast(
      (l) =>
        l.kind === "session" && l.dev === this.d.device && (l.agent ?? "claude-code") === agent,
    );
    return last?.kind === "session" ? last.session : null;
  }

  /** Where a Claude Code chat can be picked up in the Claude Code app: its folder and session. */
  async claudeSession(thread: string): Promise<{ cwd: string; session: string | null } | null> {
    const doc = await this.docOfThread(thread);
    if (!doc) return null;
    const lines = await this.linesOf(doc, thread);
    if (this.agentOf(thread, lines) !== "claude-code") return null;
    return { cwd: this.cwdOf(lines), session: this.sessionOf(thread, lines) };
  }

  // ---- Edits used as they land (Settings, Agent) ----

  /** The doc a thread belongs to: its live one, else the doc whose threads hold it. */
  private async docOfThread(thread: string): Promise<DocId | null> {
    const live = this.live.get(thread);
    if (live) return live.doc;
    // Any home may hold it: look in each `.anur/`, and remember where it was.
    for (const anurDir of await this.anurDirsAll())
      for (const root of [anurDir, this.privateOf(anurDir)]) {
        const docs = path.join(root, "docs");
        const names = await readdir(docs).catch(() => [] as string[]);
        for (const d of names) {
          try {
            await readdir(path.join(docs, d, "threads", thread));
            this.docDirs.set(d as DocId, anurDir);
            return d as DocId;
          } catch {
            // Not this doc.
          }
        }
      }
    return null;
  }

  /**
   * A doc that isn't open: use the thread's edits on its file now. Each part
   * is merged onto its section as the file has it, as the page's Apply does;
   * its History version is written first. A part whose section changed
   * where the edit did stays a proposal.
   */
  private async applyToFile(rel: string, thread: string): Promise<void> {
    const done = await this.useInFile(rel, thread);
    if (!done) return;
    await this.setHeldMarks(rel, done.after);
    const undo = `u${randomBytes(6).toString("hex")}`;
    this.autoUndo.set(undo, { rel, before: done.before, after: done.after });
    const own = await this.docOfThread(thread);
    if (own)
      await this.append(own, thread, { kind: "auto-used", doc: rel, sections: done.used, undo });
    const live = this.live.get(thread);
    if (live) await this.refresh(live.rel, live.docText, thread);
  }

  /**
   * A closed doc's edits from this thread used in its file: each part merged
   * onto its section as the file has it, its History version first. What
   * clashed stays a proposal. Null when nothing was used.
   */
  private async useInFile(
    rel: string,
    thread: string,
  ): Promise<{ before: string; after: string; used: string[][]; kept: string[][] } | null> {
    const full = path.join(this.d.folder, rel);
    const before = await readFile(full, "utf8").catch(() => null);
    if (before === null) return null;
    const first = await this.d.locate(rel, before);
    if (!first) return null;
    const preview = await this.previews.read(first.doc, thread);
    if (!preview || preview.parts.length === 0) return null;
    let text = before;
    const used: string[][] = [];
    const kept: PreviewPart[] = [];
    for (const part of preview.parts) {
      const at = await this.d.locate(rel, text);
      const i = at && part.section ? indexIn(at, part.section) : -1;
      const s = at?.tree.sections[i];
      if (!at || !s || !part.section) {
        kept.push(part);
        continue;
      }
      const made = applyPart(text.slice(s.subtreeRange.from, s.subtreeRange.to), part);
      if (made.kind === "conflict") {
        kept.push(part);
        continue;
      }
      await this.d.applied?.(rel, text, part.section, made.text, thread);
      text = text.slice(0, s.subtreeRange.from) + made.text + text.slice(s.subtreeRange.to);
      used.push(s.path);
    }
    if (used.length === 0) return { before, after: before, used, kept: kept.map((k) => k.path) };
    this.ownWrite(rel, text);
    await writeFileAtomic(full, text);
    await this.previews.write(first.doc, thread, kept, preview.summary);
    this.d.previewsChanged(rel);
    return { before, after: text, used, kept: kept.map((k) => k.path) };
  }

  /**
   * Use all (9.4): the page has used the open doc's edits; here, every other
   * doc's, in its file, doc by doc. One line notes it all, with one Undo.
   */
  async useAll(
    thread: string,
    open: { path: string; before: string; after: string; sections: string[][] } | null,
  ): Promise<{ used: number; kept: string[] }> {
    const own = await this.docOfThread(thread);
    const live = this.live.get(thread);
    // After a restart the thread isn't live: the open page's doc says where it is, or with
    // no page in front, its own doc as saved (its edits to other docs are read from their files).
    const ownRel =
      !live && !open && own ? ((await this.d.relOf?.(own).catch(() => null)) ?? null) : null;
    const from = live
      ? { rel: live.rel, text: live.docText }
      : open
        ? { rel: open.path, text: open.before }
        : ownRel
          ? {
              rel: ownRel,
              text: await readFile(path.join(this.d.folder, ownRel), "utf8").catch(() => ""),
            }
          : null;
    const set = from ? await this.changeSetOf(thread, from.rel, from.text) : [];
    const done: { rel: string; before: string; after: string; sections: string[][] }[] = [];
    const kept: string[] = [];
    if (open && open.before !== open.after)
      done.push({
        rel: open.path,
        before: open.before,
        after: open.after,
        sections: open.sections,
      });
    for (const c of set) {
      if (c.doc === open?.path) continue;
      const r = await this.useInFile(c.doc, thread);
      if (!r) continue;
      if (r.used.length > 0)
        done.push({ rel: c.doc, before: r.before, after: r.after, sections: r.used });
      for (const k of r.kept) kept.push(`${c.doc} › ${k.at(-1) ?? ""}`);
    }
    // What the page couldn't use on the open doc stays a proposal there.
    if (open) {
      const left = set.find((c) => c.doc === open.path);
      for (const p of left?.sections ?? [])
        if (!open.sections.some((x) => x.join("\u0000") === p.join("\u0000")))
          kept.push(`${open.path} › ${p.at(-1) ?? ""}`);
    }
    if (done.length > 0 && own) {
      const undo = `g${randomBytes(6).toString("hex")}`;
      this.groupUndo.set(
        undo,
        done.map((d) => ({ rel: d.rel, before: d.before, after: d.after })),
      );
      await this.append(own, thread, {
        kind: "used-all",
        docs: done.map((d) => ({ doc: d.rel, sections: d.sections })),
        kept,
        undo,
      });
    }
    // The thread shows what's left, so its card goes once everything is used.
    if (open) await this.refresh(open.path, open.after, thread);
    else if (live) await this.refresh(live.rel, live.docText, thread);
    return { used: done.length, kept };
  }

  /**
   * One Undo for a Use all (9.5): each doc goes back by a three-way merge,
   * so typing made since stays. A doc whose text clashes is left, and named.
   * The open doc's text is returned for its page to write; closed docs are
   * written here.
   */
  async undoAll(
    thread: string,
    id: string,
    open: { path: string; text: string } | null,
  ): Promise<
    | { kind: "undone"; left: string[]; page: { path: string; text: string } | null }
    | { kind: "refused"; reason: string }
  > {
    const own = await this.docOfThread(thread);
    const lines = own ? await this.linesOf(own, thread) : [];
    const line = lines.find((l) => l.id === id && l.kind === "used-all");
    const group =
      line?.kind === "used-all" && line.undo ? this.groupUndo.get(line.undo) : undefined;
    if (!line || !group || !own)
      return {
        kind: "refused",
        reason: "Anur restarted since; use each section's History to go back.",
      };
    const left: string[] = [];
    let page: { path: string; text: string } | null = null;
    for (const g of group) {
      const isOpen = open?.path === g.rel;
      const full = path.join(this.d.folder, g.rel);
      const now = isOpen ? open.text : await readFile(full, "utf8").catch(() => null);
      if (now === null) {
        left.push(g.rel);
        continue;
      }
      const back =
        now === g.after ? { text: g.before, conflicts: 0 } : merge3(g.after, now, g.before, "ours");
      if (back.conflicts > 0) {
        left.push(g.rel);
        continue;
      }
      if (isOpen) page = { path: g.rel, text: back.text };
      else {
        this.ownWrite(g.rel, back.text);
        await writeFileAtomic(full, back.text);
      }
    }
    if (line.kind === "used-all" && line.undo) this.groupUndo.delete(line.undo);
    await this.append(own, thread, { kind: "auto-undone", used: id });
    const live = this.live.get(thread);
    if (live) await this.refresh(live.rel, live.docText, thread);
    return { kind: "undone", left, page };
  }

  /** Every doc this thread now proposes edits to, with the sections (9.3). */
  async changeSetOf(
    thread: string,
    rel: string,
    text: string,
  ): Promise<{ doc: string; sections: string[][] }[]> {
    const own = await this.docOfThread(thread);
    const lines = own ? await this.linesOf(own, thread) : [];
    const docs = [
      rel,
      ...new Set(lines.flatMap((l) => (l.kind === "proposed" && l.doc !== rel ? [l.doc] : []))),
    ];
    const out: { doc: string; sections: string[][] }[] = [];
    for (const d of docs) {
      const body =
        d === rel ? text : await readFile(path.join(this.d.folder, d), "utf8").catch(() => null);
      if (body === null) continue;
      const at = await this.d.locate(d, body);
      if (!at) continue;
      const preview = await this.previews.read(at.doc, thread);
      const parts = partsOnDoc(at, preview?.parts ?? []);
      if (parts.length > 0) out.push({ doc: d, sections: parts.map((p) => p.path) });
    }
    return out;
  }

  /** The page used an edit itself, on an open doc: the thread notes it; ⌘Z takes it back there. */
  async noteAutoUsed(rel: string, text: string, thread: string, section: string[]): Promise<void> {
    // Noted in the thread's own doc, as a closed doc's landing is: the open doc may be another.
    const own = (await this.docOfThread(thread)) ?? (await this.d.locate(rel, text))?.doc;
    if (!own) return;
    await this.append(own, thread, {
      kind: "auto-used",
      doc: rel,
      sections: [section],
      undo: null,
    });
    const live = this.live.get(thread);
    await (live ? this.refresh(live.rel, live.docText, thread) : this.refresh(rel, text, thread));
  }

  /** The page took back edits that landed on it by themselves: each such note on those sections reads as taken back. */
  async noteTakenBack(thread: string, doc: string, sections: string[][]): Promise<void> {
    const own = await this.docOfThread(thread);
    if (!own) return;
    const lines = await this.linesOf(own, thread);
    const undone = new Set(lines.flatMap((l) => (l.kind === "auto-undone" ? [l.used] : [])));
    const keys = new Set(sections.map((s) => s.join("\u0000")));
    for (const l of lines)
      if (
        l.kind === "auto-used" &&
        l.undo === null &&
        l.doc === doc &&
        !undone.has(l.id) &&
        l.sections.some((s) => keys.has(s.join("\u0000")))
      )
        await this.append(own, thread, { kind: "auto-undone", used: l.id });
    const live = this.live.get(thread);
    if (live) await this.refresh(live.rel, live.docText, thread);
  }

  /** Undo from an auto-used note: the earlier text, while the file is still as the edit left it. */
  async autoUndoFor(
    thread: string,
    id: string,
  ): Promise<{ kind: "undone" } | { kind: "refused"; reason: string }> {
    const live = this.live.get(thread);
    const own = await this.docOfThread(thread);
    const lines = own ? await this.linesOf(own, thread) : [];
    const line = lines.find((l) => l.id === id && l.kind === "auto-used");
    const u = line?.kind === "auto-used" && line.undo ? this.autoUndo.get(line.undo) : undefined;
    if (!line || !u)
      return {
        kind: "refused",
        reason: "Anur restarted since; use the section's History to go back.",
      };
    const full = path.join(this.d.folder, u.rel);
    const now = await readFile(full, "utf8").catch(() => null);
    if (now !== u.after)
      return {
        kind: "refused",
        reason: `${u.rel} changed again since. Use the section's History to go back.`,
      };
    this.ownWrite(u.rel, u.before);
    await writeFileAtomic(full, u.before);
    if (line.kind === "auto-used" && line.undo) this.autoUndo.delete(line.undo);
    if (own) await this.append(own, thread, { kind: "auto-undone", used: id });
    if (live) await this.refresh(live.rel, live.docText, thread);
    return { kind: "undone" };
  }

  /**
   * anur_links (8.4): where a section's links go, and which sections link to
   * it, across the folder; paths only, never text. Broken links are marked.
   */
  private async linksTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live) return { error: "This thread isn't open in Anur right now." };
    const a = (args ?? {}) as { section?: unknown; doc?: unknown };
    const rel =
      typeof a.doc === "string" && a.doc.trim() ? a.doc.trim().replace(/^\.?\//, "") : live.rel;
    const text =
      rel === live.rel
        ? live.docText
        : await readFile(path.join(this.d.folder, rel), "utf8").catch(() => null);
    if (text === null || !/\.md$/i.test(rel))
      return { error: `There's no doc ${rel} in this folder.` };
    let own = 0;
    if (!(typeof a.section === "string" && a.section.trim())) {
      // This thread's own section.
      const at = await this.d.locate(live.rel, live.docText);
      const start = (await this.linesOf(live.doc, thread)).find((l) => l.kind === "thread");
      own = Math.max(0, at && start?.kind === "thread" ? indexIn(at, start.section) : 0);
    }
    return this.linksReport(rel, text, typeof a.section === "string" ? a.section : null, own);
  }

  /**
   * anur_set_mark from a thread's agent: sections' status, owner or priority.
   * A doc in the folder is marked now; one the agent is making this turn, held
   * only in its working copy, is marked as it lands when the turn ends.
   */
  private async markTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live) return { error: "This thread isn't open in Anur right now." };
    const a = (args ?? {}) as Record<string, unknown>;
    const marks = marksFrom(a);
    if ("error" in marks) return marks;
    const doc = await this.docFor(thread, live, a.doc);
    if ("error" in doc) return doc;
    const { rel, text } = doc;
    const copy = live.turn
      ? await readFile(path.join(this.copiesOf(thread), rel), "utf8").catch(() => null)
      : null;
    if (text === null) {
      if (copy === null) return { error: `There's no doc ${rel} in this folder.` };
      this.hold(rel, marks);
      return {
        text: `${rel} is new, so its marks are set when it lands in the folder, as this reply ends.`,
      };
    }
    const why: (string | null)[] = [];
    const found = await this.marksOf(rel, text, marks, why);
    // Boxes this reply's edit adds aren't in the doc until the edit lands.
    const added = copy ? buildSectionTree(copy, { fileName: path.basename(rel) }).sections : [];
    const inEdit = marks.filter(
      (m, i) => !found[i] && !why[i] && Threads.findIn(added, m.section) > 0,
    );
    // Status, priority, color or a due date on a box the edit adds goes into the edit itself, so
    // the box lands with it: held till later, it changed the line the waiting edit adds, and Keep
    // failed (2026-12-11). An owner or an issue is resolved first, so it waits for the box.
    const written = copy !== null ? await this.markCopy(thread, rel, copy, inEdit) : [];
    const held = inEdit.filter((m) => !written.includes(m));
    this.hold(rel, held);
    const rest = marks.flatMap((m, i) =>
      held.includes(m) ? [] : [{ m, at: found[i] ?? null, why: why[i] ?? null }],
    );
    const r = markedReport(
      rel,
      rest.map((x) => x.m),
      rest.map((x) => x.at),
      rest.map((x) => x.why),
    );
    if (r.done)
      this.d.marksChanged?.(
        rel,
        marks.some((m) => m.owner),
      );
    const later = [
      written.length
        ? `${written.map((m) => `"${m.section}"`).join(", ")} ${written.length === 1 ? "is a box" : "are boxes"} your edit adds: the marks are written into your edit, and land with it.`
        : "",
      held.length
        ? `${held.map((m) => `"${m.section}"`).join(", ")} ${held.length === 1 ? "is a box" : "are boxes"} your edit adds, so ${held.length === 1 ? "its" : "their"} marks are set when the edit lands in the doc.`
        : "",
    ]
      .filter(Boolean)
      .join(" ");
    const said = [r.done, later, r.missing].filter(Boolean).join(" ");
    return r.done || later ? { text: said } : { error: r.missing };
  }

  /**
   * Marks on boxes only the agent's working copy has, written into their headings there:
   * status, priority, color and due date. Those with an owner or an issue are left out.
   */
  private async markCopy(
    thread: string,
    rel: string,
    copy: string,
    marks: AgentMark[],
  ): Promise<AgentMark[]> {
    let text = copy;
    const done: AgentMark[] = [];
    for (const m of marks) {
      if (m.owner || m.issue) continue;
      const tree = buildSectionTree(text, { fileName: path.basename(rel) });
      const i = Threads.findIn(tree.sections, m.section);
      const node = i > 0 ? tree.sections[i] : undefined;
      if (!node) continue;
      const patch: MarksPatch = {
        ...(m.status !== undefined ? { status: m.status } : {}),
        ...(m.priority !== undefined ? { priority: m.priority } : {}),
        ...(m.color !== undefined ? { color: m.color } : {}),
        ...(m.due !== undefined ? { due: m.due } : {}),
      };
      const edit = marksEdit(text, node, patch);
      if (edit) text = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
      done.push(m);
    }
    if (text !== copy) await writeFile(path.join(this.copiesOf(thread), rel), text);
    return done;
  }

  /** Marks to set once their boxes land. */
  private hold(rel: string, marks: AgentMark[]): void {
    if (marks.length) this.heldMarks.set(rel, [...(this.heldMarks.get(rel) ?? []), ...marks]);
  }

  /**
   * The doc a thread's tool names: a path in the folder or in its working
   * copies, a full path, or a name without .md; its own doc when none. Its
   * text as the folder has it (its own doc as the page has it), or null when
   * it's only in the working copies.
   */
  private async docFor(
    thread: string,
    live: Live,
    named: unknown,
  ): Promise<{ rel: string; text: string | null } | { error: string }> {
    const given = typeof named === "string" && named.trim() ? named.trim() : live.rel;
    let rel = given;
    for (const base of [this.copiesOf(thread), this.d.folder])
      if (path.isAbsolute(rel) && rel.startsWith(base + path.sep)) rel = path.relative(base, rel);
    rel = rel.replace(/^\.?\//, "");
    if (!/\.md$/i.test(rel)) rel += ".md";
    if (path.isAbsolute(rel) || rel.split("/").some((p) => p === ".." || p.startsWith(".")))
      return { error: `${given} isn't a doc in this folder.` };
    const text =
      rel === live.rel
        ? live.docText
        : await readFile(path.join(this.d.folder, rel), "utf8").catch(() => null);
    return { rel, text };
  }

  /** anur_outline from a thread's agent: a doc's headings, with each one's owner, status and priority. */
  private async outlineTool(thread: string, args: unknown): Promise<ToolAnswer> {
    const live = this.live.get(thread);
    if (!live) return { error: "This thread isn't open in Anur right now." };
    const doc = await this.docFor(thread, live, (args as { doc?: unknown } | null)?.doc);
    if ("error" in doc) return doc;
    if (doc.text === null)
      return {
        error: `${doc.rel} isn't in the folder yet: a doc you make lands as this reply ends.`,
      };
    const out = await this.outlineOf(doc.rel, doc.text);
    return out ? { text: out } : { error: `${doc.rel} couldn't be read as sections.` };
  }

  /**
   * Held marks whose boxes have landed, set now; the rest stay held. One doc
   * with its text as the page or the file has it, or every doc held, as the
   * folder has it.
   */
  private async setHeldMarks(only?: string, text?: string): Promise<void> {
    for (const rel of only === undefined ? [...this.heldMarks.keys()] : [only]) {
      const marks = this.heldMarks.get(rel);
      if (!marks) continue;
      this.heldMarks.delete(rel);
      try {
        const page = [...this.live.values()].find((l) => l.rel === rel)?.docText;
        const body =
          text ?? page ?? (await readFile(path.join(this.d.folder, rel), "utf8").catch(() => null));
        const found = body === null ? marks.map(() => null) : await this.marksOf(rel, body, marks);
        this.hold(
          rel,
          marks.filter((_, i) => !found[i]),
        );
        if (found.some(Boolean))
          this.d.marksChanged?.(
            rel,
            marks.some((m, i) => found[i] && m.owner),
          );
      } catch (e: unknown) {
        this.hold(rel, marks);
        console.error(`Anur couldn't set the marks on ${rel}:`, e);
      }
    }
  }

  /** anur_search_sections (12.6), for a thread or a terminal: sections with every word. */
  /** The folder's other notes, nearest first, for a thread's bundle. */
  private notesBeside(rel: string): string[] {
    const folder = this.d.folderState?.() ?? null;
    if (!folder || isVirtualDoc(rel)) return [];
    return notesNearest(rel, folder.docs, (d) => folder.times[d]?.[0] ?? 0);
  }

  async searchSectionsReport(words: string): Promise<ToolAnswer> {
    const folder = this.d.folderState?.() ?? null;
    if (!folder) return { error: "Anur has no window open on this folder." };
    const found = await searchSections(folder, words);
    const skip = found.hits.map((h) => sectionKey(h.doc, h.path));
    const close = (await this.d.meaning?.(words, skip, MEANING_MAX)) ?? [];
    return { text: sectionHitsText(words, found, close) };
  }

  /** A section's links in and out as text, for `anur_links` in a thread or a terminal. */
  async linksReport(
    rel: string,
    text: string,
    section: string | null,
    fallback = 0,
  ): Promise<ToolAnswer> {
    if (this.d.features?.().links === false)
      return { text: "Links as context is off in Anur's settings, so Anur isn't following links." };
    const tree = buildSectionTree(text, { fileName: path.basename(rel) });
    let index: number | null = fallback;
    if (section?.trim()) {
      index = resolveHeading(tree.sections, section.split(/\s*>\s*/).join("#"));
      if (index === null) return { error: `No section "${section}" in ${rel}.` };
    }
    const node = tree.sections[index];
    if (!node) return { error: "That section is gone." };
    const { out, into } = await this.linksAround(rel, text, node.path);
    const where = (doc: string, p: readonly string[]) =>
      p.length > 1 ? `${doc} › ${p.slice(1).join(" › ")}` : doc;
    const lines = [
      `Links from ${where(rel, node.path)} and its subsections:`,
      ...(out.length === 0
        ? ["- none"]
        : out.map((l) =>
            l.doc === null
              ? `- [[${l.written}]]: broken, no such doc`
              : `- ${l.doc}${l.heading ? ` › ${l.heading.split("#").join(" › ")}` : ""}${l.embed ? " (embedded)" : ""}`,
          )),
      "",
      `Links to it from elsewhere:`,
      ...(into.length === 0 ? ["- none"] : into.map((l) => `- ${where(l.from.doc, l.from.path)}`)),
    ];
    return { text: lines.join("\n") };
  }

  /** One of Anur's MCP tools, called by this thread's agent. */
  private async tool(thread: string, tool: string, args: unknown): Promise<ToolAnswer> {
    if (tool === "anur_offer_options") return this.offerOptions(thread, args);
    if (tool === "anur_propose_action") return this.proposeAction(thread, args);
    if (tool === "anur_run_action") return this.runActionTool(args);
    if (tool === WEB_OPEN_TOOL.name) return this.webOpenTool(thread, args);
    if (tool === WEB_READ_TOOL.name)
      return this.d.readWeb?.(thread, args) ?? { error: "Anur can't read pages here." };
    if (tool === WEB_ACT_TOOL.name)
      return this.d.actWeb?.(thread, args) ?? { error: "Anur can't use pages here." };
    if (tool === "anur_list_inputs") return this.listInputsTool(thread);
    if (tool === "anur_name_thread") return this.nameThreadTool(thread, args);
    if (tool === "anur_remove_doc") return this.removeDocTool(thread, args);
    if (tool === "anur_plugin_action") return this.pluginActionTool(args);
    if (tool === "anur_report_check") return this.reportCheckTool(thread, args);
    if (tool === "anur_report_run") return this.reportRunTool(thread, args);
    if (tool === "anur_read_input") return this.readInputTool(thread, args);
    if (tool === "anur_set_mark") return this.markTool(thread, args);
    if (tool === "anur_outline") return this.outlineTool(thread, args);
    if (tool === "anur_links") return this.linksTool(thread, args);
    if (tool === "anur_propose_finding") return this.proposeFindingTool(thread, args);
    if (tool === "anur_note_decision") return this.noteDecisionTool(thread, args);
    if (tool === "anur_search_sections") {
      const words = (args as { words?: unknown } | null)?.words;
      return typeof words === "string" && words.trim()
        ? this.searchSectionsReport(words.trim())
        : { error: "Say which words to look for." };
    }
    if (tool !== "anur_read_section") return { error: `Anur has no tool ${tool}.` };
    const a = (args ?? {}) as { section?: unknown; doc?: unknown; more?: unknown };
    if (typeof a.section !== "string" || !a.section.trim())
      return { error: "Say which section, by its heading." };
    const more = Array.isArray(a.more)
      ? a.more.filter((m): m is string => typeof m === "string" && m.trim() !== "").slice(0, 9)
      : [];
    const live = this.live.get(thread);
    if (!live) return { error: "This thread isn't open in Anur right now." };
    const rel =
      typeof a.doc === "string" && a.doc.trim() ? a.doc.trim().replace(/^\.?\//, "") : live.rel;
    const full = path.resolve(this.d.folder, rel);
    if (
      !full.startsWith(this.d.folder + path.sep) ||
      !/\.md$/i.test(rel) ||
      rel.split("/").some((p) => p.startsWith("."))
    )
      return { error: `${rel} isn't a doc in this folder.` };
    // The working copy while one exists, so the agent's own edits show; else the decided text.
    const copy = await readFile(path.join(this.copiesOf(thread), rel), "utf8").catch(() => null);
    const text =
      copy ?? (rel === live.rel ? live.docText : await readFile(full, "utf8").catch(() => null));
    if (text === null) return { error: `There's no ${rel} in this folder.` };
    return readSections(text, rel, [a.section, ...more], copy !== null);
  }

  // ---- Closing, deleting and orphans (group 11) ----

  /** Close or reopen a thread (11.3): a closed one is hidden, never deleted by this. */
  async setClosed(
    rel: string,
    text: string | undefined,
    thread: string,
    closed: boolean,
  ): Promise<boolean> {
    const own = await this.docOfThread(thread);
    if (!own) return false;
    await this.append(own, thread, { kind: "state", state: closed ? "closed" : "open" });
    const live = this.live.get(thread);
    await this.refresh(live?.rel ?? rel, live?.docText ?? text, thread);
    return true;
  }

  /** Delete a thread (11.3): its lines from every device, its previews and its working copies. */
  async deleteThread(
    thread: string,
  ): Promise<{ kind: "ok" } | { kind: "refused"; reason: string }> {
    if (this.live.get(thread)?.turn) return { kind: "refused", reason: "Stop the chat first." };
    const own = await this.docOfThread(thread);
    if (!own) return { kind: "refused", reason: "That chat is gone already." };
    const owner = await this.ownerOf(own, thread);
    if (owner) return { kind: "refused", reason: `Only ${owner} can delete this chat.` };
    await this.forgetThread(own, thread);
    return { kind: "ok" };
  }

  private async forgetThread(doc: DocId, thread: string): Promise<void> {
    const live = this.live.get(thread);
    if (live) {
      live.watching?.stop();
      this.d.hub.drop(thread);
      this.live.delete(thread);
    }
    const dir = this.threadDir(doc, thread);
    for (const [file, w] of this.writers) {
      if (!file.startsWith(dir + path.sep)) continue;
      this.writers.delete(file);
      await (await w).close().catch(() => undefined);
    }
    await rm(dir, { recursive: true, force: true });
    await rm(this.copiesOf(thread), { recursive: true, force: true });
    await rm(this.startsOf(thread), { recursive: true, force: true });
    for (const root of [this.anurOf(doc), this.privateOf(this.anurOf(doc))]) {
      const previews = path.join(root, anurPaths.doc(doc), "previews");
      for (const dev of await readdir(previews).catch(() => [] as string[]))
        await rm(path.join(previews, dev, `${previewIdOf(thread)}.json`), { force: true });
    }
  }

  /** Each thread's section, as the ID it stands for now, for the orphaned list (11.1). */
  async sectionsOfThreads(
    rel: string,
    text: string,
  ): Promise<{ thread: string; section: SectionId; title: string; closed: boolean }[]> {
    const at = await this.d.locate(rel, text);
    if (!at) return [];
    const names = await this.threadNames(at.doc);
    const out = await Promise.all(
      names.map(async (thread) => {
        const lines = await this.linesOf(at.doc, thread);
        const start = lines.find((l) => l.kind === "thread");
        if (start?.kind !== "thread") return null;
        const title = lines.findLast((l) => l.kind === "renamed")?.title ?? start.title;
        const closed = lines.findLast((l) => l.kind === "state")?.state === "closed";
        return { thread, section: canonIn(at, start.section), title, closed };
      }),
    );
    return out.filter((x) => x !== null);
  }

  /**
   * Delete what an orphan holds here (11.2): the threads on it and their
   * previews, and inputs added to it, which are marked removed.
   */
  async forgetSection(rel: string, text: string, section: SectionId): Promise<void> {
    const at = await this.d.locate(rel, text);
    if (!at) return;
    for (const t of await this.sectionsOfThreads(rel, text))
      if (t.section === section) await this.forgetThread(at.doc, t.thread);
    const removed = new Set<string>();
    const lines = await this.sectionInputLines(at.doc);
    for (const l of lines) if (l.kind === "input-removed") removed.add(l.input);
    for (const l of lines)
      if (l.kind === "added-input" && canonIn(at, l.section) === section && !removed.has(l.id))
        await this.appendTo(path.join(this.sectionInputsDir(at.doc), `${this.d.device}.jsonl`), {
          kind: "input-removed",
          input: l.id,
        });
  }

  /** Close every file this folder's threads write. */
  async close(): Promise<void> {
    this.closed = true;
    if (this.spare) this.d.hub.send({ type: "close", thread: this.spare.thread });
    this.spare = null;
    for (const w of this.writers.values()) await (await w).close().catch(() => undefined);
    this.writers.clear();
    for (const [thread, live] of this.live) {
      live.watching?.stop();
      this.d.hub.drop(thread);
    }
    for (const token of this.tokens.values()) this.d.mcp?.socket.revoke(token);
    this.turnWatch.close();
    this.tokens.clear();
  }
}

/** A doc with nothing but properties and headings: a new map, or one from a template. */
export function isNewMap(text: string): boolean {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, "");
  return body.split("\n").every((l) => l.trim() === "" || /^#{1,6}\s/.test(l));
}

type OptionsDraft = Extract<KnownThreadLine, { kind: "options" }>;

const optionId = () => `o${randomBytes(5).toString("hex")}`;

/** An options call's `heading`, as a subsection name; null without one. */
function headingOf(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim()
    ? raw
        .trim()
        .replace(/^#+\s*/, "")
        .replace(/\s+/g, " ")
        .slice(0, 80)
    : null;
}
