import { z } from "zod";
import {
  ColumnWidths,
  DueDate,
  IssueUrl,
  PersonIcon,
  PreviewPart,
  SectionColor,
  SectionPriority,
  SectionStatus,
  TABLE_KEY_MAX,
} from "@anur/core";
import { USAGE_EVENT_NAMES } from "@anur/services/usage-events";
import { AGENT_IDS } from "./agents.ts";

const AgentIdSchema = z.enum(AGENT_IDS);
const OpenLinksIn = z.enum(["browser", "anur"]);
/** A site signed in to in an Anur tab: its domain and when it was last opened. */
const WebSite = z.object({ site: z.string(), at: z.number() });
/** Chrome's profiles, with whether Anur may read them: macOS blocks it until the folder is opened. */
const ChromeProfiles = z.object({
  access: z.enum(["ok", "blocked", "missing"]),
  profiles: z.array(z.object({ dir: z.string(), name: z.string() })),
});

/** An agent in Settings → Agents: switched on or not, and whether it can run here. */
export const AgentRow = z.object({
  id: AgentIdSchema,
  name: z.string(),
  on: z.boolean(),
  /** Installed, and new enough; false shows `fix` and the switch can't turn on. */
  ready: z.boolean(),
  version: z.string().nullable(),
  /** What to do so it can run, such as "Run kiro-cli update", or what is missing. */
  fix: z.string().nullable(),
  /** The page that installs it, when it isn't on this computer: offered in place of its switch. */
  install: z.string().nullable(),
  /** The one line that installs it, pasted into PowerShell: shown with a Copy button on Windows. */
  command: z.string().nullable().optional(),
  /** Coming to Anur, not yet able to run threads. */
  soon: z.boolean(),
});
export type AgentRow = z.infer<typeof AgentRow>;
import { INSERT_IDS } from "./insert-items.ts";
import { VOICE_STYLE_MAX } from "./voice-ask.ts";
/** A file Anur kept, to attach like one the person picked. */
const Saved = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("saved"), path: z.string() }),
  z.object({ kind: z.literal("failed"), reason: z.string() }),
]);

/**
 * Every message between the renderer and main, with its schema
 * (Architecture, "Processes"). Main checks each request against its schema
 * and the window that sent it before doing anything; the renderer can only
 * call channels listed here, and only hear events listed here.
 */

export const FolderState = z.object({
  name: z.string(),
  /** The folder's real path on this machine. */
  path: z.string(),
  mode: z.enum(["writable", "read-only"]),
  /** Why the folder is read-only; null when it is writable. */
  reason: z.string().nullable(),
  /** Its Markdown files, relative paths with forward slashes, sorted. */
  docs: z.array(z.string()),
  /** Folders holding docs at any depth, and empty ones; relative, sorted. */
  folders: z.array(z.string()),
  /** Every other file shown beside docs, all but code (`CODE_EXTS`): images, PDFs, decks… */
  files: z.array(z.string()),
  /** Each doc and file's last change and creation times, in ms, for sorting. */
  times: z.record(z.string(), z.tuple([z.number(), z.number()])),
  /** True when the folder had more files than Anur lists. */
  truncated: z.boolean(),
  /** The sync service that keeps the folder, if any. */
  cloud: z.enum(["icloud", "dropbox", "onedrive", "google-drive", "cloud"]).nullable(),
  /** A git repo inside a synced folder: sync is a known cause of git lock-file failures. */
  gitInCloud: z.boolean(),
  /** Docs whose bytes are still in iCloud; Anur fetches them before reading. */
  offloaded: z.array(z.string()),
  /** Sync conflict copies, each offered as a merge into its original. */
  conflicts: z.array(
    z.object({ original: z.string(), copy: z.string(), service: z.enum(["icloud", "dropbox"]) }),
  ),
  /** The welcome doc Anur just wrote into this new, empty space, to open first on its map. */
  welcome: z.string().optional(),
});
export type FolderState = z.infer<typeof FolderState>;

/** Docs that moved, each from its old path to its new one. */
const Moves = z
  .array(z.object({ from: z.string().max(1024), to: z.string().max(1024) }))
  .max(20_000);

/** An item in a native menu: a choice, a line, or a submenu of more. */
export type MenuEntry =
  | {
      id: string;
      label: string;
      enabled?: boolean | undefined;
      checked?: boolean | undefined;
      /** The key that does the same, shown beside it (an Electron accelerator). */
      key?: string | undefined;
    }
  | { separator: true }
  | { label: string; submenu: MenuEntry[] };
/** One of the five statuses a tracker's states are read as. */
const TrackerStatus = z.enum(["pending", "in_progress", "done", "blocked", "cancelled"]);
/** An issue as its tracker's plugin read it (core's `TrackerIssue`). */
const TrackerIssue = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  state: z.string(),
  status: TrackerStatus,
  assignee: z.string().nullable(),
  updatedAt: z.string(),
});
/** A task tracker that's on for the folder: its plugin, its name and mark, and its sign-in. */
const TrackerView = z.object({
  plugin: z.string(),
  name: z.string(),
  icon: z.string(),
  /** What it calls the place a new issue goes: "team". */
  place: z.string(),
  /** Whether its plugin can sign in at all. */
  ready: z.boolean(),
  connected: z.boolean(),
  places: z.array(z.object({ id: z.string(), key: z.string(), name: z.string() })),
  /** The space's place for new issues (a Linear team), who picked it; null until picked. */
  home: z.object({ id: z.string(), name: z.string(), by: z.string() }).nullable(),
  /** How many headings in the space link to its issues. */
  linked: z.number(),
  /** Whether an issue that exists can be found to link. */
  search: z.boolean(),
});
const PluginId = z.string().regex(/^[a-z][a-z0-9-]{1,40}$/);

export const MenuEntry: z.ZodType<MenuEntry, MenuEntry> = z.lazy(() =>
  z.union([
    z.object({
      id: z.string().max(1024),
      label: z.string().max(200),
      enabled: z.boolean().optional(),
      checked: z.boolean().optional(),
      key: z.string().max(40).optional(),
    }),
    z.object({ separator: z.literal(true) }),
    z.object({ label: z.string().max(200), submenu: z.array(MenuEntry).max(300) }),
  ]),
);

/** Whether threads can run, and why not (Architecture, "When the agent is not connected"). */
/** A task's change report (group 21), as `@anur/system` writes it. */
export const TaskReportView = z.object({
  id: z.string(),
  session: z.string(),
  prompt: z.string(),
  startedAt: z.string(),
  endedAt: z.string(),
  repos: z.array(
    z.object({ dir: z.string(), from: z.string().nullable(), to: z.string().nullable() }),
  ),
  lines: z.array(
    z.object({
      category: z.enum(["data", "auth", "calls", "ui", "other"]),
      repo: z.string(),
      part: z.string().nullable(),
      file: z.string(),
      line: z.number().nullable(),
      text: z.string(),
      how: z.enum(["added", "changed", "deleted"]),
      calls: z.array(z.string()).optional(),
    }),
  ),
  choices: z.array(z.string()),
  /** Decisions the change goes against (24.1); absent until checked. */
  against: z
    .array(
      z.object({
        target: z.string(),
        decision: z.string(),
        who: z.string().nullable(),
        at: z.string(),
        why: z.string(),
        confidence: z.number(),
        file: z.string().nullable(),
        line: z.number().nullable(),
        status: z.enum(["asserted", "asked", "confirmed", "dismissed"]),
      }),
    )
    .optional(),
});

export const AgentStatus = z.object({
  /** Which agent this is about. */
  id: AgentIdSchema,
  /** null until Anur has tried to connect. */
  connected: z.boolean().nullable(),
  reason: z.string().nullable(),
  agent: z.object({ agent: z.string(), adapter: z.string() }).nullable(),
});
export type AgentStatus = z.infer<typeof AgentStatus>;

/** Whether an agent is signed in, the sign-ins it offers, and one under way (3.16). */
export const AgentSignIn = z.object({
  agent: AgentIdSchema,
  auth: z.object({
    state: z.enum(["authenticated", "unauthenticated", "unknown"]),
    account: z.string().nullable(),
    methods: z.array(
      z.object({ id: z.string(), name: z.string(), description: z.string().nullable() }),
    ),
  }),
  signIn: z
    .object({
      phase: z.enum(["waiting", "failed"]),
      url: z.string().nullable(),
      message: z.string().nullable(),
    })
    .nullable(),
});
export type AgentSignIn = z.infer<typeof AgentSignIn>;

/** One item in a thread, as the Think panel shows it. */
export const ThreadItem = z.discriminatedUnion("kind", [
  /** A file or folder the person attached to their next message (10.4). */
  z.object({ kind: z.literal("attached"), source: z.string(), label: z.string() }),
  z.object({
    kind: z.literal("message"),
    turn: z.string(),
    role: z.enum(["person", "agent"]),
    text: z.string(),
    /** Who wrote a person's message, when it isn't the one reading. */
    by: z.string().nullable().optional(),
    /** When it was written, shown on hover under a person's message. */
    at: z.string().optional(),
  }),
  z.object({
    kind: z.literal("tool"),
    turn: z.string(),
    toolUse: z.string(),
    title: z.string(),
    status: z.string(),
  }),
  z.object({ kind: z.literal("error"), turn: z.string(), text: z.string() }),
  /** Options the agent offered for the section; `used` is the one picked, if any. */
  z.object({
    kind: z.literal("options"),
    turn: z.string(),
    options: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        text: z.string(),
        why: z.string().optional(),
        /** A task, not an idea (31.12): kept with ◌. */
        task: z.boolean().optional(),
      }),
    ),
    used: z.string().nullable(),
    /** The options the person chose to explore before picking. */
    explored: z.array(z.string()),
    /** The explored option these are narrower choices within; null for a first set. */
    within: z.string().nullable(),
    /** The decision these choose between, as a subsection's name; null when it's the section itself. */
    heading: z.string().nullable(),
    /** Parts that can all belong: each is added on its own, and \`used\` stays null. */
    several: z.boolean(),
    /** The box these are for, by its path, when it isn't the chat's own: drawn and kept there. */
    box: z.array(z.string()).optional(),
    /** Every option put into the doc from this set. */
    added: z.array(z.string()),
    /** Parts the person skipped: folded away, each with Undo. */
    skipped: z.array(z.string()),
    /** When each option was last kept or dropped, and by whom (null: this person), for the fold's card (31.2). */
    decided: z
      .record(z.string(), z.object({ at: z.string(), by: z.string().nullable() }))
      .optional(),
    /** Still being written: more may come, and the box keeps spinning till the call lands. */
    drafting: z.boolean().optional(),
    /** Tasks the person asked for, not yet put in the doc: the page adds them at once (2026-12-11). */
    lands: z.boolean().optional(),
  }),
  /** An action the agent proposed and didn't run (Mock 10): ▶ Run starts it. */
  z.object({
    kind: z.literal("proposed-action"),
    id: z.string(),
    title: z.string(),
    what: z.string(),
    /** The section it acts on; null for the thread's own. */
    path: z.array(z.string()).nullable(),
    /** The Build thread that ran it, once run. */
    run: z.string().nullable(),
    /** The service the agent said will do it ("gmail"), so its mark shows before it runs. */
    service: z.string().nullable().optional(),
    /** The person skipped it: off the map, and not run with the rest. */
    skipped: z.boolean().optional(),
  }),
  /** A check of the section (15.5): each claim, its verdict and source. */
  z.object({
    kind: z.literal("check"),
    turn: z.string(),
    claims: z.array(
      z.object({
        claim: z.string(),
        verdict: z.enum(["holds", "wrong", "unsupported", "missing"]),
        source: z.string(),
        note: z.string(),
        about: z.enum(["fact", "wording"]).optional(),
      }),
    ),
    corrected: z.boolean(),
  }),
  /** A doc the agent made (15.6), kept in the folder; `undoable` while Undo can remove it. */
  z.object({
    kind: z.literal("created"),
    id: z.string(),
    doc: z.string(),
    undoable: z.boolean(),
    /** Taken back with Undo; `undoable` alone is false too after a restart. */
    undone: z.boolean().optional(),
  }),
  /** Use all (9.4): edits used across docs at once; `undoable` while one Undo can take them back. */
  z.object({
    kind: z.literal("used-all"),
    id: z.string(),
    docs: z.array(z.object({ doc: z.string(), sections: z.array(z.array(z.string())) })),
    kept: z.array(z.string()),
    undoable: z.boolean(),
    undone: z.boolean(),
  }),
  /** A finding (16.1): proposed by the agent, then kept or dropped by a person. */
  z.object({
    kind: z.literal("finding"),
    id: z.string(),
    claim: z.string(),
    source: z.string().nullable(),
    status: z.enum(["proposed", "kept", "dropped"]),
    /** How far it reaches (18.3). */
    scope: z.enum(["section", "doc", "folder", "everywhere"]).optional(),
    /** A person's decision, not a source's finding: their words, who (null for you), and so on. */
    by: z.literal("person").optional(),
    quote: z.string().nullable().optional(),
    instead: z.string().nullable().optional(),
    until: z.string().nullable().optional(),
    who: z.string().nullable().optional(),
    /** It settled by itself; the card offers Undo. */
    auto: z.boolean().optional(),
    /** A rule for how its person's agent works: theirs alone, never the team's (2026-12-11). */
    personal: z.boolean().optional(),
    /** Said in a private chat: only this person sees it once kept. */
    private: z.boolean().optional(),
  }),
  /** An edit this thread proposed to another doc: shown on that doc's page. */
  z.object({
    kind: z.literal("proposed"),
    doc: z.string(),
    sections: z.array(z.array(z.string())),
  }),
  /** A page the thread took out of the folder (30.43): removed by its agent, or skipped as stale. */
  z.object({
    kind: z.literal("page-gone"),
    id: z.string(),
    doc: z.string(),
    why: z.enum(["removed", "skipped"]),
    /** Brought back by the person since. */
    back: z.boolean(),
  }),
  /** An edit used as it landed (the setting); `undoable` while its Undo can still restore it. */
  z.object({
    kind: z.literal("auto-used"),
    id: z.string(),
    doc: z.string(),
    sections: z.array(z.array(z.string())),
    undoable: z.boolean(),
    undone: z.boolean(),
  }),
]);
export type ThreadItem = z.infer<typeof ThreadItem>;

