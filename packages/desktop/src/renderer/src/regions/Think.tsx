import { ServiceIcon, serviceOf, servicesNamed } from "../icons/services/index.tsx";
import { asOneStep, chatDid } from "../editor/map-history.ts";
import { whoMarks } from "../layout/who-marks.ts";
import { inlineRuns } from "../layout/inline-markdown.ts";
import { editsLand } from "../../../shared/edits-land.ts";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { choicePress } from "../layout/map-acts.ts";
import {
  FOLDER_DOC,
  SYSTEM_DOC,
  samePath,
  type EarlierStep,
  type SectionNode,
  type SectionTree,
  RUNS_AT_ONCE,
  tasksUnder,
  usageLimit,
  commandOf,
} from "@anur/core";
import { aboutName, RecentThreads, ScopeChip, type ScopeChoice } from "./ThinkScope.tsx";
import type {
  AgentRow,
  AgentSignIn,
  SessionOption,
  AgentStatus,
  ThreadItem,
  ThreadView,
  PreviewView,
} from "../../../shared/ipc-contract.ts";
import { AGENTS, runsThreads, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import { namedPath, provideActions, type ActionCall } from "../layout/actions.ts";
import { sectionsOf } from "../editor/sections.ts";
import { mergeLanded } from "../layout/landed-notes.ts";
import { toBase64 } from "../editor/images/image-widget.ts";
import { landedUndo } from "../editor/landed-undo.ts";
import { AgentMark } from "./AgentMark.tsx";
import { useFeatures } from "../features.ts";
import { formatTokens } from "../layout/tokens.ts";
import {
  appendToSection,
  nestedSection,
  putOption,
  renameSection,
} from "../editor/section-range.ts";
import type { EditorView } from "@codemirror/view";
import { Markdown } from "./Markdown.tsx";
import { sentWhen } from "./thread-time.ts";
import {
  back as tabBack,
  cycle as tabCycle,
  close as tabClose,
  forget as tabForget,
  frontChat,
  loadTabs,
  openBehind,
  openHere,
  openNew,
  prune as tabPrune,
  saveTabs,
  stripShown,
  swap as tabSwap,
  type ChatTabs,
} from "./chat-tabs.ts";
import { ChatTabStrip, type SideTab } from "./ChatTabStrip.tsx";
import {
  cardFollows,
  exploresPath,
  foldSteps,
  partParent,
  runningStep,
  toolLabel,
  boxOfOption,
  taskLine,
  waits,
} from "./thread-steps.ts";
import { countOf, Icon, type Attachment, openFile, FileCard } from "./think-parts.tsx";
import { queue, sendingQueued, setQueued, showDoc, useQueued } from "../layout/queued.ts";
import { sendQueuedAway } from "../layout/queued-send.ts";
import { SectionHistory, ChangeSet } from "./SectionHistory.tsx";
import { CheckCard, FindingCard, PlanCard } from "./ThinkCards.tsx";
import { Composer } from "./Composer.tsx";
import { PanelView } from "./PanelView.tsx";
import { checkState } from "../layout/check-state.ts";
import {
  canExecute,
  currents,
  holdAt,
  stuck,
  waitingAt,
  planLines,
  planSummary,
  recheck,
  skipChecked,
  plans,
  planSays,
  usePlans,
  going,
  holding,
  requeue,
  type PlanLine,
  type TaskRun,
} from "../layout/task-run.ts";
import { planNews } from "../layout/plan-news.ts";
import { usePlanDocs } from "../layout/plan-docs.ts";
import { toolProblems, type ToolState } from "../layout/tool-check.ts";
import {
  adoptAdded,
  chatPlan,
  controlPlan,
  executeBox,
  keep,
  lostSteps,
  nextReset,
  passed,
  relocate,
  restore,
  retried,
  retryDue,
  runFromHere,
  tick,
  whyHeld,
  withPlan,
  type At,
} from "../layout/plan-control.ts";

/** Docs that are no file (the whole folder, the system map): their plans step only in front. */
const VIRTUAL_DOCS = new Set([FOLDER_DOC, SYSTEM_DOC]);

/** Said on the map where the person looks, and by voice. */
function mapNote(detail: string) {
  window.dispatchEvent(new CustomEvent("anur:map-note", { detail }));
}
import { PlanBar, StepControls, ToolCheckCard } from "./PlanBar.tsx";
import { openWebLink } from "./open-link.ts";
import { saveOpenDocs } from "../editor/Page.tsx";
import { sentAction, sentCommand, type NameCommand } from "../layout/name-command.ts";
import type { SlashAction } from "../layout/slash-list.ts";
import { useAgentCommands } from "./SlashList.tsx";
import { told, toldElsewhere } from "../layout/action-told.ts";
import { VOICE_EFFORT } from "../../../shared/voice-ask.ts";
import { loadVoiceStyle } from "./voice-pref.ts";
import {
  type ThreadState,
  GroupedThreads,
  PURPOSE,
  ThreadFold,
  ThreadList,
  ThreadMenuContext,
  EXECUTE_TIP,
  FACT_TIP,
} from "./ThreadList.tsx";
import { PrivacyLock } from "./PrivacyLock.tsx";
import { useKeptWord } from "./kept-open.ts";
import { PanelMenu, PointMenu } from "./PanelMenu.tsx";
import { BackIcon, LockIcon, MoreIcon, PlusIcon, UnlockIcon } from "./Icons.tsx";
import { PrivateMark } from "./PrivateMark.tsx";
import { aboutParts, openPart } from "../layout/about-line.ts";
import { chatsOfBox } from "../layout/file-chats.ts";
import {
  turnAgent,
  openAgents,
  AgentPicker,
  withPicks,
  modelsUnlisted,
  OptionsPicker,
  SignInCard,
} from "./AgentPicker.tsx";
import { AgentChoices, useAgentChoices } from "./AgentChoices.tsx";
import { keepPick, keptFor } from "./agent-picks-pref.ts";
import { Working, whoLabel, AgentReply, StepsFold } from "./AgentReply.tsx";
import { useThreads } from "./useThreads.ts";
import { landedUnchanged, setsToLand } from "../layout/land-tasks.ts";
import { voiceChat } from "../layout/voice-chat.ts";
import { withSent } from "./thread-events.ts";
import { useNewChatPrivacy } from "./new-chat-privacy-pref.ts";
import { chatsAlwaysPrivate, useWebConnect } from "../web-host.ts";
import { Disagreements } from "./Disagreements.tsx";
import { EditCard, ChangeRow } from "./OfferRows.tsx";
import { openConnect } from "./ConnectWindow.tsx";
import { keyLabel, modHeld } from "../keys.ts";
import { waitingEdits } from "../layout/waiting-edits.ts";

/**
 * The Think panel (task 3.5): the section the cursor is in, its text as it
 * stands, and its threads. Each thread is its own chat with the person's
 * agent, started from this section. What the agent reads isn't listed:
 * it was more than a thread needs on screen.
 */

/** The last open-thread request acted on: Think remounts with the tab, and a request opens once. */
let handledRequest = 0;

/**
 * What shows beside this panel's own tabs, so a space chat stays in sight across files
 * (2026-12-24; Mock - Space Chat Across Tabs, B): the space's open chats while a file's
 * chats show, or the file in front while a space chat shows.
 */
export type BesideTabs = {
  space: {
    ids: readonly string[];
    text: () => string;
    open: (id: string) => void;
    close: (id: string) => void;
  } | null;
  /** `shown`: the person has been to this file's chats, so they have a tab here. */
  file: { path: string; shown: boolean; open: () => void } | null;
};

/** The chat in front of each file's own tabs when last seen, for its tab beside a space chat. */
const frontSeen = new Map<string, { title: string; chat: ThreadView | null }>();

/** Past this share of the window grown since the first turn, a chat's ring says it has grown long (4.9). */
const START_FRESH_AT = 0.4;

/**
 * How full the thread's context is, as a ring beside the pickers, as in Claude's apps.
 * Grown long (4.9), it turns amber and says so: Start fresh is in the chat's menu.
 */
function ContextRing({
  tokens,
}: {
  tokens: { context: number; first: number; window: number | null };
}) {
  if (!tokens.window) return null;
  const share = Math.min(1, tokens.context / tokens.window);
  const long = (tokens.context - tokens.first) / tokens.window > START_FRESH_AT;
  const r = 6;
  const around = 2 * Math.PI * r;
  const label = `${String(Math.round(share * 100))}% context: ${formatTokens(tokens.context)} of ${formatTokens(tokens.window)}${long ? ". This chat has grown long: Start fresh is in its ••• menu" : ""}`;
  return (
    <span
      className={long ? "think-ring long" : "think-ring"}
      // Said on hover by styles/chat.css: a title shows no tooltip in the Mac app.
      data-tip={label}
      aria-label={label}
      role="img"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <circle className="think-ring-track" cx="8" cy="8" r={r} />
        <circle
          className="think-ring-fill"
          cx="8"
          cy="8"
          r={r}
          strokeDasharray={`${String(around * Math.max(share, 0.02))} ${String(around)}`}
          transform="rotate(-90 8 8)"
        />
      </svg>
    </span>
  );
}

/** Rows dragged from the files panel carry their full paths under this type (see FileTree). */
const PANEL_PATHS = "application/x-anur-files";

/** Under a person's message, on hover, as in Claude chat: when, and Copy. */
function MineActions({ text, at }: { text: string; at: string | null }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="think-mine-actions">
      {at ? (
        <time dateTime={at} title={new Date(at).toLocaleString()}>
          {sentWhen(at)}
        </time>
      ) : null}
      <button
        type="button"
        aria-label={copied ? "Copied" : "Copy"}
        title={copied ? "Copied" : "Copy"}
        onClick={() => {
          void anur.call("clipboard:write", { text }).then(() => {
            setCopied(true);
            setTimeout(() => {
              setCopied(false);
            }, 1500);
          });
        }}
      >
        <Icon name={copied ? "copied" : "copy"} />
      </button>
    </div>
  );
}

/** Where each thread was left, by ID: kept while Think comes and goes, as the map and page swap. */
const chatScroll = new Map<string, { top: number; atEnd: boolean }>();

/** Threads under a box shown before "Show more". */
const UNDER_SHOWN = 3;

/** Where Think keeps which word of the grey line is open. */
const ABOUT_OPEN = "anur.think.about-open";

/** Anur's actions in the chat's `/` list, in the order the map's list has them. */
const ACTIONS: readonly SlashAction[] = [
  { run: "deeper", word: "/deeper", says: "Break it into smaller ideas" },
  { run: "check", word: "/fact-check", says: FACT_TIP },
  { run: "plan", word: "/plan", says: "List the tasks to get it done" },
  { run: "build", word: "/execute", says: EXECUTE_TIP },
];
const NO_ACTIONS: readonly SlashAction[] = [];

/** Counts starts, so each new chat's stand-in has an id of its own. */
let startCount = 0;