/** A choice the agent offers for a thread's session: its mode or its model (3.5). */
export const SessionOption = z.object({
  id: z.string(),
  name: z.string(),
  current: z.string(),
  choices: z.array(
    z.object({ value: z.string(), name: z.string(), description: z.string().nullable() }),
  ),
});
export type SessionOption = z.infer<typeof SessionOption>;

/** A command or skill an agent offers (core's `AgentCommand`). */
export const AgentCommandSchema = z.object({
  name: z.string(),
  invoke: z.string(),
  description: z.string().nullable(),
  hint: z.string().nullable(),
  kind: z.enum(["command", "skill", "agent"]).nullable(),
  from: z.string().nullable(),
});

/** A skill an agent has, as Settings → Agents lists it. */
export const AgentSkill = z.object({
  name: z.string(),
  description: z.string().nullable(),
  /** Where it's from, for a person: "Yours", "Project", "claude.ai"; null where no one says. */
  from: z.string().nullable(),
  /** What removing it does: its folder goes to the Trash, or only a link to it; null when it isn't the person's to remove here. */
  remove: z.enum(["trash", "link"]).nullable(),
});
export type AgentSkill = z.infer<typeof AgentSkill>;

/** A thread on one section: what it is about, what it read, and what was said. */
/** A pen stroke on the map: points relative to the box it's anchored to. */
export const InkStrokeSchema = z.object({
  id: z.string().max(64),
  anchor: z.string().max(200).nullable(),
  pts: z.array(z.tuple([z.number(), z.number()])).max(5000),
  color: z.string().max(32),
});
export type InkStroke = z.infer<typeof InkStrokeSchema>;

export const ThreadView = z.object({
  id: z.string(),
  /** The section's ID, and its heading path now; null when its section is gone. */
  section: z.string(),
  path: z.array(z.string()).nullable(),
  title: z.string(),
  closed: z.boolean(),
  busy: z.boolean(),
  /** When anything last happened in it, and the start of its last reply, for the list. */
  lastAt: z.string().nullable().optional(),
  lastReply: z.string().nullable().optional(),
  /** For a branch (10.5): the thread it came from, and that thread's name. */
  branchedFrom: z
    .object({
      thread: z.string(),
      title: z.string(),
      /** The parent's item it branched after; its chat up to there shows above the branch's own. */
      upTo: z.number().optional(),
    })
    .nullable()
    .optional(),
  /** Every edit this thread proposes now, by doc and section (9.3). */
  changeSet: z
    .array(z.object({ doc: z.string(), sections: z.array(z.array(z.string())) }))
    .optional(),
  /** When the running turn started (ms since epoch); null while idle. */
  busySince: z.number().nullable().optional(),
  /** What the agent reads in this thread: the bundle's parts, as the reads line lists them. */
  reads: z.array(z.object({ label: z.string(), detail: z.string() })),
  items: z.array(ThreadItem),
  /** The session's mode and model, once a session is open on this device. */
  options: z.array(SessionOption),
  /** The agent the thread runs on: its last session's, or the one picked for its next turn. */
  /**
   * Tokens from the agent's usage reports (4.10): all the thread has used,
   * and how big its context was on the last turn; null before any report.
   */
  tokens: z
    .object({
      used: z.int().nonnegative(),
      /** Of `used`, what was read back from the prompt cache, at a fraction of the price. */
      cached: z.int().nonnegative().optional(),
      context: z.int().nonnegative(),
      /** The context after the first turn: the meter counts growth from here (4.9). */
      first: z.int().nonnegative(),
      /** The model's window, as the agent reported it; null when it never did. */
      window: z.int().positive().nullable(),
    })
    .nullable(),
  /** An action thread (group 15), or null for thinking. */
  purpose: z.enum(["build", "check"]).nullable(),
  /** The option this thread explores: another thread's, which it hangs off on the map. */
  explores: z.object({ thread: z.string(), option: z.string() }).nullable().optional(),
  /** A /plan thread (31.7): its options are tasks, drawn with ◌ and their tool, kept with ◌. */
  plans: z.boolean().optional(),
  /**
   * An action's state on the map (Mock 10), for a Build or Check: running,
   * waiting on the person (with the prompt to answer), or how it ended.
   */
  action: z
    .object({
      state: z.enum(["running", "needs", "done", "failed", "stopped"]),
      detail: z.string(),
      /** The plan or question waiting on the person, and the option that approves it. */
      ask: z.object({ request: z.string(), option: z.string() }).nullable(),
      /** How its last run ended, as its agent reported it (31.6, 31.16); none before it reports. */
      outcome: z
        .object({
          kind: z.enum(["done", "partial", "needs_you", "nothing", "blocked"]),
          note: z.string(),
          /** What is ready to go out and waits for Send. */
          send: z.string().nullable(),
          /** What the run made, as its report names it (38.12). */
          made: z.array(z.string()).optional(),
        })
        .nullable()
        .optional(),
      /** A usage limit stopped it (38.25): when it resets (ISO), or null when unknown. */
      limit: z.object({ resets: z.string().nullable() }).optional(),
    })
    .nullable()
    .optional(),
  /** Who started it, when it isn't the one reading; null for their own. */
  by: z.string().nullable().optional(),
  /** Kept on this Mac only, out of the folder: no one else sees it. */
  private: z.boolean().optional(),
  /** Started locked (a website's chat, or anything else that may hold the person's own data): private for good. */
  privateLocked: z.boolean().optional(),
  /** Whose it is, when it's someone else's: only they delete, rename or make it private. */
  owner: z.string().nullable().optional(),
  /** When it started (ISO). */
  startedAt: z.string().optional(),
  /** A whole-folder chat started about one file with no map: that file's path, or a website's address. */
  about: z.string().optional(),
  agent: AgentIdSchema,
  /** The agent's session ID on this device, for the agent it runs on now; null before one starts. */
  session: z.string().nullable().optional(),
  /** The agent each turn ran on, by turn: a thread switched to another agent keeps the earlier replies' marks. */
  turnAgents: z.record(z.string(), AgentIdSchema).optional(),
});
export type ThreadView = z.infer<typeof ThreadView>;

/** One thread's proposed changes to the open doc, one part per section (3.8). */
export const PreviewView = z.object({
  thread: z.string(),
  /** The thread's question, which names the preview. */
  title: z.string(),
  parts: z.array(PreviewPart),
  /**
   * Its chat's edits land as they come (Auto, accept edits): the open page puts it in
   * itself, so no view offers it to the person while that happens (`layout/waiting-edits.ts`).
   */
  lands: z.boolean().optional(),
  /** When it was last written. */
  at: z.string().optional(),
});
export type PreviewView = z.infer<typeof PreviewView>;

/** The section a thread is about: its index in the page's tree and its heading path, to check it. */
const SectionRef = z.object({ index: z.int().nonnegative(), path: z.array(z.string()).max(50) });

const FeatureFlagsSchema = z.object({
  links: z.boolean(),
  history: z.boolean(),
  actions: z.boolean(),
});

/** Where an update stands; "off" in Anur Dev, which doesn't update itself. */
export const UpdateState = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("off") }),
  z.object({ kind: z.literal("idle"), checkedAt: z.string().nullable() }),
  z.object({ kind: z.literal("checking") }),
  z.object({
    kind: z.literal("available"),
    version: z.string(),
    notes: z.array(z.string()).optional(),
  }),
  z.object({
    kind: z.literal("downloading"),
    version: z.string(),
    percent: z.number(),
    notes: z.array(z.string()).optional(),
  }),
  // The steps after Update or Restart is clicked, and setting up after any download.
  z.object({
    kind: z.literal("confirming"),
    version: z.string(),
    notes: z.array(z.string()).optional(),
  }),
  z.object({
    kind: z.literal("setting-up"),
    version: z.string(),
    notes: z.array(z.string()).optional(),
  }),
  z.object({
    kind: z.literal("restarting"),
    version: z.string(),
    notes: z.array(z.string()).optional(),
  }),
  z.object({
    kind: z.literal("ready"),
    version: z.string(),
    notes: z.array(z.string()).optional(),
  }),
  z.object({ kind: z.literal("error"), reason: z.string() }),
]);
export type UpdateState = z.infer<typeof UpdateState>;

/** A plugin as the marketplace shows it (Plugins and Git mock). */
const MarketPlugin = z.object({
  id: z.string(),
  name: z.string(),
  what: z.string(),
  version: z.string(),
  settings: z.array(
    z.object({
      type: z.enum(["toggle", "choice", "text"]),
      key: z.string(),
      label: z.string(),
      detail: z.string().optional(),
      choices: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
    }),
  ),
  /** Its settings always stay on this Mac: Settings offers no choice about it. */
  personal: z.boolean(),
  actions: z.array(z.object({ id: z.string(), label: z.string() })),
  openFrom: z.object({ label: z.string() }).nullable(),
  /** The task tracker it connects, such as Linear: Settings draws its account under it. */
  tracker: z.object({ name: z.string(), place: z.string() }).nullable(),
  /** Its icon from Anur's own set (PluginIcon); a name Anur doesn't have draws the plain one. */
  icon: z.string(),
  /** It has a panel of its own on the left. */
  panel: z.boolean(),
  /** Anur made and signs it: its card shows the blue tick. */
  verified: z.boolean(),
  /** For an installed plugin: the feed's newer version this Anur can run here, for Update; else null. */
  newer: z.string().nullable(),
  /** Where it runs; null, everywhere. */
  platforms: z.array(z.enum(["mac", "windows", "web"])).nullable(),
});
export type MarketPlugin = z.infer<typeof MarketPlugin>;

/** A plugin's item in the status bar and the panel a click opens. */
const PluginStatusSchema = z.object({
  text: z.string(),
  tone: z.enum(["ok", "busy", "warn"]).optional(),
  lines: z
    .array(z.object({ label: z.string(), value: z.string(), href: z.string().optional() }))
    .optional(),
  actions: z.array(z.object({ id: z.string(), label: z.string() })).optional(),
});
export type PluginStatusView = z.infer<typeof PluginStatusSchema>;

/** One piece of a plugin's panel, as the window draws it (core's `PanelPiece`, its settings filled in). */
/** The agent at work in a plugin's panel: the agent as the plugin heard it, since when (ms), doing what. */
const PanelWorking = z.object({
  agent: z.string(),
  since: z.number(),
  doing: z.string().optional(),
});
const PluginPanelPiece = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    label: z.string().optional(),
    value: z.string(),
    quiet: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("setting"),
    key: z.string(),
    kind: z.enum(["toggle", "choice", "text"]),
    label: z.string(),
    detail: z.string().optional(),
    choices: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
    value: z.union([z.string(), z.boolean()]),
    /** Drawn off until voice is on; a press opens Settings → Voice. */
    needs: z.literal("voice").optional(),
    /** A text setting drawn as a box of a few lines. */
    multiline: z.boolean().optional(),
  }),
  /** Who answers the plugin's questions: the pick kept so far (core's `AgentPick` as text), empty for none. */
  z.object({ type: z.literal("agent"), key: z.string(), value: z.string() }),
  z.object({
    type: z.literal("buttons"),
    buttons: z.array(
      z.object({
        action: z.string(),
        label: z.string(),
        primary: z.boolean().optional(),
        icon: z.literal("trash").optional(),
      }),
    ),
    note: z.string().optional(),
  }),
  z.object({
    type: z.literal("steps"),
    steps: z.array(
      z.object({
        label: z.string(),
        state: z.enum(["done", "now", "todo"]),
        detail: z.string().optional(),
        working: PanelWorking.optional(),
      }),
    ),
    progress: z.number().optional(),
  }),
  PanelWorking.extend({ type: z.literal("working") }),
  z.object({
    type: z.literal("media"),
    kind: z.enum(["video", "audio", "image"]),
    file: z.string(),
    label: z.string().optional(),
  }),
  z.object({
    type: z.literal("list"),
    title: z.string().optional(),
    action: z.string(),
    remove: z.object({ action: z.string(), label: z.string() }).optional(),
    rows: z.array(z.object({ id: z.string(), label: z.string(), detail: z.string().optional() })),
  }),
]);
export type PluginPanelPiece = z.infer<typeof PluginPanelPiece>;
/** A plugin's panel on the left (Mock - Plugin Panel on the Left): its name, ribbon icon and pieces. */
const PluginPanelSchema = z.object({
  plugin: z.string(),
  name: z.string(),
  icon: z.string(),
  pieces: z.array(PluginPanelPiece),
});
export type PluginPanelView = z.infer<typeof PluginPanelSchema>;

/** Voice mode's parts, its switch, and how much of its download is here (0 to 1) while it comes. */
const VoiceNow = z.object({
  hear: z.enum(["ready", "getting", "none"]),
  speak: z.enum(["ready", "getting", "none"]),
  turn: z.enum(["ready", "getting", "none"]),
  on: z.boolean(),
  progress: z.number().nullable(),
});