export function Think({
  docPath,
  docText,
  tree,
  section,
  writable,
  request,
  onJump,
  page,
  noun = "section",
  view = "map",
  extra = null,
  scope = null,
  space = "",
  files = true,
  shared = true,
  alwaysPrivate = false,
  about = null,
  onStarted,
  steps = true,
  beside = null,
}: {
  /** The other side's tabs, drawn in this panel's strip (Mock - Space Chat Across Tabs). */
  beside?: BesideTabs | null;
  /**
   * This panel steps the window's plans (Design - Several Plans), every plan of the folder.
   * The main panel and the system map's never show together, so both do; a panel shown beside
   * another would say false, so no step starts twice.
   */
  steps?: boolean;
  /** A new chat has started here: App hands it the website's tab it was started on. */
  onStarted?: ((thread: { id: string; title: string }) => void) | undefined;
  /**
   * On the whole folder: the file with no map that's open and picked (its path, or
   * a website's address). Its own chats are listed, and a new chat is started about it.
   */
  about?: string | null;
  /** New chats are private for good, as where the person's own data may be (a website's tab). */
  alwaysPrivate?: boolean;
  /**
   * Chats live in a folder teammates may share: each has an owner, and can be
   * made private. The web map's are this browser's own, so neither applies.
   */
  shared?: boolean;
  /** The open folder's path: unsent text is kept per folder, as two can hold the same doc. */
  space?: string;
  /** Files, folders and past chats to attach or drop: none on the web map, which has no disk (32.4). */
  files?: boolean;
  /**
   * What a new thread is about: this section, this doc or the whole folder,
   * shown as a chip in the box; with it, the list ends in Recent, every
   * thread in the folder. The system map's Think has none.
   */
  scope?: ScopeChoice | null;
  /** The page's own view: the section's text is edited here through it. */
  page: () => EditorView | null;
  /** What a section is called here: a doc's section, or a repo or part on the system map (29.1). */
  noun?: string;
  /** The view beside it, for its words: a box on the map, a section on the page. */
  view?: "page" | "map";
  /** More of what this box is built from, below its threads, such as a box's calls (29.8). */
  extra?: React.ReactNode;
  docPath: string | null;
  docText: () => string;
  tree: SectionTree | null;
  section: SectionNode | null;
  writable: boolean;
  /** A thread to open now, as "Keep discussing" on a preview asks. */
  request: { thread: string; n: number; behind?: boolean } | null;
  /** Scroll the page to a section, by its index in the tree. */
  onJump: (index: number) => void;
}) {
  const webConnect = useWebConnect();
  const features = useFeatures();
  const part = view === "map" ? "box" : "section";
  // An option picked on the map: its card in the open thread comes into view,
  // marked for a moment, so Use this is one click away.
  useEffect(() => {
    const onOption = (e: Event) => {
      const { option, action } = (e as CustomEvent<{ option?: string; action?: string }>).detail;
      const selector = option
        ? `[data-option="${CSS.escape(option)}"]`
        : action
          ? `.think-proposed-action[data-action="${CSS.escape(action)}"]`
          : null;
      if (!selector) return;
      // The thread may still be drawing when the map asks: look again a few
      // times before giving up.
      let tries = 0;
      const find = () => {
        const card = document.querySelector<HTMLElement>(selector);
        if (!card) {
          if (++tries < 12) window.setTimeout(find, 150);
          return;
        }
        card.scrollIntoView({ block: "center", behavior: "smooth" });
        card.classList.add("flash");
        window.setTimeout(() => {
          card.classList.remove("flash");
        }, 1600);
      };
      find();
    };
    window.addEventListener("anur:show-option", onOption);
    return () => {
      window.removeEventListener("anur:show-option", onOption);
    };
  }, []);
  const {
    threads: listed,
    setThreads,
    prompts,
    setPrompts,
    reload,
    loading,
  } = useThreads(docPath, docText);
  // The space's open chats, while a file's chats show: listed here only for their tabs.
  const spaceIds = beside?.space?.ids ?? [];
  const spaceText = beside?.space?.text;
  const { threads: spaceChats } = useThreads(
    spaceIds.length > 0 ? FOLDER_DOC : null,
    spaceText ?? (() => ""),
  );
  // A kept option stays kept, its box deleted or not; ⌘Z on the Keep takes it back (map-delete.ts).
  const threads = listed;
  // On the whole folder, a file with no map lists only the chats started about it,
  // and the space only its own; any chat still opens wherever it's asked for.
  const boxThreads = useMemo(() => chatsOfBox(threads, docPath, about), [threads, docPath, about]);
  /** Closed threads on this section, shown on a click (11.3). */
  const [showClosed, setShowClosed] = useState(false);
  /** Which word of the grey line is open, the same on every box, kept in this browser: none at first. */
  const [aboutKept, setAboutKept] = useKeptWord(ABOUT_OPEN);
  /** How many changes the box in view has, once its history is read. */
  const [changes, setChanges] = useState<{ key: string | null; n: number }>({ key: null, n: 0 });
  /** Tabs closed lately on this doc, newest first, for the strip's list. */
  const [closedTabs, setClosedTabs] = useState<string[]>([]);
  /** The chats open as tabs on this doc, one in front (chat-tabs.ts). */
  /** The chat Run all's last step ran in, whose tab its next step takes; null once its tab is closed. */
  /** Each plan's tab: the chat its steps run in, by the plan's ID (Design - Several Plans). */
  const planTabs = useRef(new Map<string, string | null>());
  /** Whether chats start private now: a new plan keeps it, wherever its doc is later. */
  const privateNow = useRef(false);
  const [tabs, setTabs] = useState<ChatTabs>(() =>
    docPath ? loadTabs(window.localStorage, docPath) : { tabs: [null], front: 0 },
  );
  const tabsNow = useRef(tabs);
  tabsNow.current = tabs;
  const open = frontChat(tabs);
  // Whether a chat is open here, for the tips (layout/use-tips.ts): ask points at its message box.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("anur:chat-open", { detail: open !== null }));
  }, [open]);
  useEffect(
    () => () => {
      window.dispatchEvent(new CustomEvent("anur:chat-open", { detail: false }));
    },
    [],
  );
  /** A chat clicked: in this tab, as before tabs; null is the box's chats (←). */
  const setOpen = useCallback((v: string | null | ((o: string | null) => string | null)) => {
    setTabs((st) => {
      const cur = frontChat(st);
      const next = typeof v === "function" ? v(cur) : v;
      if (next === cur) return st;
      return next === null ? tabBack(st) : openHere(st, next);
    });
  }, []);
  /** A chat row clicked: in this tab, or ⌘-clicked, in a tab behind it. */
  const openChat = useCallback(
    (id: string, behind = false) => {
      if (behind) setTabs((st) => openBehind(st, id));
      else setOpen(id);
    },
    [setOpen],
  );
  // The tabs open on each doc are kept on this Mac, so a restart opens them again.
  const openFor = useRef(docPath);
  useEffect(() => {
    if (openFor.current !== docPath) {
      openFor.current = docPath;
      setTabs(docPath ? loadTabs(window.localStorage, docPath) : { tabs: [null], front: 0 });
      setClosedTabs([]);
      return;
    }
    if (docPath) saveTabs(window.localStorage, docPath, tabs);
  }, [docPath, tabs]);
  /** A faint option opened here with ⌘-click (31.12): its chats and a box to ask about it. */
  const [optHome, setOptHome] = useState<{ thread: string; option: string } | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ thread: string; option: string } | null>).detail;
      if (d) setOpen(null);
      setOptHome(d);
    };
    window.addEventListener("anur:option-home", on);
    return () => {
      window.removeEventListener("anur:option-home", on);
    };
  }, []);
  // ⌘-click on a box: its own chats, not a chat left open from another box.
  useEffect(() => {
    const home = () => {
      setTabs((st) => openNew(st));
      setOptHome(null);
    };
    window.addEventListener("anur:open-panel", home);
    return () => {
      window.removeEventListener("anur:open-panel", home);
    };
  }, []);
  // A thread deleted from the map: gone from the list, and closed if it was open here.
  useEffect(() => {
    const onDeleted = (e: Event) => {
      const { thread } = (e as CustomEvent<{ thread: string }>).detail;
      setThreads((ts) => ts.filter((t) => t.id !== thread));
      setTabs((st) => tabForget(st, thread));
    };
    window.addEventListener("anur:thread-deleted", onDeleted);
    return () => {
      window.removeEventListener("anur:thread-deleted", onDeleted);
    };
  }, [setThreads]);
  /** Each agent's connection, as main last reported it. */
  const [statuses, setStatuses] = useState<Partial<Record<AgentId, AgentStatus>>>({});
  const noteStatus = useCallback((s: AgentStatus) => {
    setStatuses((all) => ({ ...all, [s.id]: s }));
  }, []);
  /** The agent a new thread runs on: the default from settings, unless picked here. */
  const [newAgent, setNewAgent] = useState<AgentId>("claude-code");
  /** The agent's MCP servers' states (38.26), for a plan's check before it starts. */
  const [tools, setTools] = useState<ToolState[]>([]);
  const toolsNow = useRef(tools);
  toolsNow.current = tools;
  const readTools = useCallback(
    (fresh: boolean) => {
      void anur
        .call("agent:tools", { agent: newAgent, ...(fresh ? { fresh } : {}) })
        .then((r) => {
          // None said: unknown (a read that timed out), not "no tools"; what's known stays.
          if (r.tools.length) setTools(r.tools);
        })
        .catch(() => undefined);
    },
    [newAgent],
  );
  // Read on opening, per folder's doc, and each time Anur comes back to the front, so an
  // Execute later uses what's true then (the read is kept a few minutes; this is cheap).
  useEffect(() => {
    readTools(false);
    const again = () => {
      readTools(false);
    };
    window.addEventListener("focus", again);
    return () => {
      window.removeEventListener("focus", again);
    };
  }, [readTools, docPath]);
  /** The agents switched on in Settings → Agents; null until read. */
  const [agentsOn, setAgentsOn] = useState<AgentId[] | null>(null);
  /** The agent to install, when none is on and none is on this computer to switch on. */
  const [toInstall, setToInstall] = useState<AgentRow | null>(null);
  /** A new thread's mode and model: the agent's choices, as last seen, with the person's picks. */
  const [newChoices, setNewChoices] = useAgentChoices(newAgent);
  /** What the `/` list offers of the agent's own, for a new chat and for the one in front. */
  const newCommands = useAgentCommands(newAgent);
  /** Each agent's sign-in, as main last reported it (3.16). */
  const [signIns, setSignIns] = useState<Partial<Record<AgentId, AgentSignIn>>>({});
  useEffect(
    () =>
      anur.on("agent:auth", (e) => {
        setSignIns((all) => ({ ...all, [e.agent]: e }));
      }),
    [],
  );
  /** Read an agent's sign-in when Think shows a thread, or a new one, on it. */
  const checkSignIn = useCallback((agent: AgentId) => {
    if (!runsThreads(agent)) return;
    void anur.call("agent:auth", { agent }).then((e) => {
      setSignIns((all) => ({
        ...all,
        [agent]: all[agent]?.auth.state === "unknown" || !all[agent] ? e : all[agent],
      }));
    });
  }, []);
  /** The sign-in view, in place of the message box, while the agent isn't signed in. */
  const signedOut = (agent: AgentId) => {
    const e = signIns[agent];
    if (e?.auth.state !== "unauthenticated") return null;
    // Claude Code signs in as step 2 of the Connect window, like its install.
    return agent === "claude-code" ? (
      <div className="think-no-agent think-no-agent-connect" role="group" aria-label="No agent">
        <ConnectPrompt />
      </div>
    ) : (
      <SignInCard e={e} />
    );
  };
  useEffect(() => {
    // A new chat's own choices follow in `useAgentChoices`.
    const off = anur.on("agent:options", (e) => {
      // A chat or a draft on that agent still waiting for its models (just moved to it,
      // or opened before it had listed them) takes them as they come.
      const late = <T extends { agent: AgentId; options: SessionOption[] }>(t: T): T =>
        t.agent === e.agent && modelsUnlisted(t.options)
          ? { ...t, options: withPicks(keptFor(e.options, e.agent), t.options) }
          : t;
      setThreads((ts) => ts.map(late));
      setDraft((d) => (d ? late(d) : d));
    });
    return off;
  }, []);
  const [error, setError] = useState<string | null>(null);
  /** A chat row right-clicked: its menu, where the pointer was. */
  const [rowMenu, setRowMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const closeRowMenu = useCallback(() => {
    setRowMenu(null);
  }, []);
  /** The next new chat starts private (kept on this Mac only), as Settings says until its lock is clicked. */
  // Only a shared folder has public chats: the web map's are never private.
  // On the web every chat is private, with no lock to change it (web-host.ts).
  const webPrivate = chatsAlwaysPrivate();
  const startPrivate = webPrivate || (useNewChatPrivacy() === "private" && shared);
  const [privateNext, setPrivateNext] = useState(startPrivate);
  privateNow.current = privateNext || alwaysPrivate;
  useEffect(() => {
    setPrivateNext(startPrivate);
  }, [startPrivate]);
  /** Earlier Use alls are folded to one link until it is pressed. */
  const [showEarlier, setShowEarlier] = useState(false);
  /** Branch (10.5): the next thread started here continues that thread up to that item. */
  const [branch, setBranch] = useState<{
    thread: string;
    upTo: number;
    title: string;
    excerpt: string;
  } | null>(null);
  /** Files and folders waiting in the composer, sent with the next message (10.4). */
  const [attached, setAttached] = useState<Attachment[]>([]);
  /** Each thread's messages sent while it worked, sent in order once it's done; kept across tab switches. */
  const queued = useQueued();
  /** A link dropped on the panel goes into the message, as text. */
  const [inserted, setInserted] = useState<{ text: string; n: number } | null>(null);
  const attach = useCallback((paths: string[] | null) => {
    const add = (list: string[]) => {
      setAttached((a) => [
        ...a,
        ...list
          .filter((p) => !a.some((x) => x.path === p))
          .map((p) => ({ path: p, name: p.split("/").pop() ?? p })),
      ]);
    };
    if (paths) add(paths);
    else
      void anur.call("inputs:pick-files", {}).then(({ files }) => {
        add(files);
      });
  }, []);
  /** A copied image pasted into the box, such as a screenshot: kept as a file, then attached. */
  const attachImage = useCallback(
    (image: File) => {
      void toBase64(image)
        .then((data) => anur.call("inputs:paste-image", { type: image.type, data }))
        .then((r) => {
          if (r.kind === "saved") attach([r.path]);
          else setError(r.reason);
        });
    },
    [attach],
  );
  /** A reply sent to a thread: shown at once, the thread marked working; false if refused. */
  const sendReply = async (
    id: string,
    message: string,
    files: readonly Attachment[],
    command?: string,
  ) => {
    setError(null);
    if (!docPath) return false;
    const r = await anur.call("thread:send", {
      thread: id,
      path: docPath,
      text: docText(),
      message,
      ...(command ? { command } : {}),
      ...(files.length ? { files: files.map((a) => a.path) } : {}),
    });
    if (r.kind === "refused") {
      setError(r.reason);
      return false;
    }
    setThreads((ts) =>
      ts.map((t) => (t.id === id ? { ...t, busy: true, items: withSent(t.items, message) } : t)),
    );
    return true;
  };
  // This doc's chats send their queued messages from here, with the page's text; others send from layout/queued.ts.
  useEffect(() => (docPath ? showDoc(docPath) : undefined), [docPath]);
  useEffect(sendQueuedAway, []);
  // A thread that's done sends the next message queued while it worked.
  useEffect(() => {
    for (const t of threads) {
      const next = queued[t.id]?.[0];
      if (!next || t.busy || sendingQueued.has(t.id)) continue;
      sendingQueued.add(t.id);
      setQueued((q) => ({ ...q, [t.id]: (q[t.id] ?? []).slice(1) }));
      void sendReply(t.id, next.text, next.files, next.command).finally(() => {
        sendingQueued.delete(t.id);
      });
    }
  }, [threads, queued]);
  const composerAttach = files
    ? {
        attached,
        pastChats: true,
        inserted,
        onAttach: attach,
        onAttachImage: attachImage,
        onUnattach: (p: string) => {
          setAttached((a) => a.filter((x) => x.path !== p));
        },
      }
    : { inserted };
  /** Files or links held over the panel, to add as inputs. */
  const [dropOver, setDropOver] = useState(false);
  /** The name being edited shows its Markdown as typed; otherwise **bold** and the rest show as marks. */
  const [nameEditing, setNameEditing] = useState(false);
  /** The edits threads proposed on this doc: each a card, like an option. */
  const [previews, setPreviews] = useState<PreviewView[]>([]);
  const textNow = useRef(docText);
  textNow.current = docText;

  useEffect(() => {
    setPreviews([]);
    if (!docPath) return;
    let current = true;
    let again: number | undefined;
    const load = () => {
      void anur.call("preview:list", { path: docPath, text: textNow.current() }).then((r) => {
        if (!current) return;
        // Only what waits on the person: an edit landing by itself is held back (waiting-edits.ts).
        const { shown, recheckIn } = waitingEdits(r.previews);
        window.clearTimeout(again);
        if (recheckIn !== null) again = window.setTimeout(load, recheckIn + 50);
        setPreviews(shown);
      });
    };
    load();
    const off = anur.on("preview:changed", ({ path }) => {
      if (path === docPath) load();
    });
    // The page listed again on a Use whose section it couldn't find: a gone one's card goes.
    const onRelisted = (e: Event) => {
      if ((e as CustomEvent<{ path: string }>).detail.path === docPath) load();
    };
    window.addEventListener("anur:previews-relisted", onRelisted);
    return () => {
      current = false;
      window.clearTimeout(again);
      off();
      window.removeEventListener("anur:previews-relisted", onRelisted);
    };
  }, [docPath]);

  useEffect(() => {
    void anur.call("agent:status", { connect: false }).then(noteStatus);
    return anur.on("agent:status", noteStatus);
  }, [noteStatus]);
  // The agents on, and the default among them: read again whenever one is switched.
  useEffect(() => {
    const read = () => {
      void Promise.all([anur.call("agents:list", {}), anur.call("settings:get", {})]).then(
        ([a, s]) => {
          const on = a.agents.filter((r) => r.on).map((r) => r.id);
          setAgentsOn(on);
          setToInstall(
            a.agents.some((r) => r.ready) ? null : (a.agents.find((r) => r.install) ?? null),
          );
          setNewAgent(on.includes(s.defaultAgent) ? s.defaultAgent : (on[0] ?? s.defaultAgent));
          setRunsAtOnce(s.runsAtOnce);
        },
      );
    };
    read();
    window.addEventListener("anur:settings-changed", read);
    // One removed or installed meanwhile, in a terminal or a browser: seen on coming back (main keeps 30 s).
    window.addEventListener("focus", read);
    const off = anur.on("agents:changed", read);
    return () => {
      window.removeEventListener("anur:settings-changed", read);
      window.removeEventListener("focus", read);
      off();
    };
  }, []);

  // A section's threads: those on it, and those whose choices or planned
  // actions the map draws under it, so the panel never says "no threads"
  // beside a box with choices hanging off it.
  const onSection = useMemo(() => {
    if (!section) return [];
    const name = section.path.at(-1)?.trim().toLowerCase();
    const under = (t: ThreadView) =>
      t.path !== null &&
      section.path.length > t.path.length &&
      samePath(section.path.slice(0, t.path.length), t.path);
    return boxThreads.filter(
      (t) =>
        samePath(t.path, section.path) ||
        t.items.some(
          (it) =>
            (it.kind === "proposed-action" &&
              it.path !== null &&
              samePath(it.path, section.path)) ||
            (it.kind === "options" &&
              !it.several &&
              !t.explores &&
              it.heading?.trim().toLowerCase() === name &&
              under(t)),
        ),
    );
  }, [boxThreads, section]);
  const here = useMemo(() => onSection.filter((t) => !t.closed), [onSection]);
  const closedHere = useMemo(() => onSection.filter((t) => t.closed), [onSection]);
  const backTo = section?.path.at(-1) ?? "";
  /** The threads last opened on this doc that aren't on this box: one click back to them. */
  /**
   * Threads on the boxes under this one, the latest first, so a thread is
   * found from any box above it; the title's are every thread in the doc.
   */
  const underBox = useMemo(() => {
    if (!section) return [];
    const top = section.path;
    const when = (t: ThreadView) => t.lastAt ?? t.startedAt ?? "";
    return boxThreads
      .filter(
        (t) =>
          !onSection.includes(t) &&
          !t.closed &&
          (t.path
            ? t.path.length > top.length && samePath(t.path.slice(0, top.length), top)
            : top.length === 1),
      )
      .sort((a, b) => when(b).localeCompare(when(a)));
  }, [boxThreads, onSection, section]);
  const [allUnder, setAllUnder] = useState(false);
  useEffect(() => {
    setAllUnder(false);
  }, [section]);
  /**
   * What a thread needs from the person: an answer to its agent, options to
   * pick, or an edit to use; else running, or done.
   */
  const stateOf = useCallback(
    (t: ThreadView): ThreadState => {
      if (t.busy) return "running";
      // A /plan's tasks land, never waiting on the person (2026-12-17).
      const offers = t.plans ? [] : t.items.flatMap((x) => (x.kind === "options" ? [x] : []));
      // A set of parts with every one kept or dropped waits no more; a choice, until picked.
      const open = offers.filter((x) => !x.several || waits(x));
      const unpicked = open.length > 0 && !open.some((x) => x.used);
      const proposed = previews.some((p) => p.thread === t.id && p.parts.length > 0);
      const asking = prompts.some((p) => p.thread === t.id);
      return unpicked || proposed || asking ? "needs-you" : "done";
    },
    [previews, prompts],
  );
  /** A new thread, shown the moment it's sent, while Anur gets it ready. */
  const [starting, setStarting] = useState<ThreadView | null>(null);
  /** A branch not sent yet: the chat up to the reply it came from, saved on the first send. */
  const [draft, setDraft] = useState<ThreadView | null>(null);
  const thread =
    threads.find((t) => t.id === open) ??
    (starting && starting.id === open ? starting : null) ??
    (draft && draft.id === open ? draft : null);
  const chatCommands = useAgentCommands(thread?.agent);
  // What this file's front tab holds, for its tab beside a space chat once the panel is there.
  const threadTitle = thread?.title ?? null;
  useEffect(() => {
    if (!docPath || docPath === FOLDER_DOC) return;
    frontSeen.set(docPath, { title: threadTitle?.trim() || "New chat", chat: thread });
  }, [docPath, open, threadTitle]);
  const isDraft = thread !== null && thread === draft;
  // Each thread opens where it was left. While a reply streams, the panel keeps
  // its end in view, unless the person scrolled up.
  const chatRef = useRef<HTMLDivElement>(null);
  /** The open chat's name, for Rename in its menu. */
  const titleEl = useRef<HTMLHeadingElement>(null);
  const following = useRef(true);
  /** Scrolled up from the chat's end: the arrow over the reply box takes it back. */
  const [away, setAway] = useState(false);
  /** The arrow's smooth scroll under way: its own steps aren't the person scrolling away. */
  const toEnd = useRef(false);
  /** Where the chat was last scrolled to: a move up from it is the person leaving the end. */
  const lastTop = useRef(0);
  /** The chat's height at that scroll: a move that comes with a new height is the page's, not theirs. */
  const lastHeight = useRef(0);
  /** When the person last touched the chat's scrolling (wheel, keys, scrollbar, touch). */
  const touchedAt = useRef(0);
  /** The thread whose place has been set since it was drawn. */
  const placedFor = useRef<string | null>(null);
  const scrollerOf = () => chatRef.current?.closest<HTMLElement>(".right-main") ?? null;
  const shown = thread !== null;
  useEffect(() => {
    const scroller = scrollerOf();
    if (!scroller || !open || !shown) return;
    const onScroll = () => {
      const gap = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      const atEnd = gap < 80;
      // The browser moves the view itself when what's above folds or the chat changes height
      // (steps folding into "2 steps"): that isn't the person, so it never stops following.
      const resized = scroller.scrollHeight !== lastHeight.current;
      lastHeight.current = scroller.scrollHeight;
      const theirs = Date.now() - touchedAt.current < 400;
      if (resized && !theirs && following.current && !toEnd.current) {
        scroller.scrollTop = scroller.scrollHeight;
        lastTop.current = scroller.scrollTop;
        return;
      }
      // Any scroll up stops following, even within reach of the end: else the next words
      // pulled the chat back down. Only Anur scrolls down by itself, never up.
      const wentUp = scroller.scrollTop < lastTop.current - 1 && gap > 2;
      lastTop.current = scroller.scrollTop;
      if (wentUp || atEnd) toEnd.current = false;
      following.current = !wentUp && (atEnd || toEnd.current);
      setAway(!following.current);
      if (placedFor.current === open) chatScroll.set(open, { top: scroller.scrollTop, atEnd });
    };
    const onWheel = () => {
      toEnd.current = false;
      touchedAt.current = Date.now();
    };
    const onTouch = () => {
      touchedAt.current = Date.now();
    };
    // While following, whatever grows keeps the end in view, the agent working or not: the
    // reply's last rows and the edits note land as the turn ends, and text settles late.
    const grew = new ResizeObserver(() => {
      if (!following.current || toEnd.current || placedFor.current !== open) return;
      scroller.scrollTop = scroller.scrollHeight;
      lastTop.current = scroller.scrollTop;
      lastHeight.current = scroller.scrollHeight;
    });
    if (chatRef.current) grew.observe(chatRef.current);
    lastHeight.current = scroller.scrollHeight;
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("wheel", onWheel, { passive: true });
    for (const kind of ["keydown", "pointerdown", "touchmove"] as const)
      scroller.addEventListener(kind, onTouch, { passive: true });
    return () => {
      grew.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("wheel", onWheel);
      for (const kind of ["keydown", "pointerdown", "touchmove"] as const)
        scroller.removeEventListener(kind, onTouch);
    };
  }, [open, shown]);
  useLayoutEffect(() => {
    if (!open || !shown) {
      placedFor.current = null;
      return;
    }
    if (placedFor.current === open) return;
    const scroller = scrollerOf();
    if (!scroller) return;
    const was = chatScroll.get(open);
    if (was) {
      const back = () => {
        scroller.scrollTop = was.atEnd ? scroller.scrollHeight : was.top;
        lastTop.current = scroller.scrollTop;
      };
      back();
      // Again once text and cards have settled their heights.
      requestAnimationFrame(back);
      following.current = was.atEnd;
    } else following.current = true;
    lastTop.current = scroller.scrollTop;
    setAway(!following.current);
    placedFor.current = open;
  }, [open, shown]);
  useEffect(() => {
    if (!thread?.busy || !following.current || placedFor.current !== open) return;
    const scroller = scrollerOf();
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [thread, open, shown]);
  // A branch opens ready to type in.
  const draftId = draft?.id ?? null;
  useEffect(() => {
    if (draftId && open === draftId)
      document.querySelector<HTMLTextAreaElement>(".think .think-input")?.focus();
  }, [open, draftId]);
  // Leaving a draft unsent leaves nothing behind.
  useEffect(() => {
    if (draft && open !== draft.id) {
      setDraft(null);
      setBranch(null);
    }
  }, [open, draft]);
  const shownAgent = thread?.agent ?? newAgent;
  // The status bar names the agent being worked with here, not only the default.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("anur:agent-shown", { detail: { agent: shownAgent } }));
  }, [shownAgent]);
  useEffect(() => {
    checkSignIn(shownAgent);
  }, [shownAgent, checkSignIn]);

  // "Keep discussing" on a preview: open that thread, wherever the cursor is.
  useEffect(() => {
    if (!request || request.n <= handledRequest) return;
    const id = request.thread;
    // A file's chat asked for while a space chat shows, as from its box on the map: the
    // panel goes to the file's chats, which open it.
    const file = beside?.file;
    if (file && !id.startsWith("starting:") && !id.startsWith("draft:")) {
      if (loading) return;
      if (!threads.some((t) => t.id === id)) {
        file.open();
        return;
      }
    }
    handledRequest = request.n;
    if (request.behind) setTabs((st) => openBehind(st, id));
    else setOpen(id);
  }, [request, loading, threads]);

  // Moving the cursor to another section shows its threads, unless the open
  // thread is still running. Opening a thread from elsewhere doesn't close it.
  const sectionKey = section?.path.join("\u0000") ?? null;
  /** What new threads on this section receive from earlier ones (4.4). */
  /** Findings kept on this section and above it (16.1). */
  const [findings, setFindings] = useState<
    {
      id: string;
      thread: string;
      claim: string;
      source: string | null;
      section: string;
      by?: "source" | "person" | undefined;
      quote?: string | null | undefined;
      who?: string | null | undefined;
      instead?: string | null | undefined;
      until?: string | null | undefined;
      at?: string | undefined;
      lapsed?: "until" | "gone" | null | undefined;
      home?: string | undefined;
      /** Only this person sees it: kept in `.anur/personal/` or in a private chat. */
      private?: boolean | undefined;
      disputed?:
        | {
            id: string;
            claim: string;
            who: string | null;
            thread: string;
            home?: string | undefined;
          }
        | null
        | undefined;
    }[]
  >([]);
  const [inputs, setInputs] = useState<
    { id: string; thread: string; source: string; label: string; trust: string; local: boolean }[]
  >([]);
  /** Where this section's links go, and what links to it (8.3). */
  const [links, setLinks] = useState<{
    out: { doc: string | null; heading: string | null; written: string }[];
    into: { doc: string; path: string[] }[];
  }>({ out: [], into: [] });
  useEffect(() => {
    setLinks({ out: [], into: [] });
    if (!docPath || !section) return;
    let current = true;
    const t = window.setTimeout(() => {
      void anur
        .call("links:of", {
          path: docPath,
          text: docText(),
          section: { index: section.index, path: section.path },
        })
        .then((r) => {
          if (current) setLinks(r);
        });
    }, 150);
    return () => {
      current = false;
      window.clearTimeout(t);
    };
    // Again as the section's text changes, so a link just typed shows.
  }, [docPath, sectionKey, section?.ownRange.to, section?.ownRange.from]);
  // A Keep or Undo changes a finding where it is, so the count alone wouldn't show it.
  const threadsSeen = JSON.stringify(
    threads.map((t) => [
      t.id,
      t.items.length,
      t.items.flatMap((x) => (x.kind === "finding" ? [[x.status, x.scope, x.claim]] : [])),
    ]),
  );
  useEffect(() => {
    let current = true;
    if (docPath && section)
      void anur
        .call("findings:list", {
          path: docPath,
          text: docText(),
          section: { index: section.index, path: section.path },
        })
        .then((r) => {
          if (current) setFindings(r.findings);
        });
    else setFindings([]);
    setInputs([]);
    if (!docPath || !section) return;
    void anur
      .call("inputs:list", {
        path: docPath,
        text: docText(),
        section: { index: section.index, path: section.path },
      })
      .then((r) => {
        if (current) setInputs(r.inputs);
      });
    return () => {
      current = false;
    };
    // Again when the section changes or a thread's turn adds lines.
  }, [docPath, sectionKey, threadsSeen]);
  // Picking another box on the map, or moving the cursor on the page, keeps the open
  // thread: you leave it with ←, or start one from a section's hover card on the map (30.37).

  const launch = useCallback(
    async (
      message: string,
      purpose?: "build" | "check",
      from?: ThreadView,
      /** Build or Check pressed on a section's box on the map (30.32), when it isn't the one shown. */
      on?: { index: number; path: string[] },
      /** Asked from the map, as /deeper: answered as parts to keep (31.5). */
      asked = false,
      /** /plan (31.7): its tasks offered, none run. */
      plan = false,
      /** A task run as one step of a plan (33.4): the steps before it and what they made. */
      earlier: readonly EarlierStep[] = [],
      /** Asked by voice: a short answer, at the lowest effort the agent offers (shared/voice-ask.ts). */
      byVoice = false,
      /** With `byVoice`: who answers in voice mode, and its model and thinking level (Settings → Voice). */
      voice?: { agent: AgentId; options: { id: string; value: string }[] },
      /** With `byVoice`: the ideas offered on the map now, for the agent to name. */
      seen?: string,
      /** A step of this plan (its ID): it runs in the tab the plan's last step ran in. */
      step: string | false = false,
      /** A plan's step (Design - Several Plans): it waits while every run is in use. */
      capped = false,
      /** The agent's command picked from the `/` list, by what runs it. */
      command?: string,
    ): Promise<boolean | "waits"> => {
      const at = on ?? section;
      if (!docPath || !at) return false;
      setError(null);
      // A name typed just before is in the file before the run writes its status there.
      await saveOpenDocs();
      // An action runs in the mode the person picked, as any thread does:
      // Anur adds no approval Claude Code wouldn't ask for.
      const choices = from?.options ?? newChoices;
      const agent = voice?.agent ?? from?.agent ?? newAgent;
      // Voice's own agent brings none of this thread's picks; the same agent keeps its mode.
      const mine = voice && voice.agent !== (from?.agent ?? newAgent) ? [] : choices;
      const options = [
        ...mine
          .filter((o) => !voice?.options.some((v) => v.id === o.id))
          .map((o) => {
            const low =
              byVoice && /effort|thinking/i.test(`${o.id} ${o.name}`)
                ? o.choices.find((c) => VOICE_EFFORT.test(c.value) || VOICE_EFFORT.test(c.name))
                : undefined;
            return { id: o.id, value: low?.value ?? o.current };
          }),
        ...(voice?.options ?? []),
      ];
      const shown =
        purpose === "build" ? PURPOSE.build : purpose === "check" ? PURPOSE.check : message;
      const placeholder: ThreadView = {
        // Unique even for two started in one tick, as a Together box's lanes are (38.19).
        id: `starting:${String(Date.now())}:${String(++startCount)}`,
        branchedFrom: from?.branchedFrom ?? null,
        section: "",
        path: at.path,
        title: shown.split("\n")[0]?.slice(0, 80) ?? "",
        closed: false,
        busy: true,
        busySince: Date.now(),
        reads: [],
        items: [
          ...(purpose ? [] : attached).map((a) => ({
            kind: "attached" as const,
            source: "attachment",
            label: a.name,
          })),
          { kind: "message" as const, turn: "", role: "person" as const, text: shown },
        ],
        options: choices,
        tokens: null,
        purpose: purpose ?? null,
        agent,
        ...(privateNext || alwaysPrivate ? { private: true } : {}),
      };
      setStarting(placeholder);
      // Its tab (Mock - Right Panel Tabs): a run behind the one in front, so Run never
      // moves the person (30.36); what they started from the box's chats, in that tab;
      // anything else they asked for, a tab in front, the chat they were in kept.
      const st = tabsNow.current;
      const here = frontChat(st);
      const fill = here === null || (from !== undefined && here === from.id);
      const first = !!step && earlier.length === 0;
      if (step && first) planTabs.current.set(step, null);
      const followed = step && !first ? (planTabs.current.get(step) ?? null) : null;
      const following = followed !== null && st.tabs.includes(followed);
      /** A plan whose tab was closed runs on without one, in Chats on the rail. */
      const tabless = followed !== null && !following;
      const behind = !!step || (purpose !== undefined && (on !== undefined || !fill));
      const made = !tabless && !following && (behind || !fill);
      setTabs((s) =>
        tabless
          ? s
          : following
            ? tabSwap(s, followed, placeholder.id)
            : behind
              ? openBehind(s, placeholder.id)
              : fill && here !== null
                ? tabSwap(s, here, placeholder.id)
                : openNew(s, placeholder.id),
      );
      const voiceStyle = byVoice ? loadVoiceStyle() : "";
      const ask = (withCap: boolean) =>
        anur.call("thread:start", {
          path: docPath,
          text: docText(),
          section: { index: at.index, path: at.path },
          message,
          agent,
          options,
          ...(purpose ? { purpose } : {}),
          ...(branch && !purpose ? { branch: { thread: branch.thread, upTo: branch.upTo } } : {}),
          ...(attached.length && !purpose ? { files: attached.map((a) => a.path) } : {}),
          ...(command ? { command } : {}),
          ...(asked ? { asked: true } : {}),
          ...(plan ? { plan: true } : {}),
          ...(earlier.length ? { earlier: [...earlier] } : {}),
          ...(byVoice ? { voice: true } : {}),
          // Said on the page: no map is in view for the agent to show boxes on.
          ...(byVoice && view === "page" ? { page: true } : {}),
          ...(byVoice && seen ? { seen } : {}),
          ...(voiceStyle ? { style: voiceStyle } : {}),
          ...(privateNext || alwaysPrivate ? { private: true } : {}),
          ...(alwaysPrivate ? { privateLocked: true } : {}),
          ...(about && docPath === FOLDER_DOC ? { about } : {}),
          ...(withCap ? { capped: true } : {}),
        });
      // An Anur Connect from before several plans refuses `capped`: asked again without it.
      // Failed outright, the step holds, never left running with no chat.
      const r = (await ask(capped)
        .catch(() => (capped ? ask(false) : null))
        .catch(() => null)) ?? {
        kind: "refused" as const,
        reason: "It couldn't start: try again.",
      };
      setStarting(null);
      if (r.kind !== "started") {
        setTabs((s) =>
          made
            ? tabForget(s, placeholder.id)
            : tabSwap(s, placeholder.id, following ? followed : here),
        );
        if (r.kind === "waits") return "waits";
        setError(r.reason);
        return false;
      }
      setBranch(null);
      setDraft(null);
      setPrivateNext(startPrivate);
      if (!purpose) setAttached([]);
      setThreads((ts) => [...ts.filter((t) => t.id !== r.thread.id), r.thread]);
      setTabs((s) => tabSwap(s, placeholder.id, r.thread.id));
      if (step && !tabless) planTabs.current.set(step, r.thread.id);
      onStarted?.({ id: r.thread.id, title: r.thread.title });
      return true;
    },
    [
      docPath,
      section,
      docText,
      setThreads,
      newAgent,
      newChoices,
      branch,
      attached,
      privateNext,
      startPrivate,
      alwaysPrivate,
      view,
      about,
      onStarted,
    ],
  );
  /** Start a chat or run, as the person asks: whether it started. */
  const start = useCallback(
    (...a: Parameters<typeof launch>) => launch(...a).then((r) => r === true),
    [launch],
  );
  /**
   * A plan's step on a doc not in front (Design - Several Plans, PR 3): started with that
   * doc's text, in no tab here, as the tabs are the doc in front's, capped as any plan's step.
   */
  const launchElsewhere = useCallback(
    async (
      doc: string,
      text: string,
      at: At,
      message: string,
      earlier: readonly EarlierStep[],
      /** As the plan was asked: never the privacy of the tab in front now. */
      privately: boolean,
    ): Promise<boolean | "waits"> => {
      await saveOpenDocs();
      const options = newChoices.map((o) => ({ id: o.id, value: o.current }));
      const ask = (withCap: boolean) =>
        anur.call("thread:start", {
          path: doc,
          text,
          section: { index: at.index, path: at.path },
          message,
          agent: newAgent,
          options,
          purpose: "build",
          ...(earlier.length ? { earlier: [...earlier] } : {}),
          ...(privately ? { private: true } : {}),
          ...(withCap ? { capped: true } : {}),
        });
      // An Anur Connect from before several plans refuses `capped`: asked again without it.
      const r = await ask(true)
        .catch(() => ask(false))
        .catch(() => null);
      return r?.kind === "started" ? true : r?.kind === "waits" ? "waits" : false;
    },
    [newAgent, newChoices],
  );

  /**
   * Execute: a box with tasks under it runs those still ◌, in order (31.8);
   * else a Build of the box as before.
   */
  const build = useCallback(
    (
      on?: { index: number; path: string[] },
      /** What the person added for this Execute (31.20); a box's tasks run without it. */
      note?: string,
    ) => {
      const at = on ?? section;
      if (at && tree && !canExecute(tree.sections, at.path)) {
        window.dispatchEvent(
          new CustomEvent("anur:map-note", {
            detail: `“${at.path.at(-1) ?? ""}” isn't a task: Plan it, or give it a status.`,
          }),
        );
        return;
      }
      // A box with tasks under it runs them in reading order (38.7); a lone task runs as itself.
      const node = at && tree ? tree.sections[at.index] : undefined;
      if (at && tree && node && tasksUnder(tree.sections, node).length > 0) {
        if (!docPath) return;
        const r = executeBox(plans.get(), {
          id: plans.newId(),
          doc: docPath,
          text: docText(),
          tree,
          box: at.path,
          tools: toolsNow.current,
        });
        for (const said of r.says) mapNote(said);
        // Its steps' chats private as the person has it now, wherever its doc is later.
        if (r.changed)
          plans.set(
            r.plans.map((p) =>
              p.id === r.focus && (privateNext || alwaysPrivate) ? { ...p, private: true } : p,
            ),
          );
        // Plans it took in (mock frame 4): their tabs fold into its, the first of them its own.
        if (r.focus && r.took?.length) {
          const kept = r.took.map((id) => planTabs.current.get(id) ?? null).find(Boolean) ?? null;
          for (const id of r.took) planTabs.current.delete(id);
          planTabs.current.set(r.focus, kept);
        }
        // Its tasks already running in a plan: that plan's tab comes forward.
        const tab = r.focus && !r.changed ? planTabs.current.get(r.focus) : null;
        if (tab)
          setTabs((st) => {
            const i = st.tabs.indexOf(tab);
            return i < 0 ? st : { ...st, front: i };
          });
        return;
      }
      void start(note?.trim() || "-", "build", undefined, on);
    },
    [section, threads, start, tree, docPath],
  );
  // A box's tasks run in order (31.8): the next starts once the one before ends well. Several
  // plans run at once (Design - Several Plans), each its own.
  const allPlans = usePlans();
  /** This doc's plans, ended ones too, for their checklists. */
  const docPlansAll = useMemo(
    () => allPlans.filter((p) => !p.doc || p.doc === docPath),
    [allPlans, docPath],
  );
  /** This doc's plans that run. */
  const docPlans = useMemo(() => going(allPlans, docPath), [allPlans, docPath]);
  /** The other docs with a plan running, and what each plan there needs to step (PR 3). */
  const otherDocs = useMemo(
    () =>
      steps
        ? [
            ...new Set(
              allPlans.flatMap((p) =>
                !p.ended && p.doc && p.doc !== docPath && !VIRTUAL_DOCS.has(p.doc) ? [p.doc] : [],
              ),
            ),
          ]
        : [],
    [allPlans, docPath, steps],
  );
  const { docs: planDocs, unreadable } = usePlanDocs(otherDocs);
  const planDocsNow = useRef(planDocs);
  planDocsNow.current = planDocs;
  /** The plan a chat belongs to: its tab, or one of its steps' runs; a side chat on a step isn't. */
  const planOfChat = (on: ThreadView): TaskRun | null =>
    chatPlan(docPlansAll, on, planTabs.current);
  // The plans kept on this device (38.8): saved as they change, a list per doc, with each step's
  // section ID, so a restart picks them up, and a renamed step is found again by its ID.
  const keptIds = useRef(new Map<string, Record<string, string>>());
  /** A doc's section IDs by heading path, read with its text as it is now. */
  const idsOf = useCallback(async (doc: string, text: string, t: SectionTree) => {
    const r = await anur.call("map:read", { path: doc, text }).catch(() => null);
    if (!r || r.ids.length !== t.sections.length) return null;
    return new Map(t.sections.map((sec, i) => [sec.path.join("\u0000"), r.ids[i] ?? ""]));
  }, []);
  const idsByPath = useCallback(
    async (): Promise<Map<string, string> | null> =>
      !docPath || !tree ? null : idsOf(docPath, docText(), tree),
    [docPath, tree, docText, idsOf],
  );
  // Every doc's plans, kept as they change, not only the doc in front's (Design - Several
  // Plans, PR 3): a plan runs on while another doc is shown.
  const savedDocs = useRef(new Set<string>());
  /** Each save pass's number: an older pass still writing stops at the next doc. */
  const savePass = useRef(0);
  useEffect(() => {
    if (!steps) return;
    const byDoc = new Map<string, TaskRun[]>();
    for (const p of allPlans)
      if (!p.ended && p.doc) byDoc.set(p.doc, [...(byDoc.get(p.doc) ?? []), p]);
    const timer = window.setTimeout(() => {
      const pass = ++savePass.current;
      void (async () => {
        for (const doc of new Set([...savedDocs.current, ...byDoc.keys()])) {
          if (pass !== savePass.current) return;
          const mine = byDoc.get(doc) ?? [];
          if (!mine.length) {
            void anur.call("plan:save", { path: doc, plan: null });
            savedDocs.current.delete(doc);
            continue;
          }
          // IDs read for the doc in front only: another's are as kept (the web's map:read
          // answers for the doc it shows).
          const ids = doc === docPath && tree ? await idsOf(doc, docText(), tree) : null;
          if (pass !== savePass.current) return;
          // Each plan's steps only: an ID read now, else the one it was kept with.
          const kept = mine.map((run) => {
            const k = keep(run, ids, keptIds.current.get(run.id ?? "") ?? {});
            keptIds.current.set(run.id ?? "", k.ids);
            return k.json;
          });
          savedDocs.current.add(doc);
          await anur.call("plan:save", { path: doc, plan: JSON.stringify({ plans: kept }) });
        }
      })();
    }, 400);
    return () => {
      window.clearTimeout(timer);
    };
  }, [allPlans, docPath, tree, docText, idsOf, steps]);
  // On opening a doc with no plan going: those kept for it, their steps placed by ID.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!docPath || !tree || loadedFor.current === docPath) return;
    // A plan going on this doc is the one; the kept ones come when none is.
    const has = () => going(plans.get(), docPath).some((p) => p.doc === docPath);
    if (has()) return;
    loadedFor.current = docPath;
    void (async () => {
      const r = await anur.call("plan:load", { path: docPath }).catch(() => null);
      if (!r?.plan || has()) return;
      const raw = r.plan;
      const ids = await idsByPath();
      // An Execute pressed meanwhile is the person's: it stays.
      if (has()) return;
      // A list since several plans; one plan kept the old way still reads.
      let list: string[];
      try {
        const parsed = JSON.parse(raw) as { plans?: unknown };
        list = Array.isArray(parsed.plans)
          ? parsed.plans.filter((x): x is string => typeof x === "string")
          : [raw];
      } catch {
        return;
      }
      for (const json of list) {
        const kept = restore(json, docPath, ids);
        if (!kept) continue;
        const id = kept.run.id ?? plans.newId();
        keptIds.current.set(id, kept.ids);
        plans.put(id, kept.run);
      }
    })();
  }, [docPath, tree, idsByPath]);
  // A step's heading renamed or moved while it runs: found again by its ID.
  useEffect(() => {
    if (!tree) return;
    const lost = plans
      .get()
      .filter(
        (p) =>
          p.doc === docPath &&
          !!p.id &&
          lostSteps(p, tree, keptIds.current.get(p.id) ?? {}).length > 0,
      );
    if (lost.length === 0) return;
    void (async () => {
      const ids = await idsByPath();
      if (!ids) return;
      for (const p of lost) {
        const now = plans.of(p.id);
        if (!now?.id) continue;
        const moved = relocate(now, tree, ids, keptIds.current.get(now.id) ?? {});
        if (moved !== now) plans.put(now.id, moved);
      }
    })();
  }, [tree, docPath, idsByPath]);
  // A plan stopped before it starts on a tool (38.26): read the tools again when the person
  // comes back, as after signing in, and every half minute; a task whose tool is ready goes.
  const checking = docPlans.some((p) => !!p.check?.length);
  useEffect(() => {
    if (!checking) return;
    // At once, as what was kept may be old: a card that was wrong goes in a moment.
    readTools(true);
    const again = () => {
      readTools(true);
    };
    window.addEventListener("focus", again);
    const every = window.setInterval(again, 30_000);
    return () => {
      window.removeEventListener("focus", again);
      window.clearInterval(every);
    };
  }, [checking, readTools]);
  // A step held with a tool in its name: its tool read again, to name it if it's the cause.
  const heldTool = docPlans.some((p) =>
    stuck(p).some((w) => servicesNamed(w.path.at(-1) ?? "").length > 0),
  );
  useEffect(() => {
    if (heldTool) readTools(true);
  }, [heldTool, readTools]);
  useEffect(() => {
    for (const run of plans.get()) {
      if (!run.id || !run.check?.length) continue;
      const after = recheck(run, toolProblems(run.check, tools));
      if (after !== run) plans.put(run.id, after);
    }
  }, [tools]);
  /** Settings → Agents → Runs at once: a Together box's steps running together (38.19). */
  const [runsAtOnce, setRunsAtOnce] = useState(RUNS_AT_ONCE);
  // Runs free on the host, read while a plan waits for one: when an Execute chat ends, and
  // every 10 s, as a run ending in another folder or window isn't seen here. A plan waiting
  // asks again only when one is free, never in a loop of refusals.
  const running = useMemo(() => allPlans.filter((p) => !p.ended), [allPlans]);
  const waitingRun = steps && running.some((p) => !!p.queued);
  const buildsBusy =
    threads.filter((t) => t.purpose === "build" && t.busy).length +
    [...planDocs.values()].reduce(
      (n, d) => n + d.threads.filter((t) => t.purpose === "build" && t.busy).length,
      0,
    );
  const [free, setFree] = useState(Number.POSITIVE_INFINITY);
  useEffect(() => {
    if (!waitingRun) {
      setFree(Number.POSITIVE_INFINITY);
      return;
    }
    let live = true;
    const read = () => {
      void anur.call("runs:free", {}).then(
        (r) => {
          if (live) setFree(r.free);
        },
        // A Connect from before several plans: no cap of its own to wait for.
        () => {
          if (live) setFree(1);
        },
      );
    };
    read();
    const every = window.setInterval(read, 10_000);
    return () => {
      live = false;
      window.clearInterval(every);
    };
  }, [waitingRun, buildsBusy]);
  useEffect(() => {
    if (!steps) return;
    // Plans waiting for a run go first, longest waiting first (Design - Several Plans).
    const order = [...running].sort((a, b) =>
      (a.queued ?? "\uffff").localeCompare(b.queued ?? "\uffff"),
    );
    let room = free;
    for (const p of order) {
      const id = p.id;
      const now = id ? plans.of(id) : null;
      if (!id || !now) continue;
      // Its doc's chats, tree and text: the page's for the doc in front, else as read for it
      // (PR 3: a plan runs on while another doc is shown).
      const here = !now.doc || now.doc === docPath;
      const away = now.doc && !here ? planDocs.get(now.doc) : undefined;
      if (!here && !away) continue;
      // Waiting for a run: only once one is free.
      if (now.queued && room <= 0) continue;
      const t = tick(now, {
        doc: here ? docPath : (now.doc ?? null),
        tree: here ? tree : (away?.tree ?? null),
        text: here ? docText : () => away?.text ?? "",
        threads: here ? threads : (away?.threads ?? []),
        now: new Date().toISOString(),
        cap: runsAtOnce,
      });
      // A plan with nothing started or done yet is new: no tab of an earlier plan is its.
      if (t.fresh) planTabs.current.set(id, null);
      if (!t.changed) continue;
      plans.put(id, t.run);
      for (const said of t.says) mapNote(said);
      if (now.queued) room -= t.starts.length + (t.start ? 1 : 0);
      // Every run in use: the step waits for a free one. Refused: it holds there, never
      // waiting on a chat that won't come.
      const after = (path: string[], note?: string) => (r: boolean | "waits") => {
        const at = plans.of(id);
        if (r === true || !at) return;
        if (r === "waits") setFree(0);
        plans.put(
          id,
          r === "waits" ? requeue(at, path, new Date().toISOString(), note) : holdAt(at, path),
        );
      };
      const go = (s: { at: At; note?: string }, step: string | false) =>
        here
          ? launch(
              s.note ?? "-",
              "build",
              undefined,
              s.at,
              false,
              false,
              t.earlier,
              false,
              undefined,
              undefined,
              step,
              true,
            )
          : launchElsewhere(
              now.doc ?? "",
              away?.text ?? "",
              s.at,
              s.note ?? "-",
              t.earlier,
              !!now.private,
            );
      // A Together box's lanes (38.19): each step in a tab of its own, behind the one in front.
      for (const s of t.starts) void go(s, false).then(after(s.at.path, s.note));
      if (t.start) void go(t.start, id).then(after(t.start.at.path, t.start.note));
    }
  }, [
    running,
    threads,
    tree,
    launch,
    launchElsewhere,
    docPath,
    runsAtOnce,
    docText,
    free,
    planDocs,
    steps,
  ]);

  // A lone Execute whose own chat added tasks under its box, one per item of a list (38.20):
  // when it ends well they run as a plan of their own. Seen running here first.
  const watched = useRef(new Set<string>());
  useEffect(() => {
    if (!tree || !docPath) return;
    for (const t of threads) {
      if (t.purpose !== "build" || !t.path) continue;
      if (t.busy || t.action?.state === "running") {
        watched.current.add(t.id);
        continue;
      }
      if (!watched.current.delete(t.id)) continue;
      const added = adoptAdded(plans.get(), t, {
        id: plans.newId(),
        doc: docPath,
        text: docText(),
        tree,
      });
      if (added)
        plans.set(withPlan(plans.get(), { ...added, private: privateNow.current || undefined }));
    }
  }, [threads, tree, docPath, docText]);

  // A plan's own controls (38.10, 38.11): Stop plan, and a held step's Retry, Skip, I did it.
  const latestRun = useCallback(
    (path: readonly string[]) =>
      threads
        .filter((t) => t.purpose === "build" && samePath(t.path, path))
        .sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""))
        .at(-1),
    [threads],
  );
  const stopPlan = useCallback(
    (id: string | null | undefined) => {
      const run = plans.of(id);
      if (!run?.id) return;
      plans.put(run.id, null);
      // Every step under way stops, a lane's each (38.19).
      for (const c of currents(run)) {
        const going = latestRun(c.path);
        if (going?.busy) void anur.call("thread:stop", { thread: going.id });
      }
    },
    [latestRun],
  );
  /** The plan whose tab is in front, else the doc's only plan: what voice's controls act on. */
  const planInFront = useCallback((): TaskRun | null => {
    const front = frontChat(tabsNow.current);
    const mine = going(plans.get(), docPath);
    return (
      mine.find((p) => !!p.id && planTabs.current.get(p.id) === front) ??
      (mine.length === 1 ? (mine[0] ?? null) : null)
    );
  }, [docPath]);
  /** The plan a control is for: the one whose step it names, else the one in front. */
  /**
   * The plans a control may reach: every running one, the doc in front's first, as a plan
   * elsewhere that needs you is answered from here too, by voice or its line (PR 3).
   */
  const reachable = useCallback(() => {
    const all = plans.get().filter((p) => !p.ended);
    return [
      ...all.filter((p) => !p.doc || p.doc === docPath),
      ...all.filter((p) => p.doc && p.doc !== docPath),
    ];
  }, [docPath]);
  /** A plan's doc's chats and text: the page's in front, else as followed for it. */
  const docOfPlan = useCallback(
    (run: TaskRun | null) => {
      if (!run?.doc || run.doc === docPath)
        return docPath ? { doc: docPath, threads, text: docText } : null;
      const d = planDocs.get(run.doc);
      return d ? { doc: run.doc, threads: d.threads, text: () => d.text } : null;
    },
    [docPath, threads, docText, planDocs],
  );
  const planFor = useCallback(
    (path?: readonly string[] | null) => controlPlan(reachable(), path, planInFront()),
    [reachable, planInFront],
  );
  /** Why a waiting step can't take this control now; null when it can. */
  const heldWhy = useCallback(
    (path?: readonly string[] | null): string | null => {
      const plan = planFor(path);
      if (!plan && !path && reachable().filter((p) => waitingAt(p, null)).length)
        return "Several plans wait on you: name the step, by its box, or answer it in its tab.";
      // A plan elsewhere is answered here once its doc is followed; else its doc must open.
      const at = docOfPlan(plan);
      return whyHeld(plan, path, {
        doc: at?.doc ?? docPath,
        busy: (p) =>
          !!(at?.threads ?? threads)
            .filter((t) => t.purpose === "build" && samePath(t.path, p))
            .sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""))
            .at(-1)?.busy,
      });
    },
    [docPath, planFor, reachable, docOfPlan, threads],
  );
  // Steps a usage limit stopped start again at their reset (38.25), earliest first; one with
  // no time, or limited again with no later reset, waits for Retry, so it never loops.
  const retriedFor = useRef(new Map<string, number>());
  const resetAt = docPlans
    .flatMap((p) => nextReset(p, threads, retriedFor.current) ?? [])
    .sort((a, b) => a - b)[0];
  const [resetTick, setResetTick] = useState(0);
  useEffect(() => {
    if (resetAt === undefined) return;
    const timer = setTimeout(
      () => {
        let moved = false;
        for (const run of going(plans.get(), docPath)) {
          if (!run.id) continue;
          const after = retryDue(run, threads, retriedFor.current, Date.now());
          if (after === run) continue;
          moved = true;
          plans.put(run.id, after);
        }
        // Woken early (a reset past a day away, or a sleeping Mac): look again.
        if (!moved) setResetTick((n) => n + 1);
      },
      // Fixed at the reset, a little past it for the agent's clock; setTimeout holds ~24 days.
      Math.min(Math.max(0, resetAt + 5_000 - Date.now()), 86_400_000),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [resetAt, threads, resetTick, docPath]);
  const retryHeld = useCallback(
    (path?: readonly string[] | null) => {
      const run = planFor(path);
      const w = waitingAt(run, path);
      const after = run && w && !heldWhy(w.path) ? retried(run, w.path) : null;
      if (after && run?.id) plans.put(run.id, after);
    },
    [heldWhy, planFor],
  );
  const passHeld = useCallback(
    (how: "skipped" | "done", note: string, path?: readonly string[] | null) => {
      const run = planFor(path);
      const w = waitingAt(run, path);
      const at = docOfPlan(run);
      if (!run?.id || !w || !at || heldWhy(w.path)) return;
      const r = passed(run, how, note, w.path, new Date());
      if (!r) return;
      // Its status and line, written as a run's are (38.11): by the page, or into the file;
      // a plan elsewhere's into its own doc.
      void anur
        .call("thread:step-status", {
          path: at.doc,
          text: at.text(),
          section: r.section,
          status: r.status,
          result: r.result,
        })
        .catch(() => undefined);
      plans.put(run.id, r.run);
    },
    [docOfPlan, heldWhy, planFor],
  );
  /**
   * The step a spoken or agent's control names (Design - Several Plans): a step's box, or a
   * plan's box, for its waiting step; none named, null.
   */
  const namedStep = useCallback(
    (call: ActionCall): string[] | null => {
      const named = namedPath(call);
      if (!named) return null;
      const mine = going(plans.get(), docPath);
      const plan = mine.find((p) => !!p.box && samePath(p.box, named));
      return plan ? (waitingAt(plan, null)?.path ?? named) : named;
    },
    [docPath],
  );
  useEffect(
    () =>
      provideActions({
        "plan.stop": (call) => {
          const named = namedPath(call);
          const mine = going(plans.get(), docPath);
          const plan = named ? holding(mine, named, docPath) : planInFront();
          if (!plan) {
            return named
              ? { ok: false, why: `No plan is running “${named.at(-1) ?? ""}”.` }
              : mine.length
                ? { ok: false, why: "Several plans run: name the one to stop, by its box." }
                : { ok: false, why: "No plan is running." };
          }
          stopPlan(plan.id);
          return { ok: true, says: `Stopped ${plan.box?.at(-1) ?? "the plan"}` };
        },
        "step.retry": (call) => {
          const at = namedStep(call);
          const why = heldWhy(at);
          if (why) return { ok: false, why };
          retryHeld(at);
          return { ok: true, says: "Running the step again" };
        },
        "step.skip": (call) => {
          const at = namedStep(call);
          const why = heldWhy(at);
          if (why) return { ok: false, why };
          passHeld("skipped", call.text?.trim() ?? "", at);
          return { ok: true, says: "Skipped the step" };
        },
        "step.done": (call) => {
          const at = namedStep(call);
          const why = heldWhy(at);
          if (why) return { ok: false, why };
          passHeld("done", call.text?.trim() ?? "", at);
          return { ok: true, says: "Marked the step done" };
        },
      }),
    [stopPlan, retryHeld, passHeld, heldWhy, planInFront, planFor, docPath, namedStep],
  );
  // Run from here (38.10): a task and every task after it in its plan, to the plan's end.
  useEffect(() => {
    const on = (e: Event) => {
      const { path } = (e as CustomEvent<{ index: number; path: string[] }>).detail;
      if (!tree || !docPath) return;
      const r = runFromHere(plans.get(), path, {
        id: plans.newId(),
        doc: docPath,
        text: docText(),
        tree,
        busy: (p) => {
          const t = latestRun(p);
          return t?.busy ? t : undefined;
        },
      });
      if (!r) return;
      for (const id of r.stop) void anur.call("thread:stop", { thread: id });
      const was = plans.of(r.run.id)?.private;
      plans.set(
        withPlan(plans.get(), { ...r.run, private: was ?? (privateNow.current || undefined) }),
      );
    };
    window.addEventListener("anur:run-from-here", on);
    return () => {
      window.removeEventListener("anur:run-from-here", on);
    };
  }, [tree, docText, docPath, latestRun]);
  // A plan picked in the status bar's list (PR 3): its doc opens, at its box, with its waiting
  // step's chat in front, else the step running, else its tab.
  const showing = useRef<{ id: string; step: string[] | null } | null>(null);
  const showPlan = useCallback(
    (id: string, step: string[] | null) => {
      const run = plans.of(id);
      // The waiting step's own box; else the plan's.
      const box = step ?? run?.box ?? null;
      if (box && run?.doc)
        window.dispatchEvent(
          new CustomEvent("anur:show-box", { detail: { doc: run.doc, path: box } }),
        );
      const t = step ? latestRun(step) : undefined;
      const tab = planTabs.current.get(id) ?? null;
      const chat = t?.id ?? tab;
      if (chat)
        requestAnimationFrame(() => {
          openChat(chat);
        });
    },
    [latestRun, openChat],
  );
  useEffect(() => {
    if (!steps) return;
    const on = (e: Event) => {
      const d = (
        e as CustomEvent<{ id: string; doc: string | null; name: string; step: string[] | null }>
      ).detail;
      // Picked to be seen: the panel opens if it's shut, its chat to come in front.
      window.dispatchEvent(new CustomEvent("anur:open-panel", { detail: { handled: false } }));
      if (d.doc && d.doc !== docPath) {
        showing.current = { id: d.id, step: d.step };
        window.dispatchEvent(
          new CustomEvent("anur:open-path", {
            // At the waiting step's own box; else the plan's.
            detail: {
              path: d.doc,
              heading: d.step?.at(-1) ?? d.name,
              view: "map",
              existing: true,
            },
          }),
        );
        return;
      }
      showPlan(d.id, d.step);
    };
    window.addEventListener("anur:show-plan", on);
    return () => {
      window.removeEventListener("anur:show-plan", on);
    };
  }, [docPath, showPlan, steps]);
  useEffect(() => {
    const want = showing.current;
    if (!want) return;
    const run = plans.of(want.id);
    // Ended or stopped meanwhile: nothing to show.
    if (!run || run.ended) {
      showing.current = null;
      return;
    }
    // Its doc in front and its chats in: the step's chat if it has one, else the plan's tab.
    if (run.doc !== docPath || loading) return;
    showing.current = null;
    showPlan(want.id, want.step);
  }, [docPath, threads, loading, showPlan]);
  // Each plan as the status bar and the doc tabs say it (PR 3).
  useEffect(() => {
    if (!steps) return;
    planSays.set(
      allPlans.flatMap((run) => {
        if (!run.id) return [];
        const here = !run.doc || run.doc === docPath;
        const away = run.doc && !here ? planDocs.get(run.doc) : undefined;
        const at = here ? (tree ? { tree, threads } : null) : away;
        const name = run.box?.at(-1) ?? "Plan";
        const lines = at ? planLines(run, at.tree.sections, at.threads) : [];
        const waiting = stuck(run)[0]?.path ?? null;
        return [
          {
            id: run.id,
            doc: run.doc ?? null,
            name,
            says: at
              ? planSummary(name, lines)
              : run.doc && unreadable.has(run.doc)
                ? `${name} · goes on when its doc is open`
                : name,
            needsYou: stuck(run).length > 0,
            waits: !!run.queued,
            ended: !!run.ended,
            step: waiting ?? currents(run)[0]?.path ?? null,
          },
        ];
      }),
    );
  }, [allPlans, planDocs, unreadable, tree, threads, docPath, steps]);
  useEffect(
    () => () => {
      if (steps) planSays.set([]);
    },
    [steps],
  );
  // Told on the Mac while Anur is in the background (38.24): a step newly waiting on the person,
  // failed or limited, and a plan done. The click opens that step's chat and shows its box.
  const toldFrom = useRef(new Map<string, { lines: PlanLine[]; ended: boolean }>());
  const docNow = useRef(docPath);
  docNow.current = docPath;
  useEffect(() => {
    if (!steps) return;
    // Every plan of the window, its doc's tree and chats (PR 3), not only the doc in front's.
    for (const run of allPlans) {
      if (!run.id) continue;
      const here = !run.doc || run.doc === docPath;
      const away = run.doc && !here ? planDocs.get(run.doc) : undefined;
      const at = here ? (tree ? { tree, threads } : null) : away;
      if (!at) continue;
      const lines = planLines(run, at.tree.sections, at.threads);
      const ended = !!run.ended;
      const waiting = stuck(run).map((w) => w.path);
      const news = planNews(
        run.box?.at(-1) ?? "Plan",
        toldFrom.current.get(run.id) ?? null,
        lines,
        ended,
        waiting,
        run.done?.length ?? 0,
      );
      toldFrom.current.set(run.id, { lines, ended });
      if (!news || document.hasFocus() || typeof Notification === "undefined") continue;
      if (Notification.permission !== "granted") continue;
      const box = news.path ?? run.box ?? null;
      const n = new Notification(news.title, { body: news.body, silent: false });
      const doc = run.doc ?? docPath;
      n.onclick = () => {
        void anur.call("window:front", {});
        // Another doc in front since: the plan's doc opens at the step, on the map.
        if (docNow.current !== doc) {
          if (doc)
            window.dispatchEvent(
              new CustomEvent("anur:open-path", {
                detail: { path: doc, heading: box?.at(-1) ?? null, view: "map" },
              }),
            );
          return;
        }
        if (box)
          window.dispatchEvent(new CustomEvent("anur:show-box", { detail: { doc, path: box } }));
        const t = news.path ? latestRun(news.path) : undefined;
        // After the pick, which shows the box's own chats: then the step's.
        if (t)
          requestAnimationFrame(() => {
            openChat(t.id);
          });
      };
    }
  }, [allPlans, planDocs, tree, threads, docPath, latestRun, openChat, steps]);
  /** The plan bar on one of the plan's chats (38.10). */
  const planBar = (run: TaskRun | null) => {
    if (!run || !tree) return null;
    const lines = planLines(run, tree.sections, threads);
    return (
      <PlanBar
        summary={planSummary(run.box?.at(-1) ?? "Plan", lines)}
        lines={lines}
        onOpen={(path) => {
          const t = latestRun(path);
          if (t) openChat(t.id);
        }}
        onStop={
          run.ended
            ? undefined
            : () => {
                stopPlan(run.id);
              }
        }
      />
    );
  };

  /** A plan stopped before it starts on a tool (38.26): its card, on the plan's box. */
  /** A plan's step waiting on the person at this box: its Retry, Skip and I did it here too. */
  const heldControls = (on: readonly string[]) => {
    if (!docPlans.some((p) => stuck(p).some((w) => samePath(w.path, on)))) return null;
    if (latestRun(on)?.busy) return null;
    return (
      <StepControls
        onRetry={() => {
          retryHeld(on);
        }}
        onPass={(how, note) => {
          passHeld(how, note, on);
        }}
        tool={toolProblems([{ path: [...on] }], tools)[0] ?? null}
        onConnect={(url) => {
          void openWebLink(url);
        }}
      />
    );
  };
  const checkCard = (on: readonly string[]) => {
    const run = docPlans.find((p) => !!p.check?.length && !!p.box && samePath(p.box, on));
    if (!run?.check?.length || !run.box || !run.id) return null;
    const id = run.id;
    const out = new Set(run.check.map((c) => c.path.join("\u0000")));
    const ready = run.left
      .filter((l) => !out.has(l.path.join("\u0000")))
      .map((l) => l.path.at(-1) ?? "");
    return (
      <ToolCheckCard
        name={run.box.at(-1) ?? "Plan"}
        problems={run.check}
        ready={ready}
        onConnect={(url) => {
          void openWebLink(url);
        }}
        onSkip={() => {
          const r = plans.of(id);
          if (r?.check?.length) plans.put(id, skipChecked(r));
        }}
        onCancel={() => {
          plans.put(id, null);
        }}
      />
    );
  };

  // Start a new thread pressed in a section's card on the map (30.37): the map selected it; its box to type in is ready.
  useEffect(() => {
    const on = () => {
      setTabs((st) => openNew(st));
      requestAnimationFrame(() => {
        document.querySelector<HTMLTextAreaElement>(".think .think-input")?.focus();
      });
    };
    window.addEventListener("anur:map-new-thread", on);
    return () => {
      window.removeEventListener("anur:map-new-thread", on);
    };
  }, []);
  // /deeper on a box (31.5): a chat on that box, its answers faint under it to keep or drop.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (
        e as CustomEvent<{
          index: number;
          path: string[];
          question: string;
          plan?: boolean;
          voice?: boolean;
          picks?: { agent: AgentId; options: { id: string; value: string }[] };
          seen?: string;
        }>
      ).detail;
      const node = tree?.sections[d.index];
      if (!node || !samePath(node.path, d.path)) return;
      const on = { index: node.index, path: node.path };
      // Said aloud (voice mode): a plain question, answered short; not parts to keep.
      if (d.voice)
        void start(d.question, undefined, undefined, on, false, false, [], true, d.picks, d.seen);
      else void start(d.question, undefined, undefined, on, !d.plan, d.plan ?? false);
    };
    window.addEventListener("anur:map-ask", on);
    return () => {
      window.removeEventListener("anur:map-ask", on);
    };
  }, [tree, start]);
  // Send on a task whose run made something ready to go out (31.6): the person's go-ahead,
  // in its chat, so what is sent and what came back stay there.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ thread: string; what: string }>).detail;
      setOpen(d.thread);
      void sendReply(d.thread, `Send it: ${d.what}.`, []);
    };
    window.addEventListener("anur:run-send", on);
    return () => {
      window.removeEventListener("anur:run-send", on);
    };
  });
  // Build or Check pressed on a section's box on the map (30.32): the same as the links here.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (
        e as CustomEvent<{
          index: number;
          path: string[];
          purpose: "build" | "check";
          /** What the person added from the map's `/` list (31.20). */
          note?: string;
        }>
      ).detail;
      const node = tree?.sections[d.index];
      if (!node || !samePath(node.path, d.path)) return;
      const at = { index: node.index, path: node.path };
      if (d.purpose === "build") build(at, d.note);
      else void start(d.note || "-", d.purpose, undefined, at);
    };
    window.addEventListener("anur:map-section-action", on);
    return () => {
      window.removeEventListener("anur:map-section-action", on);
    };
  }, [tree, start, build]);

  /** Dropping files, rows from the files panel, or links on Think adds them as inputs. */
  const dropProps = () =>
    writable && files
      ? {
          onDragOver: (e: React.DragEvent) => {
            const t = e.dataTransfer.types;
            if (!t.includes("Files") && !t.includes(PANEL_PATHS) && !t.includes("text/uri-list"))
              return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setDropOver(true);
          },
          onDragLeave: (e: React.DragEvent) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOver(false);
          },
          onDrop: (e: React.DragEvent) => {
            setDropOver(false);
            const dt = e.dataTransfer;
            let files = [...dt.files].map((f) => anur.pathOf(f)).filter(Boolean);
            if (files.length === 0 && dt.types.includes(PANEL_PATHS)) {
              try {
                const listed: unknown = JSON.parse(dt.getData(PANEL_PATHS));
                if (Array.isArray(listed))
                  files = listed.filter((p): p is string => typeof p === "string");
              } catch {
                // Not a list of paths.
              }
            }
            const links =
              files.length > 0
                ? []
                : dt
                    .getData("text/uri-list")
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter((l) => /^https?:\/\//i.test(l));
            if (files.length === 0 && links.length === 0) return;
            e.preventDefault();
            // Files and folders wait in the composer; a link goes into the message as text.
            if (files.length) attach(files);
            else setInserted((x) => ({ text: links.join(" "), n: (x?.n ?? 0) + 1 }));
          },
        }
      : {};

  /** A picked option goes into the page, where ⌘Z takes it back; the thread remembers the pick. */
  /** Options this page put in the doc: the chat's view can lag behind, as Connect's does on the web. */
  const usedHere = useRef(new Set<string>());
  /** An option just put in the doc shows as used at once; the thread's own record follows. */
  const shownUsed = (thread: string, option: string) => {
    usedHere.current.add(option);
    setThreads((ts) =>
      ts.map((th) =>
        th.id !== thread
          ? th
          : {
              ...th,
              items: th.items.map((i) =>
                i.kind !== "options" || !i.options.some((o) => o.id === option)
                  ? i
                  : i.several
                    ? { ...i, added: i.added.includes(option) ? i.added : [...i.added, option] }
                    : { ...i, used: option },
              ),
            },
      ),
    );
  };
  const useOption = (
    t: ThreadView,
    option: {
      id: string;
      title: string;
      text: string;
      task?: boolean | undefined;
    },
    how: "replace" | "subsection" | "also",
    heading: string | null = null,
    /** For "also": the option already picked, which moves into its own subsection. */
    picked: { title: string } | null = null,
  ) => {
    const main = page();
    // The page's sections as they are now: Add all adds one after another, and
    // the second must find the heading the first just wrote.
    const sections = main
      ? sectionsOf(main.state, docPath?.split("/").pop() ?? docPath ?? "").sections
      : tree?.sections;
    // A task proposed for another box goes under that box (2026-12-12); anything else, its chat's.
    const home = boxOfOption(t, option.id);
    const section = sections?.find((x) => home && samePath(home, x.path));
    if (!main || !docPath || !section) {
      setError("This chat's box is gone, so the option has nowhere to go.");
      return;
    }
    // An idea the person kept, which the tips wait for. A task lands by itself (landTasks).
    if (!option.task) window.dispatchEvent(new CustomEvent("anur:option-used"));
    // A task /plan offered (31.7) is kept as a task: its heading carries ◌.
    if (t.plans || option.task) option = { ...option, title: `${option.title.trim()} ◌` };
    // A decision with its own name goes under a subsection of that name:
    // into the one already there, nearest first at any depth, else a new one.
    let node = section;
    let put = option;
    // A narrower part, found exploring a part: under that part, which comes with it if new.
    const parent = partParent(threads, t, option.id);
    if (parent) {
      const own = sections?.find(
        (x) =>
          x.path.length === section.path.length + 1 &&
          samePath(x.path.slice(0, section.path.length), section.path) &&
          x.path.at(-1)?.trim().toLowerCase() === parent.title.trim().toLowerCase(),
      );
      // The option's text and its use in the thread are one step for ⌘Z.
      const ok = asOneStep(main, () => {
        const wrote = own
          ? putOption(main, docPath.split("/").pop() ?? docPath, own, option, "subsection")
          : putOption(
              main,
              docPath.split("/").pop() ?? docPath,
              section,
              {
                title: parent.title,
                text: `${parent.text.trim()}\n\n${nestedSection(section, option.title, option.text)}`,
              },
              "subsection",
            );
        if (wrote)
          main.dispatch({
            effects: chatDid({
              type: "option",
              thread: t.id,
              path: docPath,
              option: option.id,
              how: "subsection",
            }),
          });
        return wrote;
      });
      if (!ok) {
        setError("This chat's box is gone, so the option has nowhere to go.");
        return;
      }
      shownUsed(t.id, option.id);
      void anur.call("thread:use-option", {
        thread: t.id,
        path: docPath,
        text: main.state.doc.toString(),
        option: option.id,
        how: "subsection",
      });
      return;
    }
    // "Also": beside the option already picked, as its own subsection.
    let mode: "replace" | "subsection" | "beside" = how === "also" ? "beside" : how;
    if (heading) {
      const name = heading.trim().toLowerCase();
      const own = sections
        ?.filter(
          (x) =>
            x.path.length > section.path.length &&
            samePath(x.path.slice(0, section.path.length), section.path) &&
            x.path.at(-1)?.trim().toLowerCase() === name,
        )
        .sort((a, b) => a.path.length - b.path.length)[0];
      // Kept among several: its own subsection under the decision's, made with it if new.
      if (own) {
        node = own;
        mode = how === "subsection" ? "subsection" : how === "also" ? "beside" : "replace";
      } else if (how === "subsection") {
        put = {
          ...option,
          title: heading,
          text: nestedSection(section, option.title, option.text),
        };
        mode = "subsection";
      } else {
        put = { ...option, title: heading };
        mode = "subsection";
      }
    }
    const usedHow = how === "also" ? "also" : mode === "beside" ? "subsection" : mode;
    const landed = asOneStep(main, () => {
      const ok = putOption(main, docPath.split("/").pop() ?? docPath, node, put, mode, picked);
      if (ok)
        main.dispatch({
          effects: chatDid({
            type: "option",
            thread: t.id,
            path: docPath,
            option: option.id,
            how: usedHow,
          }),
        });
      return ok;
    });
    if (!landed) {
      setError("This chat's box is gone, so the option has nowhere to go.");
      return;
    }
    shownUsed(t.id, option.id);
    void anur.call("thread:use-option", {
      thread: t.id,
      path: docPath,
      text: main.state.doc.toString(),
      option: option.id,
      how: usedHow,
    });
  };

  /** Skip a proposed part, or undo that: the thread remembers, the doc is untouched. */
  const skipOption = (t: ThreadView, option: string, skip: boolean) => {
    if (!docPath) return;
    void anur.call("thread:skip-option", {
      thread: t.id,
      path: docPath,
      text: docText(),
      option,
      skip,
    });
  };

  /** The tasks a reply added, still as they landed: what its line's Undo takes off (2026-12-12). */
  const landedNow = (
    t: ThreadView,
    item: Extract<ThreadView["items"][number], { kind: "options" }>,
  ) => {
    const main = page();
    const box = item.box ?? t.path;
    if (!main || !box) return [];
    const opts = item.options.filter(
      (o) => item.added.includes(o.id) && !item.skipped.includes(o.id),
    );
    if (opts.length === 0) return [];
    const name = docPath?.split("/").pop() ?? docPath ?? "";
    return landedUnchanged(
      sectionsOf(main.state, name).sections,
      main.state.doc.toString(),
      box,
      opts,
    );
  };
  const takeBackable = (
    t: ThreadView,
    item: Extract<ThreadView["items"][number], { kind: "options" }>,
  ) => landedNow(t, item).length > 0;
  /** Undo on a task line: the tasks it added come off the page and the map, one step for ⌘Z. */
  const takeBack = (
    t: ThreadView,
    item: Extract<ThreadView["items"][number], { kind: "options" }>,
  ) => {
    const main = page();
    const hits = landedNow(t, item);
    if (!main || !docPath || hits.length === 0) return;
    asOneStep(main, () => {
      main.dispatch({
        changes: hits.map((h) => ({ from: h.from, to: h.to })),
        // Tagged, or the editor's filter drops it (editor-filter.ts).
        userEvent: "delete.task",
        effects: hits.map((h) =>
          chatDid({ type: "step-off", thread: t.id, path: docPath, action: h.option, off: true }),
        ),
      });
    });
    for (const h of hits) skipOption(t, h.option, true);
  };

  /** Explore this: its own thread, clean of the other options (30.18). */
  const exploreOption = (t: ThreadView, option: string, ask?: string): Promise<boolean> => {
    if (!docPath) return Promise.resolve(false);
    setError(null);
    return anur
      .call("thread:explore-option", {
        thread: t.id,
        path: docPath,
        text: docText(),
        option,
        ...(ask ? { ask } : {}),
        agent: newAgent,
        options: newChoices.map((o) => ({ id: o.id, value: o.current })),
        ...(attached.length ? { files: attached.map((a) => a.path) } : {}),
      })
      .then((r) => {
        if (r.kind === "refused") {
          setError(r.reason);
          return false;
        }
        setThreads((ts) => [...ts.filter((x) => x.id !== r.thread.id), r.thread]);
        setAttached([]);
        setOptHome(null);
        setOpen(r.thread.id);
        return true;
      });
  };

  /**
   * Tasks land at once (2026-12-11, every task since 2026-12-17): put in the page as Keep
   * would, every task of a set in one ⌘Z step. Main lands them instead while no page shows
   * the doc, and stops marking a set once anything was decided on it.
   */
  // Tries per set (land-tasks.ts): done once its tasks show as added; a try that found the
  // page not ready (its box not drawn yet) is tried again on the next update.
  const landTries = useRef(new Map<string, number>());
  const landTasks = useRef<() => void>(() => undefined);
  landTasks.current = () => {
    if (!writable || !docPath) return;
    for (const { thread: t, options } of setsToLand(threads, landTries.current, usedHere.current)) {
      asOneStep(page(), () => {
        for (const o of options) useOption(t, { ...o, task: true }, "subsection");
      });
      // Voice mode: the map goes to what its chat added, wherever it landed (2026-12-12).
      const box = boxOfOption(t, options[0]?.id ?? "");
      const first = options[0];
      if (t.id === voiceChat() && box && first)
        window.dispatchEvent(
          new CustomEvent("anur:follow-box", { detail: { path: [...box, first.title] } }),
        );
    }
  };
  useEffect(() => {
    landTasks.current();
  }, [threads]);

  /**
   * Use or Explore pressed on a choice on the map (30.32): the same as its
   * card's buttons here, so the doc and the thread can't tell them apart.
   */
  const onMapChoice = useRef<
    (d: { thread: string; option: string; act: "use" | "explore" | "skip" }) => void
  >(() => undefined);
  onMapChoice.current = ({ thread: id, option, act }) => {
    const t = threads.find((x) => x.id === id);
    const item = t?.items.find(
      (x): x is Extract<ThreadView["items"][number], { kind: "options" }> =>
        x.kind === "options" && x.options.some((o) => o.id === option),
    );
    const o = item?.options.find((x) => x.id === option);
    if (!t || !item || !o) return;
    const press = choicePress(item, o.id, act);
    if (press?.kind === "explore") void exploreOption(t, o.id);
    else if (press?.kind === "skip") {
      // Dropped: in the page's history, so ⌘Z brings it back (31.1).
      if (docPath)
        page()?.dispatch({
          effects: chatDid({
            type: "step-off",
            thread: t.id,
            path: docPath,
            action: o.id,
            off: true,
          }),
        });
      skipOption(t, o.id, true);
    } else if (press) {
      const picked = item.options.find((x) => x.id === item.used) ?? null;
      useOption(t, o, press.how, press.heading, press.how === "also" ? picked : null);
    }
  };
  useEffect(() => {
    const on = (e: Event) => {
      onMapChoice.current(
        (e as CustomEvent<{ thread: string; option: string; act: "use" | "explore" | "skip" }>)
          .detail,
      );
    };
    window.addEventListener("anur:map-choice", on);
    return () => {
      window.removeEventListener("anur:map-choice", on);
    };
  }, []);

  /** "Use in doc": a reply's text added at the end of its thread's section, ⌘Z to undo. */
  const addToSection = (t: ThreadView, text: string) => {
    const main = page();
    const node = tree?.sections.find((x) => t.path && samePath(t.path, x.path));
    if (!main || !node) {
      setError("This chat's box is gone, so the reply has nowhere to go.");
      return;
    }
    appendToSection(main, node, text);
    main.focus();
  };

  /** Make one's own chat private (on this Mac only) or public, as its lock or menu says. */
  const setPrivacy = (t: ThreadView, on: boolean) => {
    if (!docPath) return;
    const mark = (value: boolean) => {
      setThreads((ts) => ts.map((x) => (x.id === t.id ? { ...x, private: value } : x)));
    };
    mark(on);
    void anur
      .call("thread:private", { thread: t.id, path: docPath, text: docText(), private: on })
      .then((r) => {
        if (r.kind === "ok") return;
        mark(!on);
        setError(r.reason);
      });
  };

  /** A chat's menu: its ⋯ inside, and a right-click on its row, which is the same. */
  const chatMenu = (t: ThreadView, close: () => void, fromRow: boolean) => {
    if (!docPath || !tree) return null;
    const theirs = shared ? (t.owner ?? null) : null;
    return (
      <>
        {theirs ? null : (
          <button
            type="button"
            role="menuitem"
            className="panel-menu-item"
            onClick={() => {
              close();
              const rename = () => {
                const el = titleEl.current;
                if (!el) return;
                el.focus();
                window.getSelection()?.selectAllChildren(el);
              };
              if (!fromRow) {
                rename();
                return;
              }
              setOpen(t.id);
              requestAnimationFrame(() => {
                requestAnimationFrame(rename);
              });
            }}
          >
            Rename
          </button>
        )}
        {t.path && docPath !== FOLDER_DOC ? (
          <button
            type="button"
            role="menuitem"
            className="panel-menu-item"
            onClick={() => {
              close();
              const i = tree.sections.findIndex((x) => samePath(t.path, x.path));
              if (i >= 0) onJump(i);
            }}
          >
            <span className="truncate">
              Show {t.path.at(-1) ?? ""} on the {view}
            </span>
          </button>
        ) : null}
        {t.path ? (
          <button
            type="button"
            role="menuitem"
            className="panel-menu-item"
            title={`A new chat on this ${part}, from its text`}
            onClick={() => {
              close();
              const i = tree.sections.findIndex((x) => t.path && samePath(t.path, x.path));
              if (i >= 0) onJump(i);
              setTabs((st) => openNew(st));
              requestAnimationFrame(() => {
                document.querySelector<HTMLTextAreaElement>(".think .think-input")?.focus();
              });
            }}
          >
            Start fresh
          </button>
        ) : null}
        {t.agent === "claude-code" && !theirs ? (
          <button
            type="button"
            role="menuitem"
            className="panel-menu-item"
            title="Go on with this chat in the Claude Code app: send /resume there to pick it up"
            disabled={t.busy}
            onClick={() => {
              close();
              void anur.call("thread:open-in-claude", { thread: t.id });
            }}
          >
            Open in Claude Code
          </button>
        ) : null}
        {t.session ? <SessionIdItem id={t.session} close={close} /> : null}
        <hr className="panel-menu-rule" />
        {theirs || !shared || t.privateLocked ? null : (
          <button
            type="button"
            role="menuitem"
            className="panel-menu-item with-icon"
            title={
              t.private
                ? "Put it back in the folder, for everyone who shares it"
                : "Keep it on this Mac only: no one else sees it"
            }
            disabled={t.busy}
            onClick={() => {
              close();
              setPrivacy(t, !t.private);
            }}
          >
            {t.private ? <UnlockIcon /> : <LockIcon />}
            {t.private ? "Share with the folder" : "Make private"}
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          className="panel-menu-item"
          title={
            t.closed
              ? `Show it with this ${part}'s chats again`
              : `Hide it from this ${part}'s chats; nothing is deleted`
          }
          disabled={t.busy}
          onClick={() => {
            close();
            const closed = !t.closed;
            setThreads((ts) => ts.map((x) => (x.id === t.id ? { ...x, closed } : x)));
            void anur.call("thread:close", {
              thread: t.id,
              path: docPath,
              text: docText(),
              closed,
            });
            if (closed) setTabs((st) => tabForget(st, t.id));
          }}
        >
          {t.closed ? "Reopen" : "Close chat"}
        </button>
        <button
          type="button"
          role="menuitem"
          className="panel-menu-item danger"
          disabled={t.busy || Boolean(theirs)}
          title={theirs ? `Only ${theirs} can delete this chat` : undefined}
          onClick={() => {
            close();
            if (
              !window.confirm(
                `Delete “${t.title}”? Its messages and the edits it proposes go at once. This can't be undone.`,
              )
            )
              return;
            void anur.call("thread:delete", { thread: t.id }).then((r) => {
              if (r.kind === "refused") {
                setError(r.reason);
                return;
              }
              setTabs((st) => tabForget(st, t.id));
              setThreads((ts) => ts.filter((x) => x.id !== t.id));
              // The map draws threads too: it drops this one.
              window.dispatchEvent(
                new CustomEvent("anur:thread-deleted", { detail: { thread: t.id } }),
              );
              reload();
            });
          }}
        >
          Delete chat…
        </button>
        {t.by ? (
          <>
            <hr className="panel-menu-rule" />
            <span className="panel-menu-note">
              {t.by}
              {t.startedAt
                ? ` · ${new Date(t.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
                : ""}
            </span>
          </>
        ) : null}
      </>
    );
  };
  const openRowMenu = useCallback(
    (t: ThreadView, at: { x: number; y: number }) => {
      if (writable) setRowMenu({ id: t.id, ...at });
    },
    [writable],
  );

  const rowThread = rowMenu ? threads.find((x) => x.id === rowMenu.id) : undefined;
  // Chats that finished while their tab was behind show ✓ there until opened.
  const [finished, setFinished] = useState<ReadonlySet<string>>(() => new Set());
  const wasBusy = useRef(new Map<string, boolean>());
  useEffect(() => {
    const now = tabsNow.current;
    const ended = threads.filter(
      (t) =>
        wasBusy.current.get(t.id) === true &&
        !t.busy &&
        t.id !== frontChat(now) &&
        now.tabs.includes(t.id),
    );
    for (const t of threads) wasBusy.current.set(t.id, t.busy);
    if (ended.length > 0) setFinished((f) => new Set([...f, ...ended.map((t) => t.id)]));
  }, [threads]);
  useEffect(() => {
    if (open === null || !finished.has(open)) return;
    setFinished((f) => new Set([...f].filter((id) => id !== open)));
  }, [open, finished]);
  // ⌘⇧] and ⌘⇧[: the next and previous tab, as in a browser; an editor's own use of them wins.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !modHeld(e) || !e.shiftKey || e.altKey) return;
      const by = e.code === "BracketRight" ? 1 : e.code === "BracketLeft" ? -1 : 0;
      if (by === 0 || tabsNow.current.tabs.length < 2) return;
      e.preventDefault();
      setTabs((st) => tabCycle(st, by));
    };
    window.addEventListener("keydown", on);
    return () => {
      window.removeEventListener("keydown", on);
    };
  }, []);
  // A tab whose chat is gone (deleted, or on another Mac) goes once the doc's chats are in.
  useEffect(() => {
    if (loading) return;
    setTabs((st) =>
      tabPrune(
        st,
        (id) =>
          id.startsWith("starting:") || id.startsWith("draft:") || threads.some((t) => t.id === id),
      ),
    );
  }, [loading, threads]);
  const chatOf = useCallback(
    (id: string): ThreadView | null =>
      threads.find((t) => t.id === id) ??
      (starting?.id === id ? starting : null) ??
      (draft?.id === id ? draft : null),
    [threads, starting, draft],
  );
  const newChatTab = () => {
    // Beside a space chat, + is a new chat on the file in front: the space chat keeps its tab.
    if (beside?.file) {
      beside.file.open();
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent("anur:open-panel", { detail: { handled: false } }));
        document.querySelector<HTMLTextAreaElement>(".think .think-input")?.focus();
      }, 80);
      return;
    }
    setTabs((st) => openNew(st));
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>(".think .think-input")?.focus();
    });
  };
  const lead: SideTab[] = spaceIds.flatMap((id) => {
    const t = spaceChats.find((x) => x.id === id);
    if (!t) return [];
    return [
      {
        key: id,
        name: t.title.trim() || "New chat",
        mark: "space" as const,
        state: t.busy ? "running" : prompts.some((p) => p.thread === id) ? "needs-you" : null,
        onOpen: () => beside?.space?.open(id),
        onClose: () => beside?.space?.close(id),
      },
    ];
  });
  // The file's chats, while a space chat shows: one tab, named as its front tab was last seen.
  const fileSeen = beside?.file?.shown ? frontSeen.get(beside.file.path) : undefined;
  const trail: SideTab[] =
    beside?.file?.shown && open !== null
      ? [
          {
            key: beside.file.path,
            name: fileSeen?.title ?? "New chat",
            mark: fileSeen?.chat ?? null,
            state: null,
            onOpen: beside.file.open,
          },
        ]
      : [];
  // With one chat the strip would only repeat its title: it shows from the second, as Safari's
  // tab bar does. The chat's own row then carries + for another.
  const oneTab = tabs.tabs.length < 2;
  // A space chat with a file in front always has its strip: its mark says which chat this is,
  // and + is the way to the file's own.
  const besideShown = lead.length > 0 || (!!beside?.file && open !== null);
  const tabStrip =
    (stripShown(tabs) && !oneTab) || besideShown ? (
      <ChatTabStrip
        tabs={tabs}
        lead={lead}
        trail={trail}
        space={docPath === FOLDER_DOC}
        chatOf={chatOf}
        stateOf={stateOf}
        finished={finished}
        askOf={(id) => prompts.find((p) => p.thread === id)?.title ?? null}
        stepOf={(id) => {
          const run = docPlansAll.find((p) => !!p.id && planTabs.current.get(p.id) === id);
          // The count its bar shows (38.10): steps ended, of all.
          if (!run || !tree) return null;
          const steps = planLines(run, tree.sections, threads).filter((l) => l.state !== "section");
          const ended = steps.filter((l) => l.state === "done" || l.state === "skipped").length;
          return `${String(ended)} of ${String(steps.length)}`;
        }}
        whereOf={(t) => (t.path ? (t.path.at(-1) ?? null) : null)}
        closed={closedTabs}
        onFront={(i) => {
          setTabs((st) => (i === st.front ? st : { ...st, front: i }));
        }}
        onClose={(i) => {
          const id = tabs.tabs[i] ?? null;
          if (id && !id.startsWith("starting:") && !id.startsWith("draft:"))
            setClosedTabs((c) => [id, ...c.filter((x) => x !== id)].slice(0, 5));
          setTabs((st) => tabClose(st, i));
        }}
        onNew={newChatTab}
        onReopen={(id) => {
          setClosedTabs((c) => c.filter((x) => x !== id));
          setTabs((st) => openNew(st, id));
        }}
      />
    ) : null;
  const body = ((): ReactNode => {
    if (!docPath || !tree)
      return <p className="quiet">Chats on the section you're in show here.</p>;
    if (!section) return <p className="quiet">Put the cursor in a section to think about it.</p>;

    /** Why the agent can't run threads now, with Try again; nothing when it can. */
    const notConnected = (id: AgentId) => {
      const s = statuses[id];
      if (!runsThreads(id))
        return (
          <div className="think-banner" role="status">
            <p>{AGENTS[id].why}</p>
          </div>
        );
      if (s?.connected !== false) return null;
      return (
        <div className="think-banner" role="status">
          <p>{s.reason ?? "The agent isn't connected."}</p>
          <button
            type="button"
            className="think-button"
            onClick={() => {
              void anur.call("agent:status", { connect: true, agent: id }).then(noteStatus);
            }}
          >
            Try again
          </button>
        </div>
      );
    };

    /**
     * No agent on: in place of a message box, the way to turn one on, or, when none
     * is on this computer to switch on, the Connect window's steps to install one.
     */
    /** On the web, with no agent ready through Anur Connect: how to get it, from the web. */
    const webAgent = webConnect ? (
      <div className="think-no-agent think-no-agent-connect" role="group" aria-label="No agent">
        <webConnect.Panel />
      </div>
    ) : null;
    const noAgent = (says: string) =>
      toInstall ? (
        <div className="think-no-agent think-no-agent-connect" role="group" aria-label="No agent">
          <ConnectPrompt />
        </div>
      ) : (
        <div className="think-no-agent" role="group" aria-label="No agent">
          <p>{says}</p>
          <button type="button" className="think-button" onClick={openAgents}>
            Turn on an agent
          </button>
        </div>
      );

    /** A new chat's agent, mode and model: the same under a box and under an option. */
    const newPickers = (
      <AgentChoices
        agent={newAgent}
        agents={agentsOn ?? []}
        options={newChoices}
        disabled={!writable}
        onAgent={setNewAgent}
        setOptions={setNewChoices}
      />
    );
    /** What `/` offers of Anur's on this box: Execute only where there is a task to do. */
    const boxActions = ACTIONS.filter(
      (a) => a.run !== "build" || canExecute(tree.sections, section.path),
    );
    /** The chat in front is about the box the panel is on, so an action sent in it runs there. */
    const onThisBox = !about && !!thread?.path && samePath(thread.path, section.path);
    const startWith = (m: string, command: string | undefined, from?: ThreadView) =>
      start(
        m,
        undefined,
        from,
        undefined,
        false,
        false,
        [],
        false,
        undefined,
        undefined,
        false,
        false,
        command,
      );
    /** One of Anur's actions sent from a chat box: on this box, with what was typed after it. */
    const runAction = async (run: NameCommand, note: string): Promise<boolean> => {
      if (run === "build") {
        build(undefined, note || undefined);
        return true;
      }
      if (run === "check") return start(note || "-", "check");
      if (run === "plan")
        return start(
          note ? `/plan\n${note}` : "/plan",
          undefined,
          undefined,
          undefined,
          false,
          true,
        );
      return start(
        `/deeper\nWhat are the narrower ideas inside “${section.path.at(-1) ?? ""}”?${note ? ` ${note}` : ""}`,
        undefined,
        undefined,
        undefined,
        true,
      );
    };
    /** The Ask box at a panel view's foot, with what stands in for it: the same for a box and an option. */
    const askBox = (o: {
      id: string;
      /** Where its unsent text is kept, as it was before PanelView. */
      draftKey: string;
      placeholder: string;
      chip?: React.ReactNode;
      onSend: (m: string, command?: string) => Promise<boolean>;
      /** Anur's actions its `/` list offers. */
      actions: readonly SlashAction[];
    }) => (
      <>
        {/* A plan's step waiting on the person here (38.11). */}
        {heldControls(section.path)}
        {/* A plan stopped before it starts on a tool (38.26). */}
        {checkCard(section.path)}
        {/* No agent on: only the way to turn one on, below. */}
        {webAgent || agentsOn?.length === 0 ? null : notConnected(newAgent)}
        {error ? <p className="think-error">{error}</p> : null}
        {webAgent ??
          (agentsOn?.length === 0
            ? noAgent("Turn on an agent to ask about this.")
            : (signedOut(newAgent) ?? (
                <Composer
                  key={o.id}
                  draftKey={o.draftKey}
                  placeholder={o.placeholder}
                  chip={o.chip}
                  sendLabel="Start chat"
                  noVoice={noun === "space"}
                  voiceChat={{ thread: null, agent: newAgent, options: newChoices }}
                  {...composerAttach}
                  pickers={newPickers}
                  lock={
                    !shared || webPrivate ? null : (
                      <PrivacyLock
                        on={privateNext || alwaysPrivate}
                        disabled={alwaysPrivate}
                        onToggle={() => {
                          setPrivateNext((v) => !v);
                        }}
                      />
                    )
                  }
                  busy={false}
                  disabled={!writable || !runsThreads(newAgent)}
                  slash={{ agent: newAgent, actions: o.actions, commands: newCommands }}
                  onSend={o.onSend}
                />
              )))}
      </>
    );

    // A faint option opened with ⌘-click: what it is, its chats, and a box to ask about it,
    // as a box's own view has (31.12). Asking starts a Deeper chat on it.
    const optFrom = !thread && optHome ? threads.find((t) => t.id === optHome.thread) : undefined;
    const opt = optFrom?.items
      .flatMap((x) => (x.kind === "options" ? x.options : []))
      .find((x) => x.id === optHome?.option);
    if (optFrom && opt) {
      const chats = threads.filter((t) => t.explores?.option === opt.id);
      return (
        <PanelView
          back={{
            label: section.path.at(-1) ?? "",
            onBack: () => {
              setOptHome(null);
            },
          }}
          ask={askBox({
            id: `option:${opt.id}`,
            draftKey: `option:${space}:${docPath}#${opt.id}`,
            placeholder: `Ask about ${opt.title}…`,
            actions: NO_ACTIONS,
            onSend: (m) =>
              exploreOption(optFrom, opt.id, sentCommand(m) === "deeper" ? undefined : m),
          })}
        >
          <h2 className="think-section">{opt.title}</h2>
          <p className="think-option-where quiet">An idea not in the doc yet</p>
          <div className="think-option-why">
            <Markdown text={opt.text} />
          </div>
          <ThreadList
            threads={[...chats, optFrom]}
            onOpen={(id, behind) => {
              if (!behind) setOptHome(null);
              openChat(id, behind);
            }}
          />
        </PanelView>
      );
    }

    if (thread) {
      const asks = prompts.filter((p) => p.thread === thread.id);
      // Who answered heads each reply: above its first step or its text, once per turn.
      const folded = foldSteps(mergeLanded(thread.items), thread.busy);
      /** Every Use all but the latest folds to one link, so the thread isn't a column of them. */
      const earlierUsedAll = thread.items
        .flatMap((x, n) => (x.kind === "used-all" ? [n] : []))
        .slice(0, -1);
      // A branch shows the chat it carries from its parent first, as in Claude chat.
      const carried = (t: ThreadView, seen: Set<string>): ThreadItem[] => {
        const from = t.branchedFrom;
        const parent = from ? threads.find((x) => x.id === from.thread) : undefined;
        if (!from || from.upTo === undefined || !parent || seen.has(parent.id)) return [];
        return [
          ...carried(parent, new Set([...seen, parent.id])),
          ...parent.items.slice(0, from.upTo + 1),
        ];
      };
      const inherited = carried(thread, new Set([thread.id])).flatMap((x) =>
        x.kind === "message" ? [x] : [],
      );
      // The agent shows before its first reply, then only where another agent answers.
      const firstInherited = inherited.findIndex((m) => m.role === "agent");
      const whoBefore = whoMarks(
        folded.map(({ item, i }) => ({
          i,
          mine: item.kind === "message" && item.role === "person",
          theirs: item.kind === "tool" || (item.kind === "message" && item.role === "agent"),
          agent: turnAgent(thread, item),
        })),
        firstInherited >= 0 ? thread.agent : null,
      );
      return (
        <div className={`think${dropOver ? " think-drop" : ""}`} {...dropProps()}>
          <div className="think-head">
            <button
              type="button"
              className="icon-button think-back"
              // Where back goes: the box selected now, which may not be this thread's.
              aria-label={`Chats on ${backTo}`}
              title={`Chats on ${backTo}`}
              onClick={() => {
                setOpen(null);
              }}
            >
              <BackIcon />
            </button>
            <h2
              className="think-title"
              ref={titleEl}
              // Click to rename: the name shows here, in the list and on the map.
              contentEditable={writable && !isDraft && !thread.owner ? "plaintext-only" : false}
              suppressContentEditableWarning
              spellCheck={false}
              title={thread.title}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
                if (e.key === "Escape") {
                  e.currentTarget.textContent = thread.title;
                  e.currentTarget.blur();
                }
              }}
              onBlur={(e) => {
                const name = e.currentTarget.textContent.replace(/\s+/g, " ").trim();
                if (!name || !docPath) {
                  e.currentTarget.textContent = thread.title;
                  return;
                }
                if (name === thread.title) return;
                setThreads((ts) => ts.map((t) => (t.id === thread.id ? { ...t, title: name } : t)));
                void anur.call("thread:rename", {
                  thread: thread.id,
                  path: docPath,
                  text: docText(),
                  title: name,
                });
              }}
            >
              {thread.title}
            </h2>
            {oneTab && !besideShown && writable && !isDraft ? (
              <button
                type="button"
                className="icon-button think-new-tab"
                aria-label="New chat"
                title="New chat"
                onClick={newChatTab}
              >
                <PlusIcon />
              </button>
            ) : null}
            {writable && docPath && !isDraft ? (
              <PanelMenu label="This chat" className="think-chat-menu" button={<MoreIcon />}>
                {(close) => chatMenu(thread, close, false)}
              </PanelMenu>
            ) : null}
          </div>
          {planBar(planOfChat(thread))}
          {/* Where it is, only when that isn't the box picked; an explored idea's way there. */}
          {!thread.path ||
          thread.explores ||
          !samePath(thread.path, section.path) ||
          (docPath === FOLDER_DOC && (thread.about ?? null) !== about) ? (
            <div className="think-head-where">
              {!thread.path ? (
                <span className="think-where quiet">its section is gone</span>
              ) : !samePath(thread.path, section.path) ? (
                <button
                  type="button"
                  className="think-where"
                  title={`Show this ${part} on the ${view}`}
                  onClick={() => {
                    const i = tree.sections.findIndex((x) => samePath(thread.path, x.path));
                    if (i >= 0) onJump(i);
                  }}
                >
                  {docPath === FOLDER_DOC ? "on the whole space" : `on ${thread.path.at(-1) ?? ""}`}
                </button>
              ) : (thread.about ?? null) !== about ? (
                // A chat about another file, or the space's own, opened over this file's.
                <span className="think-where quiet">
                  {thread.about ? `on ${aboutName(thread.about)}` : "on the whole space"}
                </span>
              ) : null}
              {thread.explores ? (
                <span className="think-where quiet think-branch-path">
                  {exploresPath(thread, threads).join(" › ")}
                </span>
              ) : null}
            </div>
          ) : null}
          <div className="think-chat" aria-live="polite" ref={chatRef}>
            {inherited.map((m, n) =>
              m.role === "agent" ? (
                <Fragment key={`from${String(n)}`}>
                  {n === firstInherited ? (
                    <div className="think-who" title={whoLabel(thread.agent, thread.options)}>
                      <AgentMark agent={thread.agent} />
                    </div>
                  ) : null}
                  <AgentReply
                    text={m.text}
                    at={m.at ?? null}
                    who={null}
                    onBranch={null}
                    onUse={null}
                  />
                </Fragment>
              ) : (
                <div key={`from${String(n)}`} className="think-message-wrap person">
                  <div className="think-message person">
                    <Markdown text={m.text} />
                  </div>
                  <MineActions text={m.text} at={m.at ?? null} />
                </div>
              ),
            )}
            {folded.map(({ item, i, steps, leads }, n) => (
              <Fragment key={`e${String(i)}`}>
                {whoBefore.has(i) ? (
                  // The agent that ran this turn, which may not be the one the thread is on now.
                  <div
                    className="think-who"
                    title={whoLabel(turnAgent(thread, item), thread.options)}
                  >
                    <AgentMark agent={turnAgent(thread, item)} />
                  </div>
                ) : null}
                {steps ? (
                  <StepsFold
                    key={`steps-${String(i)}`}
                    steps={steps}
                    running={thread.busy && i + steps.length === thread.items.length}
                  />
                ) : item.kind === "message" ? (
                  item.role === "agent" ? (
                    <AgentReply
                      key={i}
                      text={item.text}
                      at={item.at ?? null}
                      who={null}
                      onBranch={
                        writable && !thread.busy && !isDraft
                          ? () => {
                              setBranch({
                                thread: thread.id,
                                upTo: i,
                                title: thread.title,
                                excerpt: item.text.replace(/\s+/g, " ").slice(0, 60),
                              });
                              const at = tree.sections.findIndex(
                                (x) => thread.path && samePath(thread.path, x.path),
                              );
                              if (at >= 0) onJump(at);
                              // Straight into the child, as in Claude chat: saved on its first send.
                              const child: ThreadView = {
                                ...thread,
                                id: `draft:${thread.id}:${String(i)}`,
                                items: [],
                                branchedFrom: { thread: thread.id, title: thread.title, upTo: i },
                                busy: false,
                                closed: false,
                                reads: [],
                                tokens: null,
                                purpose: null,
                              };
                              setDraft(child);
                              setOpen(child.id);
                            }
                          : null
                      }
                      onUse={
                        writable && !thread.busy && thread.path && !isDraft
                          ? () => {
                              addToSection(thread, item.text);
                            }
                          : null
                      }
                      after={
                        leads && cardFollows(folded, n) ? (
                          <p className="think-from-answer quiet">From this answer</p>
                        ) : null
                      }
                    />
                  ) : (
                    <div key={i} className="think-message-wrap person">
                      {item.by ? <div className="think-by">{item.by}</div> : null}
                      <div className="think-message person">
                        <Markdown text={item.text} />
                      </div>
                      <MineActions text={item.text} at={item.at ?? null} />
                    </div>
                  )
                ) : item.kind === "tool" ? (
                  <div key={i} className={`think-step ${item.status}`} title={item.title}>
                    <span className="think-step-mark" aria-hidden="true">
                      {item.status === "failed" ? "×" : item.status === "completed" ? "✓" : "●"}
                    </span>
                    {serviceOf(item.title) ? <ServiceIcon service={serviceOf(item.title)} /> : null}
                    {toolLabel(item.title)}
                    {item.status === "completed" || item.status === "failed" ? "" : "…"}
                  </div>
                ) : item.kind === "options" ? (
                  // Ideas wait on the map, faint, with Keep · Drop (31.1): the map shows them, so the
                  // chat doesn't. Tasks land at once: one line says what and where (2026-12-12).
                  (() => {
                    const line = taskLine(item, thread.path);
                    if (!line) return null;
                    const undoable = writable && takeBackable(thread, item);
                    return (
                      <div key={i} className="think-step completed for-box">
                        <span className="think-step-mark" aria-hidden="true">
                          ◌
                        </span>
                        <span>
                          <span className={line.state === "taken back" ? "struck" : undefined}>
                            {line.titles}
                          </span>
                          <span className="quiet">
                            {[line.box, line.state].filter(Boolean).map((x) => ` · ${String(x)}`)}
                          </span>
                        </span>
                        {item.box && line.state !== "taken back" ? (
                          <button
                            type="button"
                            className="think-button"
                            title={`Show ${line.box} on the ${view}`}
                            onClick={() => {
                              const at = tree.sections.findIndex((x) => samePath(item.box, x.path));
                              if (at >= 0) onJump(at);
                            }}
                          >
                            Show
                          </button>
                        ) : null}
                        {undoable ? (
                          <button
                            type="button"
                            className="think-button"
                            title="Take these tasks off the map"
                            onClick={() => {
                              takeBack(thread, item);
                            }}
                          >
                            Undo
                          </button>
                        ) : null}
                      </div>
                    );
                  })()
                ) : item.kind === "auto-used" ? (
                  // One line per page changed: the reply already says what changed.
                  <ChangeRow
                    key={i}
                    doc={item.doc}
                    sections={item.sections}
                    state={item.undone ? "taken back" : null}
                  >
                    {item.undoable ? (
                      <button
                        type="button"
                        className="think-button"
                        onClick={() => {
                          void anur
                            .call("thread:auto-undo", { thread: thread.id, id: item.id })
                            .then((r) => {
                              if (r.kind === "refused") setError(r.reason);
                            });
                        }}
                      >
                        Undo
                      </button>
                    ) : !item.undone &&
                      item.doc === docPath &&
                      landedUndo.has(thread.id, item.doc, item.sections) ? (
                      <button
                        type="button"
                        className="think-button"
                        onClick={() => {
                          if (!landedUndo.run(thread.id, item.doc, item.sections)) return;
                          void anur.call("thread:auto-taken-back", {
                            thread: thread.id,
                            doc: item.doc,
                            sections: item.sections,
                          });
                        }}
                      >
                        Undo
                      </button>
                    ) : !item.undone && item.doc === docPath ? (
                      <span className="quiet" title={keyLabel("⌘Z on the page takes it back")}>
                        {keyLabel("⌘Z")}
                      </span>
                    ) : null}
                  </ChangeRow>
                ) : item.kind === "check" ? (
                  <CheckCard
                    key={i}
                    claims={item.claims}
                    corrected={item.corrected}
                    section={thread.path?.at(-1) ?? null}
                    state={(() => {
                      // Where it stands now, against the box's text (31.9): what the map's mark says too.
                      const node = tree.sections.find(
                        (x) => thread.path && samePath(x.path, thread.path),
                      );
                      const text = node
                        ? docText().slice(
                            node.headingRange?.to ?? node.ownRange.from,
                            node.ownRange.to,
                          )
                        : null;
                      return checkState(thread, text);
                    })()}
                    onKeep={
                      writable
                        ? (claim, source) => {
                            void anur.call("finding:decide", {
                              thread: thread.id,
                              add: { claim, source },
                            });
                          }
                        : null
                    }
                  />
                ) : item.kind === "finding" ? (
                  <FindingCard key={i} item={item} thread={thread.id} writable={writable} />
                ) : item.kind === "used-all" && earlierUsedAll.includes(i) && !showEarlier ? (
                  i === earlierUsedAll[0] ? (
                    <button
                      key={i}
                      type="button"
                      className="think-link think-earlier"
                      onClick={() => {
                        setShowEarlier(true);
                      }}
                    >
                      {`${String(earlierUsedAll.length)} earlier Use all${earlierUsedAll.length === 1 ? "" : "s"}`}
                    </button>
                  ) : null
                ) : item.kind === "used-all" ? (
                  <div key={i} className="think-changed auto compact" role="status">
                    <span
                      title={item.docs
                        .map(
                          (d) =>
                            `${d.doc.replace(/\.md$/i, "")}: ${d.sections.map((p) => p.at(-1) ?? "").join(", ")}`,
                        )
                        .join("\n")}
                    >
                      {item.undone ? "Taken back: " : "Used "}
                      {countOf(
                        item.docs.reduce((n, d) => n + d.sections.length, 0),
                        "edit",
                      )}{" "}
                      in {item.docs.map((d) => d.doc.replace(/\.md$/i, "")).join(", ")}
                      {item.kept.length > 0 ? (
                        <span className="quiet" title={item.kept.join("\n")}>
                          {` · ${String(item.kept.length)} kept as proposal${item.kept.length === 1 ? "" : "s"}`}
                        </span>
                      ) : null}
                    </span>
                    {item.undoable ? (
                      <button
                        type="button"
                        className="think-button"
                        onClick={() => {
                          void anur
                            .call("thread:undo-all", {
                              thread: thread.id,
                              id: item.id,
                              open: docPath ? { path: docPath, text: docText() } : null,
                            })
                            .then((r) => {
                              if (r.kind === "refused") setError(r.reason);
                              else if (r.left.length > 0)
                                setError(
                                  `Couldn't take back ${r.left.join(", ")}: it changed where the edits did. Use its History.`,
                                );
                            });
                        }}
                      >
                        Undo
                      </button>
                    ) : null}
                  </div>
                ) : item.kind === "proposed" ? (
                  <ChangeRow key={i} doc={item.doc} sections={item.sections} state="waiting">
                    <button
                      type="button"
                      className="think-button"
                      onClick={() => {
                        window.dispatchEvent(
                          new CustomEvent("anur:open-path", { detail: { path: item.doc } }),
                        );
                      }}
                    >
                      Open
                    </button>
                  </ChangeRow>
                ) : item.kind === "created" ? (
                  <div key={i} className="think-changed auto compact" role="status">
                    {/* The word and the path are one button, so a long path wraps right after
                        "Made", beside Undo, as the edited doc's row does. */}
                    <button
                      type="button"
                      className="think-link think-made"
                      onClick={() => {
                        window.dispatchEvent(
                          new CustomEvent("anur:open-path", { detail: { path: item.doc } }),
                        );
                      }}
                    >
                      {item.undone ? "Made, then taken back: " : "Made "}
                      <span className="think-made-path">{item.doc}</span>
                    </button>
                    {item.undoable ? (
                      <button
                        type="button"
                        className="think-button"
                        onClick={() => {
                          void anur
                            .call("thread:undo-created", { thread: thread.id, id: item.id })
                            .then((r) => {
                              if (r.kind === "refused") setError(r.reason);
                            });
                        }}
                      >
                        Undo
                      </button>
                    ) : null}
                  </div>
                ) : item.kind === "attached" ? (
                  <div key={i} className="think-sent-attachment">
                    <FileCard
                      path={item.label}
                      onOpen={() => {
                        openFile(item.label);
                      }}
                    />
                  </div>
                ) : item.kind === "proposed-action" ? (
                  <div
                    key={i}
                    className="think-proposed-action"
                    data-action={item.id}
                    role="group"
                    aria-label="Proposed step"
                  >
                    {/* An older chat's step (31.12): kept to read; new work is proposed as faint tasks on the map. */}
                    <div className="think-offer-head">
                      {item.run ? (
                        <button
                          type="button"
                          className="think-action-run"
                          onClick={() => {
                            if (item.run) setOpen(item.run);
                          }}
                        >
                          <span className="map-pill-icon">
                            {threads.find((t) => t.id === item.run)?.busy ? "…" : "✓"}
                          </span>{" "}
                          {item.title}
                        </button>
                      ) : (
                        <strong className={item.skipped ? "quiet" : undefined}>{item.title}</strong>
                      )}
                    </div>
                    <div className="think-offer-text">
                      <Markdown text={item.what} />
                    </div>
                  </div>
                ) : item.kind === "page-gone" ? (
                  // A page this thread took out (30.43), with the way to bring it back.
                  <div key={i} className="think-changed auto" role="status">
                    <span>
                      {item.back
                        ? item.why === "removed"
                          ? "Removed, then brought back: "
                          : "Kept "
                        : item.why === "removed"
                          ? "Removed "
                          : "Skipped "}
                      <strong>{item.doc}</strong>
                      {!item.back && item.why === "skipped"
                        ? ": its section was removed while this ran."
                        : !item.back
                          ? ", to the Trash."
                          : ""}
                    </span>
                    {item.back ? null : (
                      <button
                        type="button"
                        className="think-button"
                        onClick={() => {
                          void anur
                            .call("thread:page-back", { thread: thread.id, id: item.id })
                            .then((r) => {
                              if (r.kind === "refused") setError(r.reason);
                            });
                        }}
                      >
                        {item.why === "removed" ? "Undo" : "Keep it"}
                      </button>
                    )}
                  </div>
                ) : (
                  <div key={i} className="think-error" role="alert">
                    {limitWords(item.text)}
                  </div>
                )}
              </Fragment>
            ))}
            {thread.busy && asks.length === 0 ? (
              <Working
                agent={thread.agent}
                since={thread.busySince ?? null}
                doing={runningStep(thread.items)}
              />
            ) : null}
            {asks.map((p) =>
              p.plan ? (
                <PlanCard
                  key={p.request}
                  plan={p.plan}
                  build={thread.purpose === "build"}
                  options={p.options}
                  onPick={(o) => {
                    setPrompts((ps) => ps.filter((x) => x.request !== p.request));
                    void anur.call("thread:permission", { request: p.request, option: o.id });
                    if (!o.kind.startsWith("allow"))
                      requestAnimationFrame(() => {
                        document.querySelector<HTMLTextAreaElement>(".think .think-input")?.focus();
                      });
                  }}
                />
              ) : (
                <div key={p.request} className="think-ask" role="group" aria-label={p.title}>
                  <p>{p.title}</p>
                  <div className="think-ask-options">
                    {p.options.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        className={`think-button${o.kind.startsWith("allow") ? " primary" : ""}`}
                        onClick={() => {
                          setPrompts((ps) => ps.filter((x) => x.request !== p.request));
                          void anur.call("thread:permission", { request: p.request, option: o.id });
                        }}
                      >
                        {o.name}
                      </button>
                    ))}
                  </div>
                </div>
              ),
            )}
          </div>
          {notConnected(thread.agent)}
          {error ? <p className="think-error">{error}</p> : null}
          {!thread.busy
            ? (previews.find((p) => p.thread === thread.id)?.parts ?? []).map((part) => (
                <EditCard
                  key={part.path.join("\u0000")}
                  part={part}
                  view={view}
                  writable={writable}
                  onUse={() => {
                    window.dispatchEvent(
                      new CustomEvent("anur:use-preview", {
                        detail: { thread: thread.id, path: part.path },
                      }),
                    );
                  }}
                  onShow={() => {
                    window.dispatchEvent(
                      new CustomEvent("anur:show-preview", { detail: { thread: thread.id } }),
                    );
                  }}
                  onDrop={() => {
                    window.dispatchEvent(
                      new CustomEvent("anur:drop-preview", {
                        detail: { thread: thread.id, path: part.path },
                      }),
                    );
                  }}
                />
              ))
            : null}
          {/* Last before the reply box, so Use all is on screen where the chat ends. */}
          {!thread.busy ? (
            <ChangeSet thread={thread} writable={writable} autoApply={editsLand(thread.options)} />
          ) : null}
          {/* Pinned at the panel's foot, the thread scrolling under it, as the list's box is. */}
          <div className="think-reply-foot">
            {away ? (
              <button
                type="button"
                className={`think-to-end${thread.busy ? " working" : ""}`}
                aria-label={thread.busy ? "Working. Go to the end" : "Go to the end"}
                title="Go to the end"
                onClick={() => {
                  const scroller = scrollerOf();
                  if (!scroller) return;
                  following.current = true;
                  toEnd.current = true;
                  setAway(false);
                  scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
                }}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                  <path
                    d="M8 3v10M3.5 8.5 8 13l4.5-4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            ) : null}
            {thread.purpose === "build" &&
            !thread.busy &&
            stuck(planOfChat(thread)).some((w) => samePath(w.path, thread.path ?? [])) ? (
              <StepControls
                onRetry={() => {
                  retryHeld(thread.path);
                }}
                onPass={(how, note) => {
                  passHeld(how, note, thread.path);
                }}
                tool={toolProblems([{ path: thread.path ?? [] }], tools)[0] ?? null}
                onConnect={(url) => {
                  void openWebLink(url);
                }}
              />
            ) : null}
            {webAgent ??
              (agentsOn?.length === 0
                ? noAgent("Turn on an agent to reply in this chat.")
                : (signedOut(thread.agent) ?? (
                    <Composer
                      key={`thread:${thread.id}`}
                      draftKey={`thread:${thread.id}`}
                      placeholder="Reply in this chat"
                      sendLabel="Send"
                      // Voice mode started here goes on in this chat, which has the conversation.
                      voiceChat={{
                        // Someone else's chat, or a branch not sent yet, isn't gone on in.
                        thread: isDraft || thread.owner ? null : thread.id,
                        agent: thread.agent,
                        options: thread.options,
                      }}
                      noVoice={noun === "space"}
                      {...composerAttach}
                      lock={
                        isDraft || thread.owner || !shared || webPrivate ? null : (
                          <PrivacyLock
                            on={Boolean(thread.private)}
                            disabled={thread.busy || Boolean(thread.privateLocked)}
                            onToggle={() => {
                              setPrivacy(thread, !thread.private);
                            }}
                          />
                        )
                      }
                      pickers={
                        <>
                          <AgentPicker
                            value={thread.agent}
                            agents={agentsOn ?? []}
                            disabled={thread.busy}
                            onChange={(next) => {
                              // The other agent's own choices, read as a new chat's are: the last
                              // agent's mean nothing to it, and with none the picker would go.
                              const read = () =>
                                anur
                                  .call("agent:options", { agent: next })
                                  .then((r) => keptFor(r.options, next));
                              const taking = <
                                T extends { agent: AgentId; options: SessionOption[] },
                              >(
                                t: T,
                                options: SessionOption[],
                              ): T =>
                                t.agent === next && t.options.length === 0 ? { ...t, options } : t;
                              if (isDraft) {
                                setDraft((d) => (d ? { ...d, agent: next, options: [] } : d));
                                void read().then((o) => {
                                  setDraft((d) => (d ? taking(d, o) : d));
                                });
                                return;
                              }
                              setThreads((ts) =>
                                ts.map((t) =>
                                  t.id === thread.id ? { ...t, agent: next, options: [] } : t,
                                ),
                              );
                              void anur.call("thread:agent", { thread: thread.id, agent: next });
                              void read().then((o) => {
                                setThreads((ts) =>
                                  ts.map((t) => (t.id === thread.id ? taking(t, o) : t)),
                                );
                              });
                            }}
                          />
                          <OptionsPicker
                            options={thread.options}
                            disabled={thread.busy}
                            onChange={(id, value) => {
                              keepPick(thread.agent, id, value);
                              if (isDraft) {
                                setDraft((d) =>
                                  d
                                    ? {
                                        ...d,
                                        options: d.options.map((x) =>
                                          x.id === id ? { ...x, current: value } : x,
                                        ),
                                      }
                                    : d,
                                );
                                return;
                              }
                              setThreads((ts) =>
                                ts.map((t) =>
                                  t.id === thread.id
                                    ? {
                                        ...t,
                                        options: t.options.map((x) =>
                                          x.id === id ? { ...x, current: value } : x,
                                        ),
                                      }
                                    : t,
                                ),
                              );
                              void anur.call("thread:option", { thread: thread.id, id, value });
                            }}
                          />
                          {thread.tokens ? <ContextRing tokens={thread.tokens} /> : null}
                        </>
                      }
                      busy={thread.busy}
                      disabled={!writable || thread.path === null}
                      onStop={() => {
                        if (!thread.id.startsWith("starting:"))
                          void anur.call("thread:stop", { thread: thread.id });
                      }}
                      queue={queued[thread.id] ?? []}
                      onQueue={(message, command) => {
                        // One of Anur's actions has a chat of its own: nothing here to wait for.
                        const act = command || !onThisBox ? null : sentAction(message);
                        if (act) {
                          void runAction(act.run, act.note);
                          return;
                        }
                        const files = attached;
                        setAttached([]);
                        queue(thread.id, message, files, command);
                      }}
                      onUnqueue={(i) => {
                        setQueued((q) => ({
                          ...q,
                          [thread.id]: (q[thread.id] ?? []).filter((_, j) => j !== i),
                        }));
                      }}
                      onSendNow={(i) => {
                        // To the front of the line, and the agent stops what it is doing: the
                        // message goes as soon as that ends, as the queue sends its next.
                        setQueued((q) => {
                          const list = q[thread.id] ?? [];
                          const now = list[i];
                          return now
                            ? { ...q, [thread.id]: [now, ...list.filter((_, j) => j !== i)] }
                            : q;
                        });
                        if (!thread.id.startsWith("starting:"))
                          void anur.call("thread:stop", { thread: thread.id });
                      }}
                      slash={{
                        agent: thread.agent,
                        actions: onThisBox ? boxActions : NO_ACTIONS,
                        commands: chatCommands,
                      }}
                      onSend={async (message, command) => {
                        // One of Anur's actions runs on the chat's box, in a chat of its own.
                        const act = command || !onThisBox ? null : sentAction(message);
                        if (act) return runAction(act.run, act.note);
                        if (isDraft) return startWith(message, command, thread);
                        const own = command || !!commandOf(message, chatCommands);
                        // A reply that asks for an action on another box than this chat's runs there, and
                        // isn't put to this chat (layout/intent.ts).
                        if (
                          !own &&
                          (await toldElsewhere(
                            message,
                            thread.path?.at(-1) ?? section.path.at(-1) ?? "",
                          ))
                        )
                          return true;
                        // Its agent removed or switched off since: the reply runs on the one new chats
                        // start on, and the chat moves to it, as Anur Connect does for the web.
                        if (agentsOn && agentsOn.length > 0 && !agentsOn.includes(thread.agent)) {
                          setThreads((ts) =>
                            ts.map((t) =>
                              t.id === thread.id ? { ...t, agent: newAgent, options: [] } : t,
                            ),
                          );
                          await anur.call("thread:agent", { thread: thread.id, agent: newAgent });
                        }
                        // Sending goes to the end, as AI chats do, however far up the chat was:
                        // the message and its reply are what the person wants to see next.
                        const wasFollowing = following.current;
                        following.current = true;
                        const ok = await sendReply(thread.id, message, attached, command);
                        if (ok) {
                          setAttached([]);
                          setAway(false);
                        } else following.current = wasFollowing;
                        return ok;
                      }}
                    />
                  )))}
          </div>
        </div>
      );
    }

    /** One thing agents follow here, with what it waits on and Undo. */
    const followRow = (f: (typeof findings)[number]) => (
      <li key={f.id}>
        <span
          className="truncate"
          title={
            f.by === "person"
              ? `${f.who ?? "Someone"}${f.at ? `, ${new Date(f.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : ""}: “${f.quote ?? f.claim}”${f.instead ? `\nInstead of: ${f.instead}` : ""}${f.until ? `\nUntil: ${f.until}` : ""}`
              : f.source
                ? `${f.claim} (${f.source})`
                : f.claim
          }
        >
          {f.private ? <PrivateMark /> : null}
          {f.by === "person" ? <span className="think-decided-tag">Decided</span> : null}
          {f.claim}
          {f.by === "person" && f.who ? <span className="quiet"> · {f.who}</span> : null}
        </span>
        {f.disputed ? (
          <span className="think-lapsed" role="group" aria-label="Disagrees">
            <span className="think-lapsed-why">
              Disagrees with “{f.disputed.claim}”{f.disputed.who ? ` (${f.disputed.who})` : ""}:
              neither holds until someone picks
            </span>
            {writable ? (
              <button
                type="button"
                className="think-more"
                title="Keep this one; the other is dropped, and history keeps both"
                onClick={() => {
                  const other = f.disputed;
                  if (!other) return;
                  setFindings((all) =>
                    all
                      .filter((x) => x.id !== other.id)
                      .map((x) => (x.id === f.id ? { ...x, disputed: null } : x)),
                  );
                  void (other.thread
                    ? anur.call("finding:decide", {
                        thread: other.thread,
                        id: other.id,
                        status: "dropped",
                      })
                    : anur.call("decision:revise", {
                        thread: "",
                        home: other.home ?? "",
                        id: other.id,
                        action: "drop",
                      }));
                }}
              >
                Keep this one
              </button>
            ) : null}
          </span>
        ) : null}
        {f.lapsed ? (
          <span className="think-lapsed" role="group" aria-label="Needs a look">
            <span className="think-lapsed-why">
              Needs a look:{" "}
              {f.lapsed === "until"
                ? `"until ${f.until ?? ""}" has passed, so new chats don't follow it`
                : `it was on ${f.section}`}
            </span>
            {writable ? (
              <>
                <button
                  type="button"
                  className="think-more"
                  title={
                    f.lapsed === "until"
                      ? "Keep it, with no end date"
                      : "Keep it for this whole doc"
                  }
                  onClick={() => {
                    setFindings((all) =>
                      all.map((x) => (x.id === f.id ? { ...x, lapsed: null } : x)),
                    );
                    void anur.call("decision:revise", {
                      thread: f.thread,
                      ...(f.home !== undefined ? { home: f.home } : {}),
                      id: f.id,
                      action: f.lapsed === "until" ? "keep" : "doc",
                    });
                  }}
                >
                  {f.lapsed === "until" ? "Keep" : "Keep for the doc"}
                </button>
              </>
            ) : null}
          </span>
        ) : null}
        {writable ? (
          <button
            type="button"
            className="think-more think-follows-undo"
            title="Undo: new chats stop following it"
            onClick={() => {
              setFindings((all) => all.filter((x) => x.id !== f.id));
              // One only committed, as a teammate's, is dropped where it's kept.
              void (f.thread
                ? anur.call("finding:decide", {
                    thread: f.thread,
                    id: f.id,
                    status: "dropped",
                  })
                : anur.call("decision:revise", {
                    thread: "",
                    home: f.home ?? "",
                    id: f.id,
                    action: "drop",
                  }));
            }}
          >
            Undo
          </button>
        ) : null}
      </li>
    );
    // A file with no map has none of these of its own: the space's are the space's, not the file's.
    const parts = about
      ? []
      : aboutParts({
          decisions: findings.length,
          sources: inputs.length,
          history: changes.key === sectionKey ? changes.n : 0,
          links: features.links ? links.into.length : 0,
        });
    const aboutOpen = openPart(parts, aboutKept);
    // A decision whose time has passed, or left on a section that's gone.
    const needsLook = about ? [] : findings.filter((f) => f.lapsed);
    return (
      <PanelView
        rootProps={{ ...dropProps(), className: dropOver ? "think-drop" : "" }}
        ask={askBox({
          id: `new:${docPath}#${section.path.join(" › ")}`,
          draftKey: `new:${space}:${docPath}#${about ?? section.path.join(" › ")}`,
          placeholder: !writable
            ? "Chats need a folder Anur can write to"
            : scope?.value === "folder"
              ? `Ask about everything in ${scope.folderName}…`
              : scope?.fileName
                ? `Ask about ${scope.fileName}…`
                : scope?.value === "doc" || section.index === 0
                  ? `Ask about ${section.path[0] ?? "this doc"}…`
                  : `Ask about ${section.path.at(-1) ?? `this ${noun}`}…`,
          chip: scope ? <ScopeChip scope={scope} section={section} disabled={!!branch} /> : null,
          actions: about ? NO_ACTIONS : boxActions,
          onSend: async (m, command) => {
            // One of Anur's actions runs on this box, as typed on the map (31.12), with what
            // follows it as a note. The agent's own of the same name runs when picked as its.
            const act = command ? null : sentAction(m);
            if (act) return runAction(act.run, act.note);
            // A line that asks for an action runs it, and no chat starts (layout/intent.ts).
            if (!command && !commandOf(m, newCommands) && (await told(m))) return true;
            return startWith(m, command);
          },
        })}
      >
        {nameEditing ? (
          <h2
            className="think-section"
            // The heading is the section's name: edit it here as on the page, its Markdown as typed.
            contentEditable="plaintext-only"
            suppressContentEditableWarning
            spellCheck={false}
            ref={(el) => {
              if (!el || el === document.activeElement) return;
              el.focus();
              // The caret at the end, as a click past the words would leave it.
              const range = document.createRange();
              range.selectNodeContents(el);
              range.collapse(false);
              const sel = window.getSelection();
              sel?.removeAllRanges();
              sel?.addRange(range);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
              if (e.key === "Escape") {
                e.currentTarget.textContent = section.path.at(-1) ?? "";
                e.currentTarget.blur();
              }
            }}
            onBlur={(e) => {
              const name = e.currentTarget.textContent.replace(/\s+/g, " ").trim();
              setNameEditing(false);
              const main = page();
              if (!name || !main || !docPath || name === section.path.at(-1)) return;
              renameSection(main, docPath.split("/").pop() ?? docPath, section, name);
            }}
          >
            {section.path.at(-1)}
          </h2>
        ) : (
          <h2
            className="think-section"
            // Shown with its Markdown as marks; a click opens it to edit where it can be.
            onClick={() => {
              if (writable && section.headingRange && docPath !== FOLDER_DOC) setNameEditing(true);
            }}
            style={
              writable && section.headingRange && docPath !== FOLDER_DOC
                ? { cursor: "text" }
                : undefined
            }
          >
            {inlineRuns((about && scope?.fileName) || (section.path.at(-1) ?? "")).map((r, i) => (
              <span key={i} className={r.marks.map((m) => `md-${m}`).join(" ") || undefined}>
                {r.text}
              </span>
            ))}
          </h2>
        )}
        {/* A section's text is on the page, and in the card that opens over its box on the map. */}
        {/* What the box has besides its chats, on one grey line: each word opens its list here. */}
        {parts.length > 0 ? (
          <p className="think-about-line" role="group" aria-label={`About this ${part}`}>
            {parts.map((a, i) => (
              <Fragment key={a.key}>
                {i > 0 ? <span aria-hidden="true">·</span> : null}
                <button
                  type="button"
                  aria-expanded={aboutOpen === a.key}
                  onClick={() => {
                    setAboutKept(aboutOpen === a.key ? "" : a.key);
                  }}
                >
                  {a.label}
                </button>
              </Fragment>
            ))}
          </p>
        ) : null}
        {aboutOpen === "decisions" ? (
          <div className="think-inputs think-follows think-about-open">
            <ul>
              {[...findings]
                .sort((a, b) => Number(b.by === "person") - Number(a.by === "person"))
                .map(followRow)}
            </ul>
          </div>
        ) : needsLook.length > 0 ? (
          // One that waits on a person shows without a click.
          <div className="think-inputs think-follows think-about-open">
            <ul>{needsLook.map(followRow)}</ul>
          </div>
        ) : null}
        {aboutOpen === "sources" ? (
          <div className="think-inputs think-about-open">
            <ul>
              {inputs.map((i) => (
                <li key={i.id}>
                  <span className="think-input-source">{i.source}</span>
                  <span className="truncate" title={i.label}>
                    {i.label}
                  </span>
                  {i.trust === "untrusted" ? <span className="quiet">untrusted</span> : null}
                  {i.local ? (
                    <span
                      className="quiet"
                      title="Read from outside the folder: its content stays on the device that read it, and never goes into .anur/ or git"
                    >
                      kept local
                    </span>
                  ) : null}
                  {writable ? (
                    <button
                      type="button"
                      className="think-input-remove"
                      aria-label={`Remove ${i.label}`}
                      title="Remove: new chats won't receive it"
                      onClick={() => {
                        setInputs((all) => all.filter((x) => x.id !== i.id));
                        void anur.call("inputs:remove", {
                          path: docPath,
                          text: docText(),
                          thread: i.thread,
                          input: i.id,
                        });
                      }}
                    >
                      ×
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {docPath && docPath !== FOLDER_DOC && features.history ? (
          <SectionHistory
            key={sectionKey}
            part={part}
            docPath={docPath}
            docText={docText}
            section={section}
            writable={writable}
            open={aboutOpen === "history"}
            onCount={(n) => {
              setChanges({ key: sectionKey, n });
            }}
            onThread={(id) => {
              setOpen(id);
            }}
          />
        ) : null}
        {aboutOpen === "links" ? (
          <div className="think-links think-linked-from think-about-open">
            <ul>
              {links.into.map((l) => (
                <li key={`${l.doc}#${l.path.join(">")}`}>
                  <button
                    type="button"
                    className="think-link"
                    onClick={() => {
                      window.dispatchEvent(
                        new CustomEvent("anur:open-path", {
                          detail: {
                            path: l.doc,
                            heading: l.path.length > 1 ? l.path.slice(1).join("#") : null,
                          },
                        }),
                      );
                    }}
                  >
                    {linkLabel(l.doc, l.path.length > 1 ? l.path.slice(1).join("#") : null)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <Disagreements
          findings={about ? [] : findings}
          writable={writable}
          onPick={(keep, drop) => {
            setFindings((all) =>
              all
                .filter((x) => x.id !== drop.id)
                .map((x) => (x.id === keep.id ? { ...x, disputed: null } : x)),
            );
            void (drop.thread
              ? anur.call("finding:decide", { thread: drop.thread, id: drop.id, status: "dropped" })
              : anur.call("decision:revise", {
                  thread: "",
                  home: drop.home ?? "",
                  id: drop.id,
                  action: "drop",
                }));
          }}
        />
        {here.length === 0 && loading ? (
          <h3 className="think-subhead think-loading">Loading chats…</h3>
        ) : here.length === 0 ? null : (
          <GroupedThreads threads={here} stateOf={stateOf} onOpen={openChat} />
        )}
        {closedHere.length > 0 ? (
          <>
            <button
              type="button"
              className="think-more think-closed-toggle"
              aria-expanded={showClosed}
              onClick={() => {
                setShowClosed((v) => !v);
              }}
            >
              {showClosed ? "Hide closed" : `Show closed (${String(closedHere.length)})`}
            </button>
            {showClosed ? <ThreadList threads={closedHere} onOpen={openChat} /> : null}
          </>
        ) : null}
        {underBox.length > 0 ? (
          <section className="think-under" aria-label={`Chats under this ${part}`}>
            <ThreadFold name="under" label={`Under this ${part} (${String(underBox.length)})`}>
              <ThreadList
                threads={allUnder ? underBox : underBox.slice(0, UNDER_SHOWN)}
                onOpen={openChat}
                showSection
              />
              {!allUnder && underBox.length > UNDER_SHOWN ? (
                <button
                  type="button"
                  className="think-more"
                  onClick={() => {
                    setAllUnder(true);
                  }}
                >
                  Show {String(underBox.length - UNDER_SHOWN)} more
                </button>
              ) : null}
            </ThreadFold>
          </section>
        ) : null}
        {/* More of what this box is built from, below its threads. */}
        <div className="think-about">{extra}</div>
        {/* Recent is the whole space's list. A doc, and a file with no map picked as what
            the chat is about, show only their own chats (Harshit, 2026-12-11). */}
        {scope && (scope.value === "folder" || (!scope.docName && !scope.fileName)) ? (
          <RecentThreads
            hide={new Set([...here, ...closedHere].map((t) => t.id))}
            docPath={docPath}
            about={about}
            menuOf={{ writable, shared, docText }}
          />
        ) : null}
      </PanelView>
    );
  })();
  return (
    <ThreadMenuContext.Provider value={openRowMenu}>
      {tabStrip}
      {body}
      {rowMenu && rowThread ? (
        <PointMenu label="This chat" at={rowMenu} onClose={closeRowMenu}>
          {(close) => chatMenu(rowThread, close, true)}
        </PointMenu>
      ) : null}
    </ThreadMenuContext.Provider>
  );
}

/** A linked section as a person reads it: "Pricing › Plans". */
const linkLabel = (doc: string, heading: string | null) =>
  [doc.replace(/\.md$/i, "").split("/").pop() ?? doc, ...(heading ? heading.split("#") : [])].join(
    " › ",
  );

/** Claude Code isn't connected: one line, and the button that opens the Connect window. */
function ConnectPrompt() {
  return (
    <>
      <p>Claude Code isn't connected yet.</p>
      <button type="button" className="think-button primary" onClick={openConnect}>
        Connect Claude Code
      </button>
    </>
  );
}

/** The agent's session ID in a chat's menu: a click copies it, to resume or look it up elsewhere. */
function SessionIdItem({ id, close }: { id: string; close: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      className="panel-menu-item"
      title={`Copy the session ID: ${id}`}
      onClick={() => {
        close();
        void anur.call("clipboard:write", { text: id });
      }}
    >
      <span className="truncate">Session {id}</span>
    </button>
  );
}

/** A usage limit's stop reason as the person reads it (38.25); any other error as it came. */
function limitWords(text: string): string {
  const l = usageLimit.of(text);
  return l ? usageLimit.words(l) : text;
}