export const ipcContract = {
  "app:info": {
    request: z.object({}).strict(),
    response: z.object({
      name: z.string(),
      version: z.string(),
      formatVersion: z.int(),
      /** `web`: the Mac app's interface in the browser, on a Mac through Anur Connect (Design - Web Spaces). */
      platform: z.enum(["darwin", "win32", "linux", "web"]),
    }),
  },
  /** The folder this window has open, if any. */
  /**
   * Spaces on this Mac (spaces), most recent first: each one's name, path, whether it
   * syncs with GitHub, and whether a window has it open. Recent folders that are no longer
   * spaces are left out.
   */
  "spaces:list": {
    request: z.object({}).strict(),
    response: z.object({
      spaces: z.array(
        z.object({
          path: z.string(),
          name: z.string(),
          github: z.boolean(),
          open: z.boolean(),
          /** Never off the list: the web's space kept in its browser has no folder to go back to. */
          stays: z.boolean().optional(),
        }),
      ),
    }),
  },
  /**
   * A space taken off Anur's lists (Open a space, the switcher, Open Recent, the Dock): the
   * folder and its `.anur` stay as they are, and opening it again brings it back. Refused for
   * a space a window has open.
   */
  "spaces:forget": {
    request: z.object({ path: z.string().max(4096) }).strict(),
    response: z.object({ error: z.string().nullable() }),
  },
  /**
   * A listed space's newest docs, read from its files, for the map Open a space draws
   * while it's hovered: each doc's title, headings and tasks open and done. Null for a
   * path that isn't on the list, so the page can't read any folder it names.
   */
  "spaces:peek": {
    request: z.object({ path: z.string().max(4096) }).strict(),
    response: z.object({
      docs: z
        .array(
          z.object({
            name: z.string(),
            headings: z.int(),
            open: z.int(),
            done: z.int(),
          }),
        )
        .nullable(),
    }),
  },
  /** Opens a space by its path, in this window, or its own window if this one has one. */
  "spaces:open": {
    request: z.object({ path: z.string().max(4096) }).strict(),
    response: z.object({ error: z.string().nullable() }),
  },
  /** The space this window is opening now, by name, as at launch; null when none is. */
  "folder:opening": {
    request: z.object({}).strict(),
    response: z.object({ name: z.string().nullable() }),
  },
  "folder:current": {
    request: z.object({}).strict(),
    response: FolderState.nullable(),
  },
  /** Ask the person to pick a folder, then open it in this window or bring forward the window that has it. */
  "folder:choose": {
    request: z.object({}).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("opened"), folder: FolderState }),
      z.object({ kind: z.literal("cancelled") }),
      z.object({ kind: z.literal("elsewhere") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** Make a new folder where the person picks, then open it, empty, to start writing. */
  "folder:new": {
    request: z.object({}).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("opened"), folder: FolderState }),
      z.object({ kind: z.literal("cancelled") }),
      z.object({ kind: z.literal("elsewhere") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /**
   * A doc's text as its file is now, and nothing else: no doc shown, watched or opened. For a
   * plan on a doc not in front (Design - Several Plans); null when it can't be read.
   */
  "doc:read": {
    request: z.object({ path: z.string() }).strict(),
    response: z.object({ text: z.string().nullable() }),
  },
  /** Read one of the folder's docs for the page; iCloud docs are downloaded first. */
  "doc:open": {
    request: z.object({ path: z.string() }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("doc"),
        path: z.string(),
        /** The text with "\n" line endings. */
        text: z.string(),
        mode: z.enum(["editable", "read-only", "plain-text"]),
        /** Something to tell the person once, such as mixed line endings. */
        note: z.string().nullable(),
        /** A hash of the file's bytes as read; a save must match it (compare-and-swap). */
        hash: z.string(),
      }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /**
   * A doc whose page was kept behind another tab is in front again (renderer doc-alive.ts):
   * it's the window's open doc, nothing read. `kept` is false when main no longer watches
   * it, as after a move; the page then reads it again.
   */
  "doc:shown": {
    /** null: what's in front now is no doc (a web page, the space, the system map), so no page writes. */
    request: z.object({ path: z.string().nullable() }).strict(),
    response: z.object({ kept: z.boolean() }),
  },
  /** The docs whose page the window keeps, open or behind another tab: the others stop being watched. */
  "doc:kept": {
    request: z.object({ paths: z.array(z.string()).max(16) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /**
   * Write the page's text, only if the file on disk still has the hash the
   * page last read or wrote. Otherwise it changed outside Anur and nothing is written.
   */
  "doc:save": {
    request: z.object({ path: z.string(), text: z.string(), base: z.string() }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("saved"), hash: z.string() }),
      z.object({ kind: z.literal("changed") }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /**
   * An embedded Obsidian base, `![[Ideas.base]]` or `![[Ideas.base#View]]`,
   * worked out over the folder's notes: each view as a table. Read-only.
   */
  /** An image a doc embeds, found as Obsidian finds it and read as a data URL (2.27). */
  "image:read": {
    request: z.object({ target: z.string().max(1024), from: z.string().max(4096) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("image"), path: z.string(), dataUrl: z.string() }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** Keep a pasted or dropped image in the folder, where Obsidian would put it (2.27). */
  "image:save": {
    request: z
      .object({
        from: z.string().max(4096),
        name: z.string().max(255),
        type: z.string().max(50),
        /** The image's bytes, base64. */
        data: z.string().max(36_000_000),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("saved"), path: z.string(), name: z.string() }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** An HTML file in the folder, to show as a page: the address its frame loads, and when it last changed. */
  "page:open": {
    request: z.object({ path: z.string().max(4096) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("page"), url: z.string(), changed: z.number() }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /**
   * A shown page (its address from page:open) goes to `at`, its scroll when it was left, and
   * from then on tells its frame's parent where it's scrolled to. The file isn't changed.
   */
  "page:place": {
    request: z
      .object({
        url: z.string().max(8192),
        at: z.object({ x: z.number(), y: z.number() }).nullable(),
      })
      .strict(),
    response: z.object({}),
  },
  /** An Excalidraw drawing, by an embed's name or a path: its scene as JSON. */
  "drawing:read": {
    request: z.object({ target: z.string().max(1024), from: z.string().max(4096) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("drawing"),
        path: z.string(),
        scene: z.string(),
        editable: z.boolean(),
      }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** A new drawing beside a doc, named as given (a number added if taken), holding this scene. */
  "drawing:create": {
    request: z
      .object({
        near: z.string().max(4096),
        name: z.string().max(200),
        scene: z.string().max(50_000_000),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("created"), path: z.string() }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** A drawing's new scene, written back in the file's own format. */
  "drawing:save": {
    request: z.object({ path: z.string().max(4096), scene: z.string().max(50_000_000) }).strict(),
    response: z.object({ ok: z.boolean(), reason: z.string().nullable() }),
  },
  "base:read": {
    request: z.object({ target: z.string().max(1024), from: z.string().max(4096) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("base"),
        path: z.string(),
        /** The view the embed names after "#", if any. */
        view: z.string().nullable(),
        views: z.array(
          z.object({
            name: z.string(),
            columns: z.array(z.object({ id: z.string(), label: z.string() })),
            rows: z.array(
              z.object({
                path: z.string(),
                cells: z.array(z.object({ text: z.string(), link: z.string().nullable() })),
              }),
            ),
          }),
        ),
        problems: z.array(z.string()),
        /** Notes left out because their bytes are still in iCloud. */
        skipped: z.number(),
      }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** Settings main acts on (2.25): app-wide ones, and whether this window's folder commits `.anur/`. */
  /** The agents Anur can run, each switched on or off, with what it needs to run (Settings → Agents). */
  "agents:list": {
    request: z.object({}).strict(),
    response: z.object({ agents: z.array(AgentRow) }),
  },
  /** Switch an agent on, installing Anur into it, or off, removing it. */
  "agents:set": {
    request: z.object({ id: AgentIdSchema, on: z.boolean() }).strict(),
    response: z.object({ agents: z.array(AgentRow), error: z.string().nullable() }),
  },
  "settings:get": {
    request: z.object({}).strict(),
    response: z.object({
      commitAnur: z.boolean().nullable(),
      defaultAgent: AgentIdSchema,
      autoApply: z.boolean(),
      /** Send usage events; on by default. */
      shareUsage: z.boolean(),
      /** The name others see on this person's threads. */
      name: z.string(),
      /** Where links in docs, maps and chats open: the Mac's browser, or a tab in Anur. */
      openLinksIn: OpenLinksIn,
      /** Agents may open pages in Anur tabs; off by default. */
      agentBrowser: z.boolean(),
      /** A plan's Together steps running at once (38.19). */
      runsAtOnce: z.number().int().min(1).max(8),
    }),
  },
  "settings:set": {
    request: z
      .object({
        commitAnur: z.boolean().optional(),
        defaultAgent: AgentIdSchema.optional(),
        autoApply: z.boolean().optional(),
        shareUsage: z.boolean().optional(),
        /** Empty goes back to git's name, else the Mac's. */
        name: z.string().max(80).optional(),
        openLinksIn: OpenLinksIn.optional(),
        agentBrowser: z.boolean().optional(),
        runsAtOnce: z.number().int().min(1).max(8).optional(),
      })
      .strict(),
    response: z.object({
      commitAnur: z.boolean().nullable(),
      defaultAgent: AgentIdSchema,
      autoApply: z.boolean(),
      shareUsage: z.boolean(),
      /** The name others see on this person's threads. */
      name: z.string(),
      openLinksIn: OpenLinksIn,
      agentBrowser: z.boolean(),
      runsAtOnce: z.number().int().min(1).max(8),
    }),
  },
  /** A usage event from the page (`renderer/src/usage.ts`): a name from the list and short props. */
  "usage:track": {
    request: z
      .object({
        name: z.enum(USAGE_EVENT_NAMES),
        props: z
          .record(z.string().max(64), z.union([z.string().max(200), z.number(), z.boolean()]))
          .optional(),
      })
      .strict(),
    response: z.object({}),
  },
  /** Open a Claude chat in the Claude Code app, to go on with it there. */
  "thread:open-in-claude": {
    request: z.object({ thread: z.string().max(200) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Rename a thread, so the person can tell it apart in Think and on the map. */
  "thread:rename": {
    request: z
      .object({
        thread: z.string().max(200),
        path: z.string().max(4096),
        /** The page's text; left out from Recent, for a chat whose doc isn't open. */
        text: z.string().optional(),
        title: z.string().max(400),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /**
   * Settings, Storage (11.5, 11.6): what `.anur/` holds by kind, what Clean
   * up would remove, which other devices hold it off, and attachments
   * nothing uses.
   */
  "storage:read": {
    request: z.object({}).strict(),
    response: z.object({
      kinds: z.array(z.object({ kind: z.string(), bytes: z.number(), files: z.number() })),
      cleanable: z.object({ count: z.number(), bytes: z.number() }),
      /** Other devices open now or that didn't quit cleanly: when each last opened the folder. */
      blockedBy: z.array(z.object({ openedAt: z.string().nullable() })),
      attachments: z.array(z.object({ path: z.string(), bytes: z.number() })),
    }),
  },
  /** Clean up (11.5): remove snapshots unused for 30 days that nothing points to. */
  "storage:clean": {
    request: z.object({}).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("ok"), removed: z.number() }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** Move one unused attachment to the system trash (11.6). */
  "attachment:trash": {
    request: z.object({ path: z.string().max(4096) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Plugins Anur ships, and whether each is on for this window's folder (19.4). */
  "plugins:list": {
    request: z.object({}).strict(),
    response: z.object({
      folder: z.string().nullable(),
      plugins: z.array(
        z.object({ id: z.string(), name: z.string(), what: z.string(), on: z.boolean() }),
      ),
    }),
  },
  /**
   * Sections from plugins' section sources for this window's folder, read in
   * the index process: the engineering plugin's repos, groups and parts (group 20).
   */
  "system:sections": {
    request: z.object({}).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("off") }),
      z.object({
        kind: z.literal("ok"),
        /** The folder this read is of, so a tab can keep it for that folder only. */
        folder: z.string(),
        /** The last saved read, shown while a fresh one runs; it follows as system:changed. */
        updating: z.boolean(),
        sections: z.array(
          z.object({
            id: z.string(),
            path: z.array(z.string()),
            text: z.string(),
            parent: z.string().nullable(),
          }),
        ),
        /** Edges between parts and repos (group 22), each with the person's choice on it. */
        edges: z.array(
          z.object({
            id: z.string(),
            from: z.string(),
            to: z.string(),
            kind: z.string(),
            label: z.string(),
            how: z.enum(["found", "guessed"]),
            evidence: z.string().nullable(),
            declared: z.string().nullable(),
            state: z.enum(["shown", "hidden", "confirmed"]),
            /** Decisions and kept findings on this edge, from the repos at both its ends (23.10). */
            decisions: z.array(
              z.object({
                id: z.string(),
                kind: z.enum(["decision", "finding"]),
                text: z.string(),
                who: z.string().nullable(),
                /** The repo it's kept in, from the opened folder. */
                repo: z.string(),
                /** Kept in this person's `.anur/personal/`: only they see it. */
                private: z.boolean().optional(),
              }),
            ),
          }),
        ),
        /** Every repo found in the folder, and whether it's in the system (the person's choice). */
        /** Every repo folder; a second clone of one names the folder the map reads instead. */
        repos: z.array(
          z.object({ dir: z.string(), included: z.boolean(), copyOf: z.string().nullable() }),
        ),
        /** Each box's decisions on the map, and how many disagree (29.9), by box ID. */
        counts: z.record(z.string(), z.object({ decided: z.number(), disagree: z.number() })),
        /** Repos whose pre-commit hook isn't rebuilding their CLAUDE.md block, and why (23.8). */
        hooks: z.array(z.object({ repo: z.string(), why: z.string(), fix: z.boolean() })),
        /** What each edge detector can't see. */
        misses: z.array(z.object({ detector: z.string(), misses: z.array(z.string()) })),
        /** Claude's proposals waiting on the person, and the parts they have seen (20.6). */
        review: z.object({
          pending: z.array(
            z.object({ group: z.string(), name: z.string(), merge: z.array(z.string()) }),
          ),
          reviewed: z.array(z.string()),
          asking: z.boolean(),
          askingSince: z.string().nullable(),
          failed: z.string().nullable(),
        }),
      }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** Leave a repo out of this folder's system, or put it back; nothing reads a left-out repo. */
  "system:repo": {
    request: z.object({ repo: z.string().max(4096), include: z.boolean() }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Hide an edge, show it again, or confirm it (22.3); kept across rescans. */
  "system:edge": {
    request: z
      .object({ edge: z.string().max(1000), action: z.enum(["hide", "show", "confirm"]) })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Put Anur's lines back in a repo's pre-commit hook (23.8). */
  "system:hook": {
    request: z.object({ repo: z.string().max(4096) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Ask Claude again for group names, after a failed ask (20.6). */
  "system:propose": {
    request: z.object({}).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /**
   * The person's answer on a group (20.6a): accept Claude's proposal, rename
   * it, or dismiss the proposal; and the parts it holds count as seen (20.6b).
   */
  "system:decide": {
    request: z
      .object({
        group: z.string().max(400),
        action: z.enum(["accept", "rename", "dismiss"]),
        name: z.string().max(60).optional(),
        parts: z.array(z.string().max(400)).max(5000),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Parts the person has seen, without naming anything (20.6b). */
  "system:reviewed": {
    request: z.object({ parts: z.array(z.string().max(400)).max(5000) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Close or reopen a thread (11.3): closed ones are hidden until a person shows them. */
  "thread:close": {
    request: z
      .object({
        thread: z.string().max(200),
        path: z.string().max(4096),
        /** The page's text; left out from Recent, for a chat whose doc isn't open. */
        text: z.string().optional(),
        closed: z.boolean(),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Delete a thread and its previews, at once (11.3). */
  /** Make one's own chat private (kept on this Mac only) or public again. */
  "thread:private": {
    request: z
      .object({
        thread: z.string().max(200),
        path: z.string().max(4096),
        /** The page's text; left out from Recent, for a chat whose doc isn't open. */
        text: z.string().optional(),
        private: z.boolean(),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("ok") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  "thread:delete": {
    request: z.object({ thread: z.string().max(200) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("ok") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** Take back a doc the agent made: removed, while it is as the agent left it. */
  "thread:undo-created": {
    request: z.object({ thread: z.string().max(200), id: z.string().max(100) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("undone") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** Bring back a page a thread removed or skipped (30.43), from its note in the thread. */
  "thread:page-back": {
    request: z.object({ thread: z.string().max(200), id: z.string().max(100) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("back") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** Take back an edit used as it landed, from its note in the thread. */
  "thread:auto-undo": {
    request: z.object({ thread: z.string().max(200), id: z.string().max(100) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("undone") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** The page took back edits that landed on it by themselves: the thread notes them as taken back. */
  "thread:auto-taken-back": {
    request: z
      .object({
        thread: z.string().max(200),
        doc: z.string().max(4096),
        sections: z.array(z.array(z.string()).max(50)).max(200),
      })
      .strict(),
    response: z.object({}),
  },
  /** The page used an agent's edit by itself, as Settings asks: the thread notes it. */
  "thread:auto-used": {
    request: z
      .object({
        thread: z.string().max(200),
        path: z.string().max(4096),
        text: z.string(),
        section: z.array(z.string()).max(50),
      })
      .strict(),
    response: z.object({}),
  },
  /** Search the folder's docs, case ignored: each matching line (2.26). */
  /**
   * Plugins from Anur's feed (Plugins and Git mock): the feed's list, those
   * installed here, which are on for this folder, and whether they update
   * themselves. `error` says why the feed couldn't be read.
   */
  "market:list": {
    request: z.object({ fresh: z.boolean().optional() }).strict(),
    response: z.object({
      feed: z.array(MarketPlugin),
      installed: z.array(MarketPlugin),
      on: z.array(z.string()),
      /** Where this Anur runs, for each plugin's "Only in the Mac app". */
      platform: z.enum(["mac", "windows", "web"]),
      error: z.string().nullable(),
      inICloud: z.boolean(),
    }),
  },
  "market:install": {
    request: z.object({ id: z.string() }).strict(),
    response: z.object({ error: z.string().nullable() }),
  },
  /** Installs an installed plugin's newer version now, and restarts it where it runs. */
  "market:update": {
    request: z.object({ id: z.string() }).strict(),
    response: z.object({ error: z.string().nullable() }),
  },
  "market:uninstall": {
    request: z.object({ id: z.string() }).strict(),
    response: z.object({ error: z.string().nullable() }),
  },
  "market:set": {
    request: z
      .object({
        id: z.string().optional(),
        on: z.boolean().optional(),
      })
      .strict(),
    response: z.object({ error: z.string().nullable() }),
  },
  /** One plugin's settings for this folder, as values by key. */
  "plugin:settings": {
    request: z.object({ id: z.string() }).strict(),
    response: z.object({
      values: z.record(z.string(), z.union([z.string(), z.boolean()])),
      /** Its settings stay on this Mac, out of git, rather than going with the folder. */
      onMac: z.boolean(),
    }),
  },
  /** Keeps a plugin's settings on this Mac (a line in .anur/.gitignore), or commits them again. */
  "plugin:keep-on-mac": {
    request: z.object({ id: z.string(), onMac: z.boolean() }).strict(),
    response: z.object({}),
  },
  "plugin:set-setting": {
    request: z
      .object({ id: z.string(), key: z.string(), value: z.union([z.string(), z.boolean()]) })
      .strict(),
    response: z.object({}),
  },
  "plugin:action": {
    /** `arg`: the row pressed, when a panel's list runs the action. */
    request: z
      .object({ id: z.string(), action: z.string(), arg: z.string().max(400).optional() })
      .strict(),
    response: z.object({ message: z.string().nullable() }),
  },
  /** The panels of the plugins on for this window's folder, as each last drew its own. */
  "plugin:panels": {
    request: z.object({}).strict(),
    response: z.object({ items: z.array(PluginPanelSchema) }),
  },
  /** A file a plugin's panel shows now, as bytes: a video it made. Never any other file. */
  "plugin:media": {
    request: z.object({ id: z.string(), file: z.string().max(1024) }).strict(),
    response: z.union([
      z.object({ kind: z.literal("media"), type: z.string(), base64: z.string() }),
      z.object({ kind: z.literal("none"), reason: z.string() }),
    ]),
  },
  /** Every plugin's status-bar item for this window's folder, as last reported. */
  "plugin:statuses": {
    request: z.object({}).strict(),
    response: z.object({
      items: z.array(z.object({ plugin: z.string(), status: PluginStatusSchema })),
    }),
  },
  /** Folders installed plugins can open from elsewhere, such as GitHub. */
  "open-from:list": {
    request: z.object({}).strict(),
    response: z.object({
      sources: z.array(
        z.object({
          plugin: z.string(),
          label: z.string(),
          items: z.array(z.object({ id: z.string(), label: z.string(), detail: z.string() })),
        }),
      ),
      error: z.string().nullable(),
    }),
  },
  "open-from:open": {
    request: z.object({ plugin: z.string(), id: z.string() }).strict(),
    response: z.object({ error: z.string().nullable() }),
  },
  /** Everyone who works in the open folder (people): their handle, the key owner lists store, and the name they go by. */
  "people:list": {
    request: z.object({}).strict(),
    response: z.object({
      people: z.array(
        z.object({
          handle: z.string().nullable(),
          key: z.string(),
          name: z.string(),
          icon: PersonIcon,
          /** The person using this computer: who "me" is. */
          me: z.boolean().optional(),
        }),
      ),
    }),
  },
  /** Keep something said and done outside a chat in it, as a line of the person's and one of Anur's (voice mode). */
  "thread:note": {
    request: z
      .object({
        /** The chat to keep it in; none makes the session's chat, on the doc itself. */
        thread: z.string().max(200).nullable(),
        path: z.string().max(4096),
        text: z.string(),
        said: z.string().max(2000),
        did: z.string().max(2000),
      })
      .strict(),
    response: z.object({ thread: z.string().nullable() }),
  },
  /** What running an action the agent asked for came to (`actions:run`), by the request's ID. */
  "actions:done": {
    request: z
      .object({ id: z.string().max(64), ok: z.boolean(), says: z.string().max(2000) })
      .strict(),
    response: z.object({}),
  },
  /** Voice mode (main/voice): whether hearing and speaking are ready, still being fetched, or missing. */
  "voice:status": { request: z.object({}).strict(), response: VoiceNow },
  /** Voice mode was turned on at the map: the session kept open ahead is on voice's agent. */
  "voice:warm": {
    request: z
      .object({
        agent: AgentIdSchema,
        /** The chat voice mode goes on in, if it was started in one: it takes voice's agent and these picks. */
        thread: z.string().max(200).optional(),
        options: z
          .array(z.object({ id: z.string().max(200), value: z.string().max(500) }))
          .max(8)
          .optional(),
      })
      .strict(),
    response: z.object({}),
  },
  /** Settings → Voice: on fetches voice mode's files, off removes them from this computer. */
  "voice:set": { request: z.object({ on: z.boolean() }).strict(), response: VoiceNow },
  /** What was said: sound at 16 kHz, one channel, 16-bit, base64. Empty when nothing was heard. */
  "voice:hear": {
    request: z
      .object({
        pcm: z.string().max(4_000_000),
        /** The whole of a turn, not a caption on the way: heard by the surer model. */
        turn: z.boolean().optional(),
      })
      .strict(),
    response: z.object({ text: z.string() }),
  },
  /**
   * The open microphone, a little at a time (16 kHz, 16-bit, base64): how sure each
   * 32 ms is a person's voice, or null when that can't be told yet.
   */
  "voice:listen": {
    request: z.object({ pcm: z.string().max(400_000), fresh: z.boolean().optional() }).strict(),
    response: z.object({ sure: z.array(z.number()).nullable() }),
  },
  /**
   * How sure it is (0 to 1), by the sound, that the person has finished: the open microphone's last
   * `ms`, as `voice:listen` was given it. Null when that can't be told: the pause decides then.
   */
  "voice:finished": {
    request: z.object({ ms: z.number().min(0).max(120_000) }).strict(),
    response: z.object({ sure: z.number().nullable() }),
  },
  /** The voice picked on this computer (Settings → Voice), told so plugins speak in it too. */
  "voice:picked": {
    request: z.object({ voice: z.string().max(40) }).strict(),
    response: z.object({}),
  },
  /** A line as speech: a WAV in base64, or null when speaking isn't ready. */
  "voice:speak": {
    request: z
      .object({
        text: z.string().max(600),
        /** One of @heyanurai/voice's PHONON_VOICES by name; the default when left out or unknown. */
        voice: z.string().max(40).optional(),
      })
      .strict(),
    response: z.object({ wav: z.string().nullable() }),
  },
  /**
   * One short question to the person's agent on a session kept open for it, with no
   * tools: how a told line is read when its words aren't known (docs/patterns.md,
   * Actions). `warm` only opens the session. Null when no agent can answer.
   */
  "intent:ask": {
    request: z
      .object({
        system: z.string().max(40_000),
        text: z.string().max(20_000),
        warm: z.boolean().optional(),
      })
      .strict(),
    response: z.object({ answer: z.string().nullable() }),
  },
  /** Add someone by name, or give a person an icon or a new name (owners); `key` is a handle or a name. */
  "people:set": {
    request: z
      .object({
        key: z.string().min(1).max(80),
        icon: PersonIcon.nullable(),
        name: z.string().trim().min(1).max(80).optional(),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  "folder:search": {
    request: z.object({ query: z.string().max(500) }).strict(),
    response: z.object({
      matches: z.array(
        z.object({
          path: z.string(),
          line: z.int(),
          column: z.int(),
          text: z.string(),
          /** How long the match at `column` is, to select on opening. */
          length: z.int().optional(),
        }),
      ),
      truncated: z.boolean(),
      /** Docs left out because their bytes are still in iCloud. */
      skipped: z.int(),
    }),
  },
  /** The team's template docs (35.1): each `templates/*.md` in the folder, read, never opened. */
  "templates:read": {
    request: z.object({}).strict(),
    response: z.object({
      docs: z.array(z.object({ path: z.string(), text: z.string() })),
    }),
  },
  /**
   * Make a new doc at a Markdown path in the folder, with its title as its first line (2.26),
   * and the sections a template starts it with under it (35.1).
   */
  "doc:create": {
    request: z
      // A branch moved to its own page brings its whole text.
      .object({ path: z.string().max(1024), body: z.string().max(5_000_000).optional() })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("created"), path: z.string(), folder: FolderState }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** A new, empty folder in the folder (files panel). */
  "folder:create": {
    request: z.object({ path: z.string().max(1024) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("created"), path: z.string(), folder: FolderState }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** Rename or move a doc or a folder; its docs keep their IDs, threads and history. */
  "file:move": {
    request: z.object({ from: z.string().max(1024), to: z.string().max(1024) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("moved"),
        to: z.string(),
        /** Each doc and file that moved, from its old path to its new one. */
        docs: z.array(z.object({ from: z.string(), to: z.string() })),
        folder: FolderState,
      }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** A copy of a doc or file beside it, named "<name> copy". */
  "file:duplicate": {
    request: z.object({ path: z.string().max(1024) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("created"), path: z.string(), folder: FolderState }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** Copy files or folders from outside, as dropped or pasted from Finder, into a folder. */
  "file:import": {
    request: z
      .object({ sources: z.array(z.string().max(4096)).max(1000), into: z.string().max(1024) })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("copied"), paths: z.array(z.string()), folder: FolderState }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** Move a doc or a folder to the system Trash, where Finder can put it back. */
  "file:trash": {
    request: z.object({ path: z.string().max(1024) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("trashed"),
        docs: z.array(z.string()),
        /** Where it landed in the Trash, for Undo; null when that isn't known. */
        trashed: z.string().nullable(),
        folder: FolderState,
      }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** Undo a trash: move the item back from the Trash to where it was. */
  "file:restore": {
    request: z.object({ path: z.string().max(1024), trashed: z.string().max(4096) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("restored"), path: z.string(), folder: FolderState }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** How many links a rename or move broke, in how many docs. */
  "links:plan": {
    request: z.object({ moves: Moves }).strict(),
    response: z.object({ docs: z.number(), links: z.number() }),
  },
  /** Write those links again, so they reach their docs at the new paths. */
  "links:update": {
    request: z.object({ moves: Moves }).strict(),
    response: z.object({ docs: z.number(), links: z.number(), skipped: z.number() }),
  },
  /** Open a web or mail link in the system's browser or mail app. */
  "link:open-external": {
    request: z.object({ url: z.string().max(4096) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** A link in a doc, map or chat: opened as Settings says; `tab` asks the page to open it in a tab. */
  "link:open": {
    request: z.object({ url: z.string().max(4096) }).strict(),
    response: z.object({ tab: z.boolean() }),
  },
  /** The sites signed in to in Anur's tabs, newest first; their sign-ins live only on this Mac. */
  "web:sites": {
    request: z.object({}).strict(),
    response: z.object({ sites: z.array(WebSite) }),
  },
  /** Sign out of one site, or of every site with none. */
  "web:sign-out": {
    request: z.object({ site: z.string().max(253).optional() }).strict(),
    response: z.object({ sites: z.array(WebSite) }),
  },
  /** Chrome's profiles on this Mac, by the names Chrome shows, or why they can't be read. */
  "web:chrome-profiles": {
    request: z.object({}).strict(),
    response: ChromeProfiles,
  },
  /** The Mac's file picker in Chrome's folder: opening it there lets Anur read it (macOS 27). */
  "web:chrome-folder": {
    request: z.object({}).strict(),
    response: ChromeProfiles,
  },
  /** A Chrome profile's sites, most used first; names only, so macOS asks nothing. */
  "web:chrome-sites": {
    request: z.object({ profile: z.string().max(200) }).strict(),
    response: z.object({ sites: z.array(z.string()) }),
  },
  /** Bring the picked sites' sign-ins in from Chrome; macOS asks for the password first. */
  "web:bring-in": {
    request: z
      .object({ profile: z.string().max(200), sites: z.array(z.string().max(253)).max(1000) })
      .strict(),
    response: z.union([
      z.object({ kind: z.literal("done"), sites: z.number() }),
      z.object({ kind: z.literal("denied") }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /**
   * The window's kept web pages (web-alive.ts): each tab's address, the chat whose
   * group it's in, and its page's contents, which main checks is a webview it hosts.
   */
  "web:pages": {
    request: z
      .object({
        pages: z
          .array(
            z
              .object({
                tab: z.string().max(100),
                url: z.string().max(4096),
                thread: z.string().max(200).nullable(),
                contents: z.number().int(),
              })
              .strict(),
          )
          .max(200),
      })
      .strict(),
    response: z.object({}),
  },
  /** Pages opened in Anur's tabs that hold every word, newest first: this person's, on this Mac. */
  "web:history": {
    request: z.object({ words: z.string().max(200) }).strict(),
    response: z.object({
      pages: z.array(z.object({ url: z.string(), title: z.string(), at: z.number() })),
    }),
  },
  /** Forget every page in that history. */
  "web:history-clear": {
    request: z.object({}).strict(),
    response: z.object({}),
  },
  /** The Mac's browser, for the button that opens a tab's page there: its name and icon. */
  "web:browser": {
    request: z.object({}).strict(),
    response: z.object({ name: z.string(), icon: z.string().nullable() }),
  },
  /** What another app dropped or pasted that isn't plain files: addresses, links, text. */
  "file:incoming": {
    request: z
      .object({
        into: z.string().max(1024),
        uriList: z.string().max(100_000),
        text: z.string().max(1_000_000),
        obsidianFiles: z.string().max(100_000),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("copied"), paths: z.array(z.string()), folder: FolderState }),
      z.object({ kind: z.literal("made"), path: z.string(), folder: FolderState }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** Paste into the page as Edit → Paste does, so the paste event carries every kind of data. */
  "edit:paste": {
    request: z.object({}).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Files copied in Finder, or in Anur, as full paths. */
  /** The clipboard's text, as the map pastes it as boxes. */
  "clipboard:read-text": {
    request: z.object({}).strict(),
    response: z.object({ text: z.string() }),
  },
  /**
   * A copied picture, such as a screenshot, as PNG bytes in base64 (36.4); none
   * when the clipboard holds text or Finder's files, which paste as they always did.
   */
  "clipboard:read-image": {
    request: z.object({}).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("image"), type: z.string(), data: z.string() }),
      z.object({ kind: z.literal("none") }),
    ]),
  },
  "clipboard:read-files": {
    request: z.object({}).strict(),
    response: z.object({ paths: z.array(z.string()) }),
  },
  /** Put the folder's files at these paths on the clipboard, so Finder can paste them. */
  "clipboard:write-files": {
    request: z.object({ paths: z.array(z.string().max(1024)).max(1000) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Live agent sessions, the memory the agents use, and the limit (13.3, 13.4). */
  "agent:sessions": {
    request: z.object({}).strict(),
    response: z.object({ live: z.number(), limit: z.number(), memoryMb: z.number().nullable() }),
  },
  "agent:set-session-limit": {
    request: z.object({ limit: z.number().int().min(1).max(50) }).strict(),
    response: z.object({ live: z.number(), limit: z.number(), memoryMb: z.number().nullable() }),
  },
  /** Which switchable Core features are on (group 12). */
  "features:get": {
    request: z.object({}).strict(),
    response: FeatureFlagsSchema,
  },
  /** Turn one switchable Core feature on or off; every window hears it. */
  "features:set": {
    request: z.object({ id: z.enum(["links", "history", "actions"]), on: z.boolean() }).strict(),
    response: FeatureFlagsSchema,
  },
  /** Where updates stand, the running version, and whether they install by themselves. */
  "update:status": {
    request: z.object({}).strict(),
    response: z.object({ state: UpdateState, version: z.string() }),
  },
  /** Check the feed now, as Check for Updates asks. */
  "update:check": {
    request: z.object({}).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Download the version found, when automatic installs are off. */
  "update:download": {
    request: z.object({}).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** A step of launch the window reached, for the startup timings in Anur's log. */
  /** Something slow in a window after launch, for Anur's log: a held-up frame, a slow click. */
  /** ⌘P: the window's print view made a PDF and shown in a preview window, with Print and Save. */
  "app:print-preview": {
    request: z.object({ title: z.string().max(200) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("shown") }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  "app:slow": {
    request: z.object({ text: z.string().max(200) }).strict(),
    response: z.object({}),
  },
  "app:startup-mark": {
    request: z.object({ name: z.string().max(80) }).strict(),
    response: z.object({}),
  },
  /** Get the newest version, put it in place, then open again; the steps come as states. */
  "update:restart": {
    request: z.object({}).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** What's new in the version just updated to, once: null when there's nothing to show. */
  "app:whats-new": {
    request: z.object({ seen: z.boolean() }).strict(),
    response: z.object({ version: z.string(), notes: z.array(z.string()) }).nullable(),
  },
  /** The theme Anur shows, so the Mac window's glass is drawn light or dark to match. */
  "app:theme": {
    request: z.object({ pref: z.enum(["system", "light", "dark"]) }).strict(),
    response: z.null(),
  },
  /** Anur Dev only (null in the release): the branch and commit it was built from. */
  "app:dev-version": {
    request: z.object({}).strict(),
    response: z
      .object({
        count: z.int().nonnegative(),
        commit: z.string(),
        subject: z.string(),
        branch: z.string(),
      })
      .nullable(),
  },
  /** Whether tips still come by themselves: not all seen, and not stopped, on this Mac. */
  "tour:status": {
    request: z.object({}).strict(),
    response: z.object({ show: z.boolean() }),
  },
  /** Every tip was seen, or "No more tips": none comes by itself again. */
  "tour:done": {
    request: z.object({}).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Which app opens .md files from Finder, and whether Anur can be it (an installed Mac app). */
  "opener:status": {
    request: z.object({}).strict(),
    response: z.object({
      can: z.boolean(),
      isAnur: z.boolean(),
      /** The app that opens them now, by name; null when none is set. */
      current: z.string().nullable(),
      dismissed: z.boolean(),
    }),
  },
  /** Make Anur open .md files, or turn the offer down. */
  "opener:act": {
    request: z.object({ action: z.enum(["make", "dismiss"]) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Put text on the clipboard, which works whether or not the window has focus. */
  /** A picture on the clipboard (35.3): the map as a PNG, as a data URL. */
  "clipboard:write-image": {
    request: z.object({ dataUrl: z.string().max(60_000_000) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Save a page of HTML as a PDF where the person picks (35.3): the map, then the doc's text. */
  "doc:export-pdf": {
    request: z.object({ name: z.string().max(200), html: z.string().max(80_000_000) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("saved"), path: z.string() }),
      z.object({ kind: z.literal("cancelled") }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  "clipboard:write": {
    /** With `html`, a rich copy too: a table copied this way pastes as cells in a spreadsheet. */
    request: z
      .object({ text: z.string().max(100_000), html: z.string().max(400_000).optional() })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Show the doc in Finder, or open it in the app the system uses for Markdown. */
  /**
   * An Anur link to a doc, copied: it opens in each teammate's Anur wherever their copy is.
   * `form` "app" copies the app's own anur://open link in place of the https one.
   */
  "link:copy": {
    request: z
      .object({
        path: z.string(),
        heading: z.string().max(500).nullable(),
        form: z.enum(["web", "app"]).optional(),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** The same link as text, for a page that writes the clipboard itself (the web map); null with no folder. */
  "link:text": {
    request: z
      .object({
        path: z.string().max(1024),
        heading: z.string().max(500).nullable(),
        form: z.enum(["web", "app"]).optional(),
      })
      .strict(),
    response: z.object({ link: z.string().nullable() }),
  },
  "doc:reveal": {
    request: z.object({ path: z.string(), how: z.enum(["finder", "default-app"]) }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Keep the person's version of lines a change made outside Anur overlapped (2.18). */
  "journal:keep": {
    request: z
      .object({
        path: z.string(),
        mine: z.string().max(1_000_000),
        theirs: z.string().max(1_000_000),
        before: z.string().max(10_000),
        after: z.string().max(10_000),
      })
      .strict(),
    response: z.object({ id: z.string() }),
  },
  /** The crash journal (2.20): a page's unsaved text, written every two seconds while it has some. */
  "recovery:write": {
    request: z
      .object({
        path: z.string(),
        text: z.string().max(20_000_000),
        saved: z.string().max(20_000_000),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Typing is saved: nothing to recover. */
  "recovery:clear": {
    request: z.object({ path: z.string() }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Typing journaled before a crash, for the page that opens the doc next. */
  "recovery:read": {
    request: z.object({ path: z.string() }).strict(),
    response: z.object({
      entry: z.object({ text: z.string(), saved: z.string(), at: z.string() }).nullable(),
    }),
  },
  /** Typing kept for a doc, oldest first. */
  "journal:list": {
    request: z.object({ path: z.string() }).strict(),
    response: z.object({
      entries: z.array(
        z.object({
          id: z.string(),
          path: z.string(),
          mine: z.string(),
          theirs: z.string(),
          before: z.string(),
          after: z.string(),
          at: z.string(),
        }),
      ),
    }),
  },
  /** Forget kept typing, once put back or dismissed. */
  "journal:drop": {
    request: z.object({ id: z.string() }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /**
   * Opens Report a Bug from the page, as Help's menu item does: main takes the
   * window's screenshot first, then tells the page to open the dialog.
   */
  "report:open": {
    request: z.object({}).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /**
   * A bug report's parts the page can't gather itself: a screenshot of the
   * window as it is now (the Mac only), Anur's recent log, the doc's threads,
   * and the app and machine. The page adds the doc, its map and its last steps.
   */
  "report:prepare": {
    request: z.object({ path: z.string().max(4096).nullable(), text: z.string() }).strict(),
    response: z.object({
      screenshot: z.string().nullable(),
      log: z.string(),
      threads: z.string(),
      about: z.record(z.string(), z.string()),
    }),
  },
  /** Sends a bug report: the person's line and its files, uploaded straight to S3. */
  "report:send": {
    request: z
      .object({
        expected: z.string().max(500),
        files: z
          .array(
            z
              .object({
                name: z.string().min(1).max(64),
                text: z.string().optional(),
                base64: z.string().optional(),
              })
              .strict(),
          )
          .max(12),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("sent"), id: z.string(), keepDays: z.number() }),
      z.object({ kind: z.literal("failed"), error: z.string() }),
    ]),
  },
  /** Show a native context menu at the pointer; resolves with the chosen item's id, or null. */
  "menu:popup": {
    request: z
      .object({
        items: z.array(MenuEntry).max(300),
        /** Where its top-left goes, in the window; else at the pointer. */
        at: z.object({ x: z.number(), y: z.number() }).optional(),
      })
      .strict(),
    response: z.object({
      id: z.string().nullable(),
      /** The shortcut key (⌘ on a Mac, Ctrl elsewhere) was held on the pick, as for a new tab. */
      mod: z.boolean().optional(),
    }),
  },
  /**
   * The doc's map (task 7): each section's ID, in the order of the page's
   * sections for `text`, and where a person put boxes, by section ID.
   */
  "map:read": {
    request: z.object({ path: z.string().max(4096), text: z.string() }).strict(),
    response: z.object({
      ids: z.array(z.string()),
      positions: z.record(z.string(), z.object({ x: z.number(), y: z.number() })),
      /** Each section's marks (status, owner, priority, due date, color), by section ID. */
      marks: z
        .record(
          z.string(),
          z.object({
            status: SectionStatus.optional(),
            owner: z.string().optional(),
            priority: SectionPriority.optional(),
            issue: z.string().optional(),
            due: DueDate.optional(),
            color: SectionColor.optional(),
            together: z.literal("on").optional(),
            ask: z.literal("on").optional(),
          }),
        )
        .optional(),
    }),
  },
  /** A section's marks, set; null clears one, one left out stays. */
  "map:mark": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        section: z.string().max(200),
        status: SectionStatus.nullable().optional(),
        owner: z.string().min(1).max(80).nullable().optional(),
        priority: SectionPriority.nullable().optional(),
        /** The issue it is linked to in a task tracker, by its address. */
        issue: IssueUrl.nullable().optional(),
        /** When it's due (35.4), `YYYY-MM-DD`. */
        due: DueDate.nullable().optional(),
        /** Its color on the map (36.3). */
        color: SectionColor.nullable().optional(),
        /** Together ⇉ (38.18). */
        together: z.literal("on").nullable().optional(),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /**
   * The folder's task trackers (plugins such as Linear), each with its sign-in
   * on this Mac, and the issues behind these addresses for those a tracker owns.
   */
  "tracker:view": {
    request: z.object({ urls: z.array(IssueUrl).max(500) }).strict(),
    response: z.object({
      trackers: z.array(TrackerView),
      links: z.array(
        z.object({
          url: z.string(),
          plugin: z.string(),
          /** Its tracker answered; with no issue, it was deleted or can't be seen. */
          read: z.boolean(),
          issue: TrackerIssue.nullable(),
        }),
      ),
    }),
  },
  /** A tracker's sign-in in the browser; answers once it comes back, or gives up after 5 minutes. */
  "tracker:connect": {
    request: z.object({ plugin: PluginId }).strict(),
    response: z.object({ connected: z.boolean(), error: z.string().nullable() }),
  },
  "tracker:disconnect": {
    request: z.object({ plugin: PluginId }).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** A new issue named as the box is, in that place; the issue, or why it wasn't made. */
  "tracker:create": {
    request: z
      .object({
        plugin: PluginId,
        title: z.string().min(1).max(500),
        place: z.string().max(100),
        /** The box it's made from, for its description: its doc, the doc's text now, its path. */
        from: z
          .object({
            doc: z.string().max(4096),
            text: z.string().max(2_000_000),
            path: z.array(z.string().max(500)).max(50),
          })
          .strict()
          .optional(),
      })
      .strict(),
    response: z.object({ issue: TrackerIssue.nullable(), error: z.string().nullable() }),
  },
  /** A linked box's status set on the map, sent to its issue; why, when the tracker didn't take it. */
  "tracker:set-status": {
    request: z.object({ url: IssueUrl, status: TrackerStatus }).strict(),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
  },
  /** Issues that exist whose number or title matches, the space's place first; to link one to a task. */
  "tracker:search": {
    request: z.object({ plugin: PluginId, query: z.string().max(200) }).strict(),
    response: z.object({ issues: z.array(TrackerIssue), error: z.string().nullable() }),
  },
  /**
   * The space's place for a tracker's new issues, kept in the space; its
   * people come into the space. Why, when it wasn't set.
   */
  "tracker:set-home": {
    request: z.object({ plugin: PluginId, place: z.string().min(1).max(100) }).strict(),
    response: z.object({ error: z.string().nullable() }),
  },
  /** Reads the folder's linked issues now and writes any status that differs into its heading. */
  "tracker:sync": {
    request: z.object({}).strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Pen strokes on a doc's map, every device's, less any erased. */
  "map:ink": {
    request: z.object({ path: z.string().max(4096), text: z.string() }).strict(),
    response: z.object({ strokes: z.array(InkStrokeSchema) }),
  },
  /** Strokes drawn here, and strokes erased here. */
  "map:ink-change": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        add: z.array(InkStrokeSchema).max(200),
        erase: z.array(z.string().max(64)).max(2000),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Boxes a person moved on the map; null puts a box back in the layout. */
  "map:save": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        positions: z
          // How far each box is from where the layout puts it; null puts it back.
          .record(z.string().max(200), z.object({ x: z.number(), y: z.number() }).nullable())
          .refine((r) => Object.keys(r).length <= 5000),
        /** What placed them, for the log: a drag, Tidy or an undo. */
        why: z.enum(["move", "tidy", "undo"]).optional(),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** How wide people dragged each table's columns on a doc's page, by the table's header row. */
  "table:widths": {
    request: z.object({ path: z.string().max(4096), text: z.string() }).strict(),
    response: z.object({ tables: z.record(z.string(), z.array(z.number())) }),
  },
  /** Tables' columns sized on the page; null puts a table back to the widths its text gives it. */
  "table:set-widths": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        tables: z
          .record(z.string().max(TABLE_KEY_MAX), ColumnWidths.nullable())
          .refine((r) => Object.keys(r).length <= 200),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Whether threads can run; asking connects the agent once (3.1). */
  "agent:status": {
    /** Without an agent, the default one. */
    request: z.object({ connect: z.boolean(), agent: AgentIdSchema.optional() }).strict(),
    response: AgentStatus,
  },
  /** The open doc's threads, each with its section's heading path in `text`. */
  "thread:list": {
    request: z.object({ path: z.string().max(4096), text: z.string() }).strict(),
    response: z.object({ threads: z.array(ThreadView) }),
  },
  /** Every thread in the folder, newest first, for Think's Recent list. */
  "thread:recent": {
    /** `all`: every chat, with what was said in each, for the Chats view's search. */
    request: z.object({ all: z.boolean().optional() }).strict(),
    response: z.object({
      threads: z.array(
        z.object({
          id: z.string(),
          path: z.string(),
          title: z.string(),
          where: z.discriminatedUnion("kind", [
            z.object({ kind: z.literal("folder") }),
            z.object({ kind: z.literal("doc") }),
            z.object({ kind: z.literal("section"), path: z.array(z.string()) }),
          ]),
          at: z.string(),
          last: z.string().nullable(),
          agent: AgentIdSchema,
          by: z.string().nullable(),
          /** Someone else's, by name: only they rename, delete or hide it. */
          owner: z.string().nullable(),
          /** A turn is running in it. */
          busy: z.boolean().optional(),
          /** Kept on this Mac only: no one else sees it. */
          private: z.boolean().optional(),
          /** It must stay private. */
          privateLocked: z.boolean().optional(),
          /** A whole-folder chat started about one file with no map: where it lives is that file. */
          about: z.string().optional(),
          messages: z.number(),
          /** Everything said in it, cut short: only when `all` was asked. */
          said: z.string().optional(),
        }),
      ),
    }),
  },
  /** This person's open tasks across the space: owner is them, status not done or cancelled. */
  "tasks:mine": {
    request: z.object({}).strict(),
    response: z.object({
      tasks: z.array(
        z.object({
          doc: z.string(),
          path: z.array(z.string()),
          index: z.number(),
          status: SectionStatus,
          priority: SectionPriority.optional(),
          due: z.string().optional(),
          /** The address of the tracker issue it's linked to, such as a Linear issue. */
          issue: z.string().optional(),
        }),
      ),
      /** Done or cancelled in the last 7 days, newest first, with when, from the doc's versions. */
      closed: z.array(
        z.object({
          doc: z.string(),
          path: z.array(z.string()),
          index: z.number(),
          status: SectionStatus,
          at: z.string(),
        }),
      ),
    }),
  },
  /** Execute one of `tasks:mine` from the list, its doc not open: the box's Execute, on `agent`. */
  "task:execute": {
    request: z
      .object({
        path: z.string().max(4096),
        section: SectionRef,
        agent: AgentIdSchema.optional(),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("started"), thread: z.string() }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** A done or cancelled task from My tasks, back to Pending. */
  "task:reopen": {
    request: z
      .object({ path: z.string().max(4096), section: z.array(z.string()).max(50) })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** A decision reworded from the Decisions view: kept in this person's words, the old one dropped. */
  "decision:edit": {
    request: z
      .object({
        home: z.string().max(4096),
        id: z.string().max(200),
        decision: z.string().min(1).max(400),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Every decision that holds in the space: its own, its files', and this person's. */
  "decisions:all": {
    request: z.object({}).strict(),
    response: z.object({
      decisions: z.array(
        z.object({
          id: z.string(),
          home: z.string(),
          kind: z.enum(["space", "file", "me"]),
          decision: z.string(),
          quote: z.string().nullable(),
          instead: z.string().nullable(),
          until: z.string().nullable(),
          who: z.string().nullable(),
          at: z.string(),
          doc: z.string().optional(),
          section: z.array(z.string()).optional(),
          everywhere: z.boolean().optional(),
          lapsed: z.boolean().optional(),
          disputes: z
            .object({ id: z.string(), decision: z.string(), who: z.string().nullable() })
            .optional(),
        }),
      ),
    }),
  },
  /** Start a thread on a section with its first message (3.5). */
  /** Runs free now across this host, for a plan waiting for one (Design - Several Plans). */
  "runs:free": {
    request: z.object({}).strict(),
    response: z.object({ free: z.number().int() }),
  },
  "thread:start": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        section: SectionRef,
        message: z.string().min(1).max(100_000),
        /** The agent's command picked from the chat's `/` list, by what runs it (`AgentCommand.invoke`). */
        command: z.string().max(300).optional(),
        /** The agent to run it on; the default agent when left out. */
        agent: AgentIdSchema.optional(),
        /** An action (group 15): Anur writes the first message, and the agent plans first. */
        purpose: z.enum(["build", "check"]).optional(),
        /** Branch (10.5): a new thread whose agent knows that thread's chat up to that item. */
        branch: z.object({ thread: z.string().max(200), upTo: z.int().nonnegative() }).optional(),
        /** Files and folders attached in the composer (10.4). */
        files: z.array(z.string().max(4096)).max(50).optional(),
        /** Mode and model picked before the first message, set when its session opens. */
        options: z
          .array(z.object({ id: z.string().max(100), value: z.string().max(200) }))
          .max(10)
          .optional(),
        /** Asked from the map, as /deeper (smart map 31.5): answered as parts to keep, shown as asked. */
        asked: z.boolean().optional(),
        /** A task run as one step of a plan (33.4): the steps before it and what they made. */
        earlier: z
          .array(
            z.object({
              task: z.string().max(300),
              outcome: z.string().max(40).nullable(),
              note: z.string().max(500),
              reply: z.string().max(4000),
            }),
          )
          .max(20)
          .optional(),
        /** /plan on the map (smart map 31.7): the tasks that get the box done, landed, none run. */
        plan: z.boolean().optional(),
        /** Asked by voice: answered short and plain, to be heard (shared/voice-ask.ts). */
        voice: z.boolean().optional(),
        /** With `voice`: asked on the page, with no map in view to show boxes on. */
        page: z.boolean().optional(),
        /** Kept on this Mac only, out of the folder (owned chats). */
        private: z.boolean().optional(),
        /** Private for good, never made public: a website's chat, or any caller that asks. */
        privateLocked: z.boolean().optional(),
        /** On the whole folder: the file with no map it's about (its path, or a website's address), whose chat it is. */
        about: z.string().min(1).max(4096).optional(),
        /** With `voice`: the ideas offered on the map now and not kept, for the agent to name. */
        seen: z.string().max(3000).optional(),
        /** With `voice`: the person's own How it answers (Settings → Voice), in place of the default. */
        style: z.string().max(VOICE_STYLE_MAX).optional(),
        /** A proposed action this Build runs (Mock 10): the thread that proposed it, and its ID. */
        fromAction: z
          .object({ thread: z.string().max(200), action: z.string().max(200) })
          .optional(),
        /** A plan's step (Design - Several Plans): it waits while every run is in use. */
        capped: z.boolean().optional(),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("started"), thread: ThreadView }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
      /** Every run in use: a plan's step waits for a free one. */
      z.object({ kind: z.literal("waits") }),
    ]),
  },
  /** Send the next message in a thread. */
  "thread:send": {
    request: z
      .object({
        thread: z.string().max(200),
        path: z.string().max(4096),
        /** The doc as the page has it; left out, the doc as saved (a queued message sent while another doc is shown). */
        text: z.string().optional(),
        message: z.string().min(1).max(100_000),
        /** The agent's command picked from the chat's `/` list, by what runs it (`AgentCommand.invoke`). */
        command: z.string().max(300).optional(),
        /** Files and folders attached in the composer (10.4). */
        files: z.array(z.string().max(4096)).max(50).optional(),
        /** Said aloud in voice mode: answered short and plain, to be heard (shared/voice-ask.ts). */
        voice: z.boolean().optional(),
        /** With `voice`: said on the page, with no map in view to show boxes on. */
        page: z.boolean().optional(),
        /** With `voice`: the ideas offered on the map now and not kept, for the agent to name. */
        seen: z.string().max(3000).optional(),
        /** With `voice`: the person's own How it answers (Settings → Voice), in place of the default. */
        style: z.string().max(VOICE_STYLE_MAX).optional(),
        /** With `voice`: how the runs started while talking stand, a line each. */
        runs: z.string().max(2000).optional(),
        /** With `voice`, for a chat no agent has answered in yet: who answers, and its model and thinking level. */
        agent: AgentIdSchema.optional(),
        options: z
          .array(z.object({ id: z.string().max(200), value: z.string().max(500) }))
          .max(8)
          .optional(),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("sent") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /**
   * The agent's MCP servers and whether a run could use each now (38.26), read at most
   * every few minutes; `fresh` reads them again, as after the person signs in.
   */
  "agent:tools": {
    request: z.object({ agent: AgentIdSchema, fresh: z.boolean().optional() }).strict(),
    response: z.object({
      tools: z.array(
        z.object({
          name: z.string().max(300),
          state: z.enum(["ready", "sign-in", "failed", "starting"]),
        }),
      ),
    }),
  },
  /**
   * An agent's mode and model choices, for a thread with no session yet:
   * the last ones seen; asking refreshes them once per run, in the background.
   */
  "agent:options": {
    request: z.object({ agent: AgentIdSchema }).strict(),
    response: z.object({ options: z.array(SessionOption) }),
  },
  /**
   * The agent's choices once these picks are set, as a model picked before a
   * session can bring its own efforts. Read from a throwaway session; not kept.
   */
  "agent:options-with": {
    request: z
      .object({
        agent: AgentIdSchema,
        picks: z.array(z.object({ id: z.string().max(200), value: z.string().max(500) })).max(8),
      })
      .strict(),
    response: z.object({ options: z.array(SessionOption) }),
  },
  /** The commands and skills the agent offers in this window's folder, for the chat's `/` list. */
  "agent:commands": {
    request: z.object({ agent: AgentIdSchema }).strict(),
    response: z.object({ commands: z.array(AgentCommandSchema) }),
  },
  /** The agent's skills, read afresh, for Settings → Agents. */
  "agent:skills": {
    request: z.object({ agent: AgentIdSchema }).strict(),
    response: z.object({ skills: z.array(AgentSkill) }),
  },
  /** Take one of the person's own skills out of the agent: its folder to the Trash, or its link away. */
  "agent:skill-remove": {
    request: z.object({ agent: AgentIdSchema, name: z.string().max(200) }).strict(),
    response: z.object({ error: z.string().nullable() }),
  },
  /** Whether the agent is signed in; asking reads it again, and the answer follows as an event. */
  "agent:auth": {
    request: z.object({ agent: AgentIdSchema }).strict(),
    response: AgentSignIn,
  },
  /** Run one of the agent's sign-ins; it opens the browser, and progress follows as events. */
  "agent:sign-in": {
    request: z.object({ agent: AgentIdSchema, method: z.string().max(100) }).strict(),
    response: z.object({}),
  },
  "agent:sign-in-cancel": {
    request: z.object({ agent: AgentIdSchema }).strict(),
    response: z.object({}),
  },
  /** Move a thread to another agent: its next turn starts there, from its bundle and chat. */
  "thread:agent": {
    request: z.object({ thread: z.string().max(200), agent: AgentIdSchema }).strict(),
    response: z.object({}),
  },
  /** Pick the thread's mode or model; it holds for the thread's session from now on. */
  "thread:option": {
    request: z
      .object({ thread: z.string().max(200), id: z.string().max(100), value: z.string().max(200) })
      .strict(),
    response: z.object({}),
  },
  /** The person picked one of a thread's options; the page has already written its text. */
  "thread:use-option": {
    request: z
      .object({
        thread: z.string().max(200),
        path: z.string().max(4096),
        text: z.string(),
        option: z.string().max(100),
        how: z.enum(["replace", "subsection", "also"]),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** ⌘Z took back an option's use on the page: the thread shows it not picked. */
  "thread:unuse-option": {
    request: z
      .object({
        thread: z.string().max(200),
        path: z.string().max(4096),
        text: z.string(),
        option: z.string().max(100),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Skip a proposed part, or undo that: it folds away, and nothing in the doc changes. */
  "thread:skip-option": {
    request: z
      .object({
        thread: z.string().max(200),
        path: z.string().max(4096),
        text: z.string(),
        option: z.string().max(100),
        skip: z.boolean(),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Dig into one option before picking: the thread asks its agent to work it through. */
  "thread:explore-option": {
    request: z
      .object({
        thread: z.string().max(200),
        path: z.string().max(4096),
        text: z.string(),
        option: z.string().max(100),
        /** A question about the option, asked in the panel. */
        ask: z.string().max(20000).optional(),
        /** As a new thread's: the agent, its mode and model, and files attached. */
        agent: AgentIdSchema.optional(),
        options: z
          .array(z.object({ id: z.string().max(100), value: z.string().max(200) }))
          .max(10)
          .optional(),
        files: z.array(z.string().max(4096)).max(50).optional(),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("started"), thread: ThreadView }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** A person adds files or links as inputs, to a section or one of its threads (10.1). */
  "inputs:add": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        section: SectionRef,
        thread: z.string().max(200).nullable(),
        files: z.array(z.string().max(4096)).max(100),
        links: z.array(z.string().max(4096)).max(100),
      })
      .strict(),
    response: z.union([z.object({ added: z.number() }), z.object({ error: z.string() })]),
  },
  /** Pick files to add as inputs, in the system's open sheet. */
  "inputs:pick-files": {
    request: z.object({}).strict(),
    response: z.object({ files: z.array(z.string()) }),
  },
  /** Past chats on this Mac from the agents switched on, newest first, to attach one. */
  "pastchats:list": {
    request: z.object({}).strict(),
    response: z.object({
      chats: z.array(
        z.object({
          agent: z.enum(["claude-code", "kiro"]),
          id: z.string(),
          title: z.string(),
          folder: z.string().nullable(),
          at: z.string(),
        }),
      ),
    }),
  },
  /** A past chat written out as a Markdown transcript, ready to attach like a file. */
  "pastchats:take": {
    request: z
      .object({ agent: z.enum(["claude-code", "kiro"]), id: z.string().max(4096) })
      .strict(),
    response: Saved,
  },
  /** A chat pasted from the Claude app or claude.ai, kept as a transcript to attach. */
  "pastchats:paste": {
    request: z.object({ text: z.string().min(1).max(20_000_000) }).strict(),
    response: Saved,
  },
  /** Claude's Export data .zip, picked here: its chats, to pick one. */
  "pastchats:open-export": {
    request: z.object({}).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("chats"),
        zip: z.string(),
        chats: z.array(z.object({ id: z.string(), title: z.string(), at: z.string() })),
      }),
      z.object({ kind: z.literal("none") }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** One chat from that export, kept as a transcript to attach. */
  "pastchats:take-export": {
    request: z.object({ zip: z.string().max(4096), id: z.string().max(200) }).strict(),
    response: Saved,
  },
  /** Keep a copied image pasted into a message as a file, so it can be attached like one. */
  "inputs:paste-image": {
    request: z
      .object({
        type: z.string().max(50),
        /** The image's bytes, base64. */
        data: z.string().max(36_000_000),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("saved"), path: z.string() }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /**
   * An attached image as a small picture, for its card. `path` is where the file is: anywhere
   * on disk before its message is sent, in the folder after.
   */
  "inputs:picture": {
    request: z.object({ path: z.string().max(4096) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("picture"), dataUrl: z.string() }),
      z.object({ kind: z.literal("none") }),
    ]),
  },
  /** The inputs new threads on a section receive: picked up by earlier threads on it or above (4.4). */
  "inputs:list": {
    request: z
      .object({ path: z.string().max(4096), text: z.string(), section: SectionRef })
      .strict(),
    response: z.object({
      inputs: z.array(
        z.object({
          id: z.string(),
          thread: z.string(),
          source: z.string(),
          label: z.string(),
          trust: z.enum(["trusted", "untrusted"]),
          /** Its content stays on the device that read it, out of `.anur/`. */
          local: z.boolean(),
        }),
      ),
    }),
  },
  /**
   * A section's links (8.3): where its links go, which a new thread there
   * reads too, and which sections link to it, across the folder.
   */
  "links:of": {
    request: z
      .object({ path: z.string().max(4096), text: z.string(), section: SectionRef })
      .strict(),
    response: z.object({
      out: z.array(
        z.object({
          /** The doc it points to; null when broken. */
          doc: z.string().nullable(),
          heading: z.string().nullable(),
          /** As written, for a broken one. */
          written: z.string(),
        }),
      ),
      into: z.array(z.object({ doc: z.string(), path: z.array(z.string()) })),
    }),
  },
  /**
   * A section's history (group 5): its versions newest first, and in a git
   * repo the commits that changed it, each with the section's text.
   */
  "history:list": {
    request: z
      .object({ path: z.string().max(4096), text: z.string(), section: SectionRef })
      .strict(),
    response: z.object({
      versions: z.array(
        z.object({
          id: z.string(),
          at: z.string(),
          cause: z.string(),
          summary: z.string(),
          text: z.string(),
          thread: z.string().nullable(),
        }),
      ),
      commits: z.array(
        z.object({
          hash: z.string(),
          at: z.string(),
          author: z.string(),
          subject: z.string(),
          text: z.string(),
        }),
      ),
    }),
  },
  /** A person restored a version of one section: recorded as a "restore" version (5.3). */
  "history:restored": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        section: z.array(z.string()).max(50),
        from: z.string(),
      })
      .strict(),
    response: z.object({}),
  },
  /**
   * Use all (9.4): the page has used the open doc's edits (`open`, its text
   * before and after); main uses the rest in their files and notes it once.
   */
  "thread:use-all": {
    request: z
      .object({
        thread: z.string(),
        open: z
          .object({
            path: z.string(),
            before: z.string(),
            after: z.string(),
            sections: z.array(z.array(z.string())),
          })
          .nullable(),
      })
      .strict(),
    response: z.object({ used: z.number(), kept: z.array(z.string()) }),
  },
  /** One Undo for a Use all (9.5); `open` is the open doc's text now. */
  "thread:undo-all": {
    request: z
      .object({
        thread: z.string(),
        id: z.string(),
        open: z.object({ path: z.string(), text: z.string() }).nullable(),
      })
      .strict(),
    response: z.union([
      z.object({ kind: z.literal("undone"), left: z.array(z.string()) }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /**
   * A person decides on a finding (16.1): keep it (perhaps reworded) or drop
   * it; or adds one, such as from a Check's verdict (16.2), kept at once.
   */
  "finding:decide": {
    request: z
      .object({
        thread: z.string(),
        id: z.string().optional(),
        status: z.enum(["kept", "dropped"]).optional(),
        claim: z.string().max(600).nullable().optional(),
        /** How far a kept one reaches (18.3); kept again with another scope, it moves. */
        scope: z.enum(["section", "doc", "folder", "everywhere"]).optional(),
        add: z.object({ claim: z.string().max(600), source: z.string().nullable() }).optional(),
      })
      .strict(),
    response: z.union([
      z.object({ kind: z.literal("ok") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** The findings kept on a section and above it, for Think's list (16.1). */
  "findings:list": {
    request: z
      .object({ path: z.string().max(4096), text: z.string(), section: SectionRef })
      .strict(),
    response: z.object({
      findings: z.array(
        z.object({
          id: z.string(),
          thread: z.string(),
          claim: z.string(),
          source: z.string().nullable(),
          section: z.string(),
          by: z.enum(["source", "person"]).optional(),
          quote: z.string().nullable().optional(),
          who: z.string().nullable().optional(),
          instead: z.string().nullable().optional(),
          until: z.string().nullable().optional(),
          at: z.string().optional(),
          /** Why it needs a look and no longer carries (18.2); null while it holds. */
          lapsed: z.enum(["until", "gone"]).nullable().optional(),
          /** For one only committed: the home it's in, to keep or drop it. */
          home: z.string().optional(),
          /** Only this person sees it: kept in `.anur/personal/` or in a private chat of theirs. */
          private: z.boolean().optional(),
          /** Another decision here that disagrees with it (18.4), and where that one lives. */
          disputed: z
            .object({
              id: z.string(),
              claim: z.string(),
              who: z.string().nullable(),
              thread: z.string(),
              home: z.string().optional(),
            })
            .nullable()
            .optional(),
        }),
      ),
    }),
  },
  /** A decision that needs a look (18.2): keep it again, keep it for the doc, or drop it. */
  "decision:revise": {
    request: z
      .object({
        thread: z.string().max(200),
        home: z.string().max(4096).optional(),
        id: z.string().max(200),
        action: z.enum(["keep", "doc", "drop"]),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("ok") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** A person removes an input: it no longer reaches new threads (4.4). */
  "inputs:remove": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        thread: z.string().max(200),
        input: z.string().max(100),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Anur in the person's Claude Code (6.1, 6.2): whether it's added and up to date. */
  "skill:status": {
    request: z.object({}).strict(),
    response: z.object({
      added: z.boolean(),
      dismissed: z.boolean(),
      claude: z.boolean(),
      current: z.boolean(),
    }),
  },
  /** Add, update, remove, or say Not now to the first-launch card. */
  "skill:act": {
    request: z.object({ action: z.enum(["add", "update", "remove", "dismiss"]) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("done") }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** The folder's task reports from Claude Code, newest first (group 21). */
  "tasks:list": {
    request: z.object({}).strict(),
    response: z.object({ reports: z.array(TaskReportView) }),
  },
  /** One task report, for its tab. */
  /** The person's answer on a change that might go against a decision (24.1). */
  "tasks:against": {
    request: z
      .object({
        id: z.string().max(200),
        target: z.string().max(64),
        answer: z.enum(["does", "doesnt"]),
      })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  "tasks:get": {
    request: z.object({ id: z.string().max(200) }).strict(),
    response: z.object({ report: TaskReportView.nullable() }),
  },
  /** The repos in this folder's system, as folder-relative dirs, for the files panel's Repos section. */
  "system:repoDirs": {
    request: z.object({}).strict(),
    response: z.object({
      repos: z.array(z.object({ dir: z.string(), copyOf: z.string().nullable() })),
    }),
  },
  /** The public GitHub repo this folder's threads would be committed to, if any (18.13). */
  "anur:publicRepo": {
    request: z.object({}).strict(),
    response: z.object({ folder: z.string().nullable(), repo: z.string().nullable() }),
  },
  /** Whether to offer Engineering for this window's folder: its code repos, and whether it's on. */
  "engineering:offer": {
    request: z.object({}).strict(),
    response: z.object({ folder: z.string().nullable(), repos: z.number(), on: z.boolean() }),
  },
  /** The `anur` plugin's task hooks in the person's Claude Code (group 21). */
  "taskHooks:status": {
    request: z.object({}).strict(),
    response: z.object({ claude: z.boolean(), added: z.boolean(), current: z.boolean() }),
  },
  /** Add the task hooks to Claude Code, or remove them. */
  "taskHooks:act": {
    request: z.object({ action: z.enum(["add", "remove"]) }).strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("done") }),
      z.object({ kind: z.literal("failed"), reason: z.string() }),
    ]),
  },
  /** Stop the thread's running turn. */
  /** Which of these threads land their edits as they come: their mode acts without asking. */
  "thread:lands": {
    request: z.object({ threads: z.array(z.string().max(200)).max(50) }).strict(),
    response: z.object({ lands: z.array(z.string()) }),
  },
  "thread:stop": {
    request: z.object({ thread: z.string().max(200) }).strict(),
    response: z.object({}),
  },
  /**
   * A plan's held step skipped or done by hand (38.11): its status and line, written as a
   * run's are, by the page when the doc is open and into the file when it isn't.
   */
  "thread:step-status": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        section: z.array(z.string().max(500)).max(20),
        status: SectionStatus.nullable(),
        result: z.string().max(2000).nullable(),
      })
      .strict(),
    response: z.object({}),
  },
  /**
   * The open doc's plan, kept on this Mac (38.8): the plan as the window gave it, with each
   * step's section ID; null when none is kept, or another window holds it.
   */
  "plan:load": {
    request: z.object({ path: z.string().max(4096) }).strict(),
    response: z.object({ plan: z.string().max(2_000_000).nullable() }),
  },
  /** Keep the open doc's plan as the window has it now; null when it has none. */
  "plan:save": {
    request: z
      .object({ path: z.string().max(4096), plan: z.string().max(2_000_000).nullable() })
      .strict(),
    response: z.object({}),
  },
  /** This window in front, as a notification's click brings it (38.24). */
  "window:front": {
    request: z.object({}).strict(),
    response: z.object({}),
  },
  /** The open doc's previews, each part with its section's heading path in `text`. */
  "preview:list": {
    request: z.object({ path: z.string().max(4096), text: z.string() }).strict(),
    response: z.object({ previews: z.array(PreviewView) }),
  },
  /** What is left of a thread's preview of the doc, after a person rejected or applied parts of it. */
  "preview:update": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        thread: z.string().max(200),
        parts: z.array(PreviewPart).max(500),
      })
      .strict(),
    response: z.object({}),
  },
  /**
   * Unsaved typing clashed with a change made outside Anur: keep the
   * person's version as a "your unsaved edit" preview on its section (3.10).
   */
  "preview:unsaved": {
    request: z
      .object({ path: z.string().max(4096), text: z.string(), proposed: z.string() })
      .strict(),
    response: z.object({ ok: z.boolean() }),
  },
  /** Before an Apply lands: its version, written to History first (3.9). */
  "preview:apply": {
    request: z
      .object({
        path: z.string().max(4096),
        text: z.string(),
        thread: z.string().max(200),
        section: z.string().max(200),
        applied: z.string(),
      })
      .strict(),
    response: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("ok") }),
      z.object({ kind: z.literal("refused"), reason: z.string() }),
    ]),
  },
  /** The person's answer to one of the agent's own prompts; null declines. */
  "thread:permission": {
    request: z
      .object({ request: z.string().max(300), option: z.string().max(300).nullable() })
      .strict(),
    response: z.object({}),
  },
} as const;

/** Events main sends to a window. */
export const ipcEvents = {
  /** This window's folder changed, as when opened from the menu. */
  "folder:changed": FolderState.nullable(),
  /** Docs moved or renamed outside Anur, as by an agent's shell: each kept its ID; tabs follow it. */
  "docs:moved": z.object({
    docs: z.array(z.object({ from: z.string(), to: z.string() })),
    folder: FolderState,
  }),
  /** A space starts or finishes opening in this window: its name, or null once it's open. */
  "folder:opening": z.object({ name: z.string().nullable() }),
  /** A note for the person about the space, shown once: as a folder that opened as part of one. */
  "app:notice": z.object({ text: z.string() }),
  /** A plugin's item in the status bar, and its panel; null removes it. */
  "plugin:status": z.object({ plugin: z.string(), status: PluginStatusSchema.nullable() }),
  /** A plugin's panel changed, or went with its plugin (null). */
  "plugin:panel": z.object({ plugin: z.string(), panel: PluginPanelSchema.nullable() }),
  /** The folder's task trackers, a sign-in or a linked issue changed: ask `tracker:view` again. */
  "tracker:changed": z.object({}),
  /** A note from a plugin, shown once. */
  "plugin:notify": z.object({
    plugin: z.string(),
    text: z.string(),
    tone: z.enum(["info", "warn"]),
  }),
  /** Someone's people note changed in the open folder, this Mac's own included: read the list again. */
  "people:changed": z.object({}),
  /** An agent was switched on or off, in any window. */
  "agents:changed": z.object({}),
  /** A plugin was installed, updated or removed, in any window: ask `market:list` again. */
  "plugins:changed": z.object({}),
  /** The open doc changed outside Anur: its new text, or that it is gone or no longer readable. */
  "doc:changed": z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("changed"), path: z.string(), text: z.string(), hash: z.string() }),
    z.object({ kind: z.literal("gone"), path: z.string() }),
    z.object({ kind: z.literal("unreadable"), path: z.string(), reason: z.string() }),
  ]),
  /** A menu-bar command for the window's page and tabs. */
  "app:command": z.object({
    command: z.enum([
      "tab-new",
      "tab-close",
      "tab-reopen",
      "back",
      "forward",
      "tab-next",
      "tab-prev",
      "updates",
      "print",
      "report-bug",
      // Help > Map Shortcuts: the map does what the key would.
      "map-add-under",
      "map-add-below",
      "map-rename",
      "map-delete",
      "map-focus",
      "map-focus-up",
    ]),
  }),
  /** Insert in the menu bar: put this block where the page's cursor is. */
  "editor:insert": z.object({ id: z.enum(INSERT_IDS) }),
  /** A task report arrived in the window's folder (group 21). */
  "tasks:changed": z.object({}),
  /** The folder's repos changed on disk: the system tab reads them again (20.8). */
  "system:changed": z.object({}),
  /** The agent connected, or couldn't, and why. */
  "agent:status": AgentStatus,
  /** An agent's sign-in changed, or a sign-in moved on. */
  "agent:auth": AgentSignIn,
  /** An agent's mode and model choices were read again. */
  "agent:options": z.object({ agent: AgentIdSchema, options: z.array(SessionOption) }),
  /** What an agent offers in this window's folder was listed, or changed. */
  "agent:commands": z.object({ agent: AgentIdSchema, commands: z.array(AgentCommandSchema) }),
  /** Put this text on the open doc's page, as a Revert asks; the page saves it. */
  "doc:replace": z.object({ path: z.string(), text: z.string() }),
  /** Links in the open doc to write again after docs moved; the page does it, so ⌘Z undoes it. */
  "links:rewrite": z.object({
    path: z.string(),
    was: z.string(),
    moves: z.array(z.object({ from: z.string(), to: z.string() })),
    before: z.array(z.string()),
    after: z.array(z.string()),
  }),
  /** An agent in a terminal asked to show a doc (6.7, 6.9): open it, at a section if given. */
  "app:open-doc": z.object({
    path: z.string(),
    section: z.string().nullable(),
    /** A map made from a chat opens as its map. */
    view: z.literal("map").optional(),
    /** Asked from outside Anur (an anur:// link, Finder): its own tab, never the one in front. */
    outside: z.boolean().optional(),
  }),
  /** A Core feature was switched on or off, in this window or another. */
  "features:changed": FeatureFlagsSchema,
  /** Where updates stand changed, as when a new version finished downloading. */
  "app:update-state": UpdateState,
  /** A doc's previews changed, as when a thread's turn ended with edits. */
  "preview:changed": z.object({ path: z.string() }),
  /** A new map's text while a chat's Write of it is still coming; null when the Write ends. */
  "preview:draft": z.object({ path: z.string(), thread: z.string(), text: z.string().nullable() }),
  /** A folder's page tried to leave for a website and was stopped: its frame shows it again. */
  "page:left": z.object({}),
  /** A website for a new tab: one a website in a tab opened, or an agent's, which opens behind the tab in front. */
  /** A kept page to draw while it's behind, for an agent's screenshot (web-read.ts); off again after. */
  "web:wake": z.object({
    contents: z.number().int(),
    on: z.boolean(),
    /** For a key: the page takes the focus for the action; the person's focus comes back after. */
    focus: z.boolean().optional(),
  }),
  "web:open": z.object({
    url: z.string(),
    behind: z.boolean().optional(),
    /** The chat that opened it, whose tab group it joins; a terminal agent's is "Claude Code". */
    by: z.object({ thread: z.string(), name: z.string() }).optional(),
  }),
  /** A doc's map marks changed outside the window, as when an agent set a status. */
  "map:marks-changed": z.object({ path: z.string() }),
  /**
   * A run set its box's status (31.6) while the doc is open: the page writes it
   * into the heading, as a status set on the map, so it never clashes with the
   * page's own unsaved text on disk.
   */
  "map:set-status": z.object({
    path: z.string(),
    section: z.array(z.string()),
    status: SectionStatus.nullable(),
    /** The run's result line for the box (38.13), written at the end of its own text. */
    result: z.string().max(2000).nullable().optional(),
  }),
  /**
   * An agent asked for one of the app's actions (`anur_run_action`): the page runs it as a
   * told line's is run, and answers with `actions:done`. Boxes are by their headings.
   */
  "actions:run": z.object({
    id: z.string(),
    action: z.string(),
    value: z.string().nullable(),
    text: z.string().nullable(),
    boxes: z.array(z.string()),
  }),
  /** A thread changed: all of it, or a reply arriving piece by piece. */
  "thread:event": z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("thread"), path: z.string(), thread: ThreadView }),
    z.object({ kind: z.literal("text"), thread: z.string(), turn: z.string(), text: z.string() }),
    z.object({
      kind: z.literal("tool"),
      thread: z.string(),
      turn: z.string(),
      toolUse: z.string(),
      title: z.string(),
      status: z.string(),
    }),
    z.object({
      kind: z.literal("permission"),
      thread: z.string(),
      request: z.string(),
      title: z.string(),
      options: z.array(z.object({ id: z.string(), name: z.string(), kind: z.string() })),
      /** The agent's plan, when it asks to leave plan mode and carry it out (15.2). */
      plan: z.string().nullable().optional(),
    }),
  ]),
} as const;

export type Channel = keyof typeof ipcContract;
export type Request<C extends Channel> = z.input<(typeof ipcContract)[C]["request"]>;
export type Response<C extends Channel> = z.output<(typeof ipcContract)[C]["response"]>;
export type EventName = keyof typeof ipcEvents;
export type EventPayload<E extends EventName> = z.output<(typeof ipcEvents)[E]>;

export const CHANNELS = Object.keys(ipcContract) as Channel[];

export function isChannel(name: unknown): name is Channel {
  return typeof name === "string" && Object.hasOwn(ipcContract, name);
}

export function isEvent(name: unknown): name is EventName {
  return typeof name === "string" && Object.hasOwn(ipcEvents, name);
}

/** What the preload exposes on `window.anur`. */
export type AnurBridge = {
  call<C extends Channel>(channel: C, request: Request<C>): Promise<Response<C>>;
  /** Listen for an event from main; returns a function that stops listening. */
  on<E extends EventName>(event: E, listener: (payload: EventPayload<E>) => void): () => void;
  /** Where a file dropped from Finder lives on disk; "" for one that isn't on disk. */
  pathOf(file: File): string;
};
