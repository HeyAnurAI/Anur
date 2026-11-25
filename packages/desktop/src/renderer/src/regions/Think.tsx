import { ServiceIcon, serviceOf } from "../icons/services/index.tsx";
import { asOneStep, chatDid } from "../editor/map-history.ts";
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
} from "react";
import { choicePress } from "../layout/map-acts.ts";
import { FOLDER_DOC, samePath, type SectionNode, type SectionTree } from "@anur/core";
import { RecentThreads, ScopeChip, type ScopeChoice } from "./ThinkScope.tsx";
import type {
  AgentSignIn,
  SessionOption,
  AgentStatus,
  ThreadItem,
  ThreadView,
  PreviewView,
} from "../../../shared/ipc-contract.ts";
import { AGENTS, runsThreads, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import { mergeLanded } from "../layout/landed-notes.ts";
import { advance, planQueue, plannedOn, runStep, stepNow, usePlanQueue } from "./plan-queue.ts";
import { toBase64 } from "../editor/images/image-widget.ts";
import { landedUndo } from "../editor/landed-undo.ts";
import { AgentMark } from "./AgentMark.tsx";
import { useFeatures } from "../features.ts";
import { formatTokens } from "../layout/tokens.ts";
import { SectionEditor } from "../editor/section-editor.tsx";
import type { ClickedLink } from "../editor/link-click.ts";
import {
  appendToSection,
  nestedSection,
  putOption,
  renameSection,
} from "../editor/section-range.ts";
import type { EditorView } from "@codemirror/view";
import { actionWaits } from "./action-waits.ts";
import { bodyOf, Markdown } from "./Markdown.tsx";
import { sentWhen } from "./thread-time.ts";
import { loadOpenThread, loadTrail, pushTrail, saveOpenThread } from "./think-memory.ts";
import { exploresPath, foldSteps, partParent, runningStep, toolLabel } from "./thread-steps.ts";
import { countOf, Icon, type Attachment, type Queued, openFile, FileCard } from "./think-parts.tsx";
import { SectionHistory, ChangeSet } from "./SectionHistory.tsx";
import { linkedFromLabel } from "./linked-from.ts";
import { CheckCard, FindingCard, PlanCard } from "./ThinkCards.tsx";
import { Composer } from "./Composer.tsx";
import {
  type ThreadState,
  EXECUTE_TIP,
  FACT_TIP,
  GroupedThreads,
  PURPOSE,
  ThreadList,
} from "./ThreadList.tsx";
import {
  turnAgent,
  openAgents,
  AgentPicker,
  withPicks,
  OptionPicker,
  SignInCard,
} from "./AgentPicker.tsx";
import { Working, whoLabel, AgentReply, StepsFold } from "./AgentReply.tsx";
import { useThreads } from "./useThreads.ts";
import { addedInDoc } from "../layout/added-in-doc.ts";
import { Disagreements } from "./Disagreements.tsx";
import { OfferText, EditCard, ChangeRow } from "./OfferRows.tsx";

/**
 * The Think panel (task 3.5): the section the cursor is in, its text as it
 * stands, and its threads. Each thread is its own chat with the person's
 * agent, started from this section. What the agent reads isn't listed:
 * it was more than a thread needs on screen.
 */

/** The last open-thread request acted on: Think remounts with the tab, and a request opens once. */
let handledRequest = 0;

/** Past this share of the window grown since the first turn, a thread offers Start fresh (4.9). */
const START_FRESH_AT = 0.4;

/**
 * How big the thread has grown (4.9), from the agent's own usage reports:
 * the tokens it has used, and how full its context is. Past 40% of the
 * window above the first turn, it offers to start fresh.
 */
function SizeMeter({
  tokens,
  onStartFresh,
}: {
  tokens: { context: number; first: number; window: number | null };
  onStartFresh: () => void;
}) {
  // Shown only when the thread has grown long; its size otherwise is the ring by the pickers.
  const grown = tokens.window ? (tokens.context - tokens.first) / tokens.window : 0;
  if (grown <= START_FRESH_AT) return null;
  return (
    <p className="think-meter-note">
      This thread has grown long, and an agent reasons less well late in a long context.{" "}
      <button type="button" className="think-more" onClick={onStartFresh}>
        Start fresh
      </button>{" "}
      from the section's text.
    </p>
  );
}

/** How full the thread's context is, as a ring beside the pickers, as in Claude's apps. */
function ContextRing({ tokens }: { tokens: { context: number; window: number | null } }) {
  if (!tokens.window) return null;
  const share = Math.min(1, tokens.context / tokens.window);
  const r = 6;
  const around = 2 * Math.PI * r;
  const label = `${String(Math.round(share * 100))}% context: ${formatTokens(tokens.context)} of ${formatTokens(tokens.window)}`;
  return (
    <span className="think-ring" title={label} aria-label={label} role="img">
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
/** Threads you were in, at the head of a box's list. */
const WAS_IN_SHOWN = 3;

export function Think({
  docPath,
  docText,
  tree,
  section,
  writable,
  request,
  onJump,
  page,
  onOpenLink,
  notify,
  noun = "section",
  view = "map",
  extra = null,
  scope = null,
  space = "",
}: {
  /** The open folder's path: unsent text is kept per folder, as two can hold the same doc. */
  space?: string;
  /**
   * What a new thread is about: this section, this doc or the whole folder,
   * shown as a chip in the box; with it, the list ends in Recent, every
   * thread in the folder. The system map's Think has none.
   */
  scope?: ScopeChoice | null;
  /** The page's own view: the section's text is edited here through it. */
  page: () => EditorView | null;
  /** Opens a link clicked in the section's text, as on the page. */
  onOpenLink: (link: ClickedLink, inNewTab: boolean) => void;
  /** Says a problem with an edit there, such as an image that couldn't be added. */
  notify: (message: string) => void;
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
  request: { thread: string; n: number } | null;
  /** Scroll the page to a section, by its index in the tree. */
  onJump: (index: number) => void;
}) {
  const features = useFeatures();
  const part = view === "map" ? "box" : "section";
  // An option picked on the map: its card in the open thread comes into view,
  // marked for a moment, so Use this is one click away.
  useEffect(() => {
    const onOption = (e: Event) => {
      const { option, action } = (e as CustomEvent<{ option?: string; action?: string }>).detail;
      const selector = option
        ? `.think-offer[data-option="${CSS.escape(option)}"]`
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
  // An option undone or deleted from the doc is offered again.
  const threads = useMemo(
    () => (tree ? addedInDoc(listed, tree, docText()) : listed),
    // docText is read as it is when the doc's tree changes.
    [listed, tree],
  );
  /** Closed threads on this section, shown on a click (11.3). */
  const [showClosed, setShowClosed] = useState(false);
  const [openOffers, setOpenOffers] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<string | null>(() =>
    docPath ? loadOpenThread(window.localStorage, docPath) : null,
  );
  // The thread open on each doc is kept on this Mac, so a restart opens it again.
  const openFor = useRef(docPath);
  useEffect(() => {
    if (openFor.current !== docPath) {
      openFor.current = docPath;
      setOpen(docPath ? loadOpenThread(window.localStorage, docPath) : null);
      return;
    }
    if (docPath) saveOpenThread(window.localStorage, docPath, open);
  }, [docPath, open]);
  /** Threads opened on this doc, the latest first: the way back to one left behind. */
  const trailKey = `${space}:${docPath ?? ""}`;
  const [trail, setTrail] = useState<string[]>(() => loadTrail(window.localStorage, trailKey));
  useEffect(() => {
    setTrail(loadTrail(window.localStorage, trailKey));
  }, [trailKey]);
  const openIsThread = open !== null && threads.some((t) => t.id === open);
  useEffect(() => {
    if (open && openIsThread) setTrail(pushTrail(window.localStorage, trailKey, open));
  }, [open, openIsThread, trailKey]);
  // A thread deleted from the map: gone from the list, and closed if it was open here.
  useEffect(() => {
    const onDeleted = (e: Event) => {
      const { thread } = (e as CustomEvent<{ thread: string }>).detail;
      setThreads((ts) => ts.filter((t) => t.id !== thread));
      setOpen((o) => (o === thread ? null : o));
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
  /** The agents switched on in Settings → Agents; null until read. */
  const [agentsOn, setAgentsOn] = useState<AgentId[] | null>(null);
  /** A new thread's mode and model: the agent's choices, as last seen, with the person's picks. */
  const [newChoices, setNewChoices] = useState<SessionOption[]>([]);
  /** The mode a Build started now runs in, named on its button: it acts as that mode does. */
  const buildMode = (() => {
    const mode = newChoices.find((o) => o.choices.some((c) => c.value === "plan"));
    return mode?.choices.find((c) => c.value === mode.current)?.name ?? null;
  })();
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
    return e?.auth.state === "unauthenticated" ? <SignInCard e={e} /> : null;
  };
  useEffect(() => {
    let current = true;
    setNewChoices([]);
    void anur.call("agent:options", { agent: newAgent }).then((r) => {
      if (current) setNewChoices(r.options);
    });
    // Read again in the background: the first time, or with newer choices.
    const off = anur.on("agent:options", (e) => {
      if (e.agent === newAgent) setNewChoices((now) => withPicks(e.options, now));
    });
    return () => {
      current = false;
      off();
    };
  }, [newAgent]);
  const [error, setError] = useState<string | null>(null);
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
  /** Each thread's messages sent while it worked, sent in order once it's done. */
  const [queued, setQueued] = useState<Record<string, Queued[]>>({});
  const queuedN = useRef(0);
  const sendingQueued = useRef(new Set<string>());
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
  const sendReply = async (id: string, message: string, files: readonly Attachment[]) => {
    setError(null);
    if (!docPath) return false;
    const r = await anur.call("thread:send", {
      thread: id,
      path: docPath,
      text: docText(),
      message,
      ...(files.length ? { files: files.map((a) => a.path) } : {}),
    });
    if (r.kind === "refused") {
      setError(r.reason);
      return false;
    }
    setThreads((ts) =>
      ts.map((t) =>
        t.id === id
          ? {
              ...t,
              busy: true,
              items: [
                ...t.items,
                {
                  kind: "message",
                  turn: "",
                  role: "person",
                  text: message,
                  at: new Date().toISOString(),
                },
              ],
            }
          : t,
      ),
    );
    return true;
  };
  // A thread that's done sends the next message queued while it worked.
  useEffect(() => {
    for (const t of threads) {
      const next = queued[t.id]?.[0];
      if (!next || t.busy || sendingQueued.current.has(t.id)) continue;
      sendingQueued.current.add(t.id);
      setQueued((q) => ({ ...q, [t.id]: (q[t.id] ?? []).slice(1) }));
      void sendReply(t.id, next.text, next.files).finally(() => {
        sendingQueued.current.delete(t.id);
      });
    }
  }, [threads, queued]);
  const composerAttach = {
    attached,
    inserted,
    onAttach: attach,
    onAttachImage: attachImage,
    onUnattach: (p: string) => {
      setAttached((a) => a.filter((x) => x.path !== p));
    },
  };
  /** Files or links held over the panel, to add as inputs. */
  const [dropOver, setDropOver] = useState(false);
  const [showText, setShowText] = useState(false);
  /** Typing in the text opens it all, as Show more does. */
  const [textFocused, setTextFocused] = useState(false);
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
    const load = () => {
      void anur.call("preview:list", { path: docPath, text: textNow.current() }).then((r) => {
        if (current) setPreviews(r.previews);
      });
    };
    load();
    const off = anur.on("preview:changed", ({ path }) => {
      if (path === docPath) load();
    });
    return () => {
      current = false;
      off();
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
          setNewAgent(on.includes(s.defaultAgent) ? s.defaultAgent : (on[0] ?? s.defaultAgent));
        },
      );
    };
    read();
    window.addEventListener("anur:settings-changed", read);
    const off = anur.on("agents:changed", read);
    return () => {
      window.removeEventListener("anur:settings-changed", read);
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
    return threads.filter(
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
  }, [threads, section]);
  const here = useMemo(() => onSection.filter((t) => !t.closed), [onSection]);
  const closedHere = useMemo(() => onSection.filter((t) => t.closed), [onSection]);
  const backTo = section?.path.at(-1) ?? "";
  /** The threads last opened on this doc that aren't on this box: one click back to them. */
  const wasIn = useMemo(() => {
    if (!section) return [];
    return trail
      .map((id) => threads.find((t) => t.id === id))
      .filter(
        (t): t is ThreadView =>
          t !== undefined && !t.closed && !onSection.includes(t) && !samePath(t.path, section.path),
      )
      .slice(0, WAS_IN_SHOWN);
  }, [trail, threads, onSection, section]);
  /**
   * Threads on the boxes under this one, the latest first, so a thread is
   * found from any box above it; the title's are every thread in the doc.
   */
  const underBox = useMemo(() => {
    if (!section) return [];
    const top = section.path;
    const when = (t: ThreadView) => t.lastAt ?? t.startedAt ?? "";
    return threads
      .filter(
        (t) =>
          !onSection.includes(t) &&
          !wasIn.includes(t) &&
          !t.closed &&
          (t.path
            ? t.path.length > top.length && samePath(t.path.slice(0, top.length), top)
            : top.length === 1),
      )
      .sort((a, b) => when(b).localeCompare(when(a)));
  }, [threads, onSection, wasIn, section]);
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
      const offers = t.items.flatMap((x) => (x.kind === "options" ? [x] : []));
      const unpicked = offers.length > 0 && !offers.some((x) => x.used);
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
  const isDraft = thread !== null && thread === draft;
  // Each thread opens where it was left. While a reply streams, the panel keeps
  // its end in view, unless the person scrolled up.
  const chatRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  /** The thread whose place has been set since it was drawn. */
  const placedFor = useRef<string | null>(null);
  const scrollerOf = () => chatRef.current?.closest<HTMLElement>(".right-main") ?? null;
  const shown = thread !== null;
  useEffect(() => {
    const scroller = scrollerOf();
    if (!scroller || !open || !shown) return;
    const onScroll = () => {
      const atEnd = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
      following.current = atEnd;
      if (placedFor.current === open) chatScroll.set(open, { top: scroller.scrollTop, atEnd });
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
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
      };
      back();
      // Again once text and cards have settled their heights.
      requestAnimationFrame(back);
      following.current = was.atEnd;
    } else following.current = true;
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
    handledRequest = request.n;
    setOpen(request.thread);
  }, [request]);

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

  const start = useCallback(
    async (
      message: string,
      purpose?: "build" | "check",
      from?: ThreadView,
      /** Build or Check pressed on a section's box on the map (30.32), when it isn't the one shown. */
      on?: { index: number; path: string[] },
    ) => {
      const at = on ?? section;
      if (!docPath || !at) return false;
      setError(null);
      // An action runs in the mode the person picked, as any thread does:
      // Anur adds no approval Claude Code wouldn't ask for.
      const choices = from?.options ?? newChoices;
      const agent = from?.agent ?? newAgent;
      const options = choices.map((o) => ({ id: o.id, value: o.current }));
      const shown =
        purpose === "build" ? PURPOSE.build : purpose === "check" ? PURPOSE.check : message;
      const placeholder: ThreadView = {
        id: `starting:${String(Date.now())}`,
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
      };
      setStarting(placeholder);
      setOpen(placeholder.id);
      const r = await anur.call("thread:start", {
        path: docPath,
        text: docText(),
        section: { index: at.index, path: at.path },
        message,
        agent,
        options,
        ...(purpose ? { purpose } : {}),
        ...(branch && !purpose ? { branch: { thread: branch.thread, upTo: branch.upTo } } : {}),
        ...(attached.length && !purpose ? { files: attached.map((a) => a.path) } : {}),
      });
      setStarting(null);
      if (r.kind === "refused") {
        setOpen((o) => (o === placeholder.id ? null : o));
        setError(r.reason);
        return false;
      }
      setBranch(null);
      setDraft(null);
      if (!purpose) setAttached([]);
      setThreads((ts) => [...ts.filter((t) => t.id !== r.thread.id), r.thread]);
      setOpen(r.thread.id);
      return true;
    },
    [docPath, section, docText, setThreads, newAgent, newChoices, branch, attached],
  );

  /**
   * Execute on a step a thread proposed: a Build on its section,
   * with what the proposal said to do, in the mode picked for new threads.
   */
  /** Actions started here: a second Run before the first shows as run doesn't start another. */
  const started = useRef(new Set<string>());
  const runAction = useCallback(
    async (
      from: ThreadView,
      a: { id: string; what: string; path: readonly string[] | null },
    ): Promise<boolean> => {
      const target = a.path ?? from.path;
      const node = tree?.sections.find((x) => target && samePath(target, x.path));
      if (!docPath || !node) {
        setError("That action's box is gone.");
        return false;
      }
      const key = `${from.id}:${a.id}`;
      if (started.current.has(key)) return true;
      started.current.add(key);
      setError(null);
      const r = await anur.call("thread:start", {
        path: docPath,
        text: docText(),
        section: { index: node.index, path: node.path },
        message: a.what,
        agent: newAgent,
        options: newChoices.map((o) => ({ id: o.id, value: o.current })),
        purpose: "build",
        fromAction: { thread: from.id, action: a.id },
      });
      if (r.kind === "refused") {
        started.current.delete(key);
        setError(r.reason);
        return false;
      }
      // The Build runs beside you: the thread you ran it from stays open, and
      // its action opens the Build when you want it.
      setThreads((ts) => [...ts.filter((t) => t.id !== r.thread.id), r.thread]);
      return true;
    },
    [tree, docPath, docText, newAgent, newChoices, setThreads],
  );
  // A plan run in order: each next action starts once the one before is done.
  const queue = usePlanQueue();
  useEffect(() => {
    if (queue.length === 0) return;
    const next = advance(queue, threads);
    if (next.queue !== queue) planQueue.set(next.queue);
    const step = next.run;
    if (!step) return;
    const from = threads.find((t) => t.id === step.thread);
    const a = from?.items.find((x) => x.kind === "proposed-action" && x.id === step.action);
    if (!from || a?.kind !== "proposed-action") return;
    // A refusal (the session limit, a gone section) ends the plan; its reason shows.
    void runAction(from, a).then((ok) => {
      if (!ok) planQueue.set([]);
    });
  }, [queue, threads, runAction]);
  /** Execute: a section with planned actions runs them in order; else a Build as before. */
  const build = useCallback(
    (on?: { index: number; path: string[] }) => {
      const at = on ?? section;
      const plan = at ? plannedOn(threads, at.path) : [];
      if (plan.length > 0) planQueue.set(plan);
      else void start("-", "build", undefined, on);
    },
    [section, threads, start],
  );

  // Start a new thread pressed in a section's card on the map (30.37): the map selected it; its box to type in is ready.
  useEffect(() => {
    const on = () => {
      setOpen(null);
      requestAnimationFrame(() => {
        document.querySelector<HTMLTextAreaElement>(".think .think-input")?.focus();
      });
    };
    window.addEventListener("anur:map-new-thread", on);
    return () => {
      window.removeEventListener("anur:map-new-thread", on);
    };
  }, []);
  // Build or Check pressed on a section's box on the map (30.32): the same as the links here.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ index: number; path: string[]; purpose: "build" | "check" }>)
        .detail;
      const node = tree?.sections[d.index];
      if (!node || !samePath(node.path, d.path)) return;
      const at = { index: node.index, path: node.path };
      if (d.purpose === "build") build(at);
      else void start("-", d.purpose, undefined, at);
    };
    window.addEventListener("anur:map-section-action", on);
    return () => {
      window.removeEventListener("anur:map-section-action", on);
    };
  }, [tree, start, build]);

  // Execute pressed on a step on the map.
  useEffect(() => {
    const onRun = (e: Event) => {
      const { thread, action } = (e as CustomEvent<{ thread: string; action: string }>).detail;
      const from = threads.find((t) => t.id === thread);
      const a = from?.items.find((x) => x.kind === "proposed-action" && x.id === action);
      if (from && a?.kind === "proposed-action" && !a.run && !actionWaits(threads, from, a.id))
        void runAction(from, a);
    };
    window.addEventListener("anur:run-action", onRun);
    return () => {
      window.removeEventListener("anur:run-action", onRun);
    };
  }, [threads, runAction]);

  /** Dropping files, rows from the files panel, or links on Think adds them as inputs. */
  const dropProps = () =>
    writable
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
  /** An option just put in the doc shows as used at once; the thread's own record follows. */
  const shownUsed = (thread: string, option: string) => {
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
    option: { id: string; title: string; text: string },
    how: "replace" | "subsection" | "also",
    heading: string | null = null,
    /** For "also": the option already picked, which moves into its own subsection. */
    picked: { title: string } | null = null,
  ) => {
    const main = page();
    const section = tree?.sections.find((x) => t.path && samePath(t.path, x.path));
    if (!main || !docPath || !section) {
      setError("This chat's box is gone, so the option has nowhere to go.");
      return;
    }
    window.dispatchEvent(new CustomEvent("anur:option-used"));
    // A decision with its own name goes under a subsection of that name:
    // into the one already there, nearest first at any depth, else a new one.
    let node = section;
    let put = option;
    // A narrower part, found exploring a part: under that part, which comes with it if new.
    const parent = partParent(threads, t, option.id);
    if (parent) {
      const own = tree?.sections.find(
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
      const own = tree?.sections
        .filter(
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

  /** Explore this: its own thread, clean of the other options (30.18). */
  const exploreOption = (t: ThreadView, option: string) => {
    if (!docPath) return;
    setError(null);
    void anur
      .call("thread:explore-option", { thread: t.id, path: docPath, text: docText(), option })
      .then((r) => {
        if (r.kind === "refused") {
          setError(r.reason);
          return;
        }
        setThreads((ts) => [...ts.filter((x) => x.id !== r.thread.id), r.thread]);
        setOpen(r.thread.id);
      });
  };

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
    if (press?.kind === "explore") exploreOption(t, o.id);
    else if (press?.kind === "skip") skipOption(t, o.id, true);
    else if (press) useOption(t, o, press.how, press.heading);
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

  if (!docPath || !tree) return <p className="quiet">Chats on the section you're in show here.</p>;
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
    const whoBefore = new Set<number>();
    let afterPerson = true;
    for (const { item, i } of folded) {
      const mine = item.kind === "message" && item.role === "person";
      const theirs = item.kind === "tool" || (item.kind === "message" && item.role === "agent");
      if (theirs && afterPerson) whoBefore.add(i);
      if (mine) afterPerson = true;
      else if (theirs) afterPerson = false;
    }
    return (
      <div className={`think${dropOver ? " think-drop" : ""}`} {...dropProps()}>
        <div className="think-head">
          <button
            type="button"
            className="think-back"
            aria-label={`Chats on ${backTo}`}
            title={`Chats on ${backTo}`}
            onClick={() => {
              setOpen(null);
            }}
          >
            ←{/* Where back goes: the box selected now, which may not be this thread's. */}
            <span className="think-back-to">{backTo}</span>
          </button>
          <div className="think-head-main">
            <h2
              className="think-title"
              // Click to rename: the name shows here, in the list and on the map.
              contentEditable={writable && !isDraft ? "plaintext-only" : false}
              suppressContentEditableWarning
              spellCheck={false}
              title={writable ? "Click to rename" : undefined}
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
            {thread.path ? (
              <button
                type="button"
                className="think-where"
                title={`Show this ${part} on the page`}
                onClick={() => {
                  const i = tree.sections.findIndex((x) => samePath(thread.path, x.path));
                  if (i >= 0) onJump(i);
                }}
              >
                {docPath === FOLDER_DOC ? "on the whole space" : `on ${thread.path.at(-1) ?? ""}`}
              </button>
            ) : (
              <span className="think-where quiet">its section is gone</span>
            )}
            {thread.explores ? (
              <span className="think-where quiet think-branch-path">
                {exploresPath(thread, threads).join(" › ")}
              </span>
            ) : null}
            {thread.by ? (
              <span className="think-where quiet think-started-by">
                started by {thread.by}
                {thread.startedAt
                  ? ` on ${new Date(thread.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
                  : ""}
              </span>
            ) : null}
          </div>
          {writable && docPath && !isDraft ? (
            <span className="think-top-actions">
              <button
                type="button"
                className={thread.closed ? "think-more" : "think-icon"}
                aria-label={thread.closed ? "Reopen" : "Close chat"}
                title={
                  thread.closed
                    ? `Show it with this ${part}'s chats again`
                    : `Close: hide it from this ${part}'s chats; nothing is deleted`
                }
                disabled={thread.busy}
                onClick={() => {
                  const closed = !thread.closed;
                  setThreads((ts) => ts.map((t) => (t.id === thread.id ? { ...t, closed } : t)));
                  void anur.call("thread:close", {
                    thread: thread.id,
                    path: docPath,
                    text: docText(),
                    closed,
                  });
                  if (closed) setOpen(null);
                }}
              >
                {thread.closed ? (
                  "Reopen"
                ) : (
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      d="M4 4l8 8M12 4l-8 8"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                )}
              </button>
              <button
                type="button"
                className="think-icon danger"
                aria-label="Delete chat"
                title="Delete chat"
                disabled={thread.busy}
                onClick={() => {
                  if (
                    !window.confirm(
                      `Delete “${thread.title}”? Its messages and the edits it proposes go at once. This can't be undone.`,
                    )
                  )
                    return;
                  void anur.call("thread:delete", { thread: thread.id }).then((r) => {
                    if (r.kind === "refused") {
                      setError(r.reason);
                      return;
                    }
                    setOpen(null);
                    setThreads((ts) => ts.filter((t) => t.id !== thread.id));
                    // The map draws threads too: it drops this one.
                    window.dispatchEvent(
                      new CustomEvent("anur:thread-deleted", { detail: { thread: thread.id } }),
                    );
                    reload();
                  });
                }}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <path
                    d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M7 7v4M9 7v4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </span>
          ) : null}
        </div>
        {thread.tokens ? (
          <SizeMeter
            tokens={thread.tokens}
            onStartFresh={() => {
              // A new thread on the thread's own section, from its text and inputs only.
              const i = tree.sections.findIndex(
                (x) => thread.path && samePath(thread.path, x.path),
              );
              if (i >= 0) onJump(i);
              setOpen(null);
              requestAnimationFrame(() => {
                document.querySelector<HTMLTextAreaElement>(".think .think-input")?.focus();
              });
            }}
          />
        ) : null}
        <div className="think-chat" aria-live="polite" ref={chatRef}>
          {inherited.map((m, n) =>
            m.role === "agent" ? (
              <Fragment key={`from${String(n)}`}>
                {inherited[n - 1]?.role !== "agent" ? (
                  <div className="think-who" title={whoLabel(thread.agent, thread.options)}>
                    <AgentMark agent={thread.agent} />
                  </div>
                ) : null}
                <AgentReply text={m.text} who={null} onBranch={null} onUse={null} />
              </Fragment>
            ) : (
              <div key={`from${String(n)}`} className="think-message-wrap person">
                <div className="think-message person">{m.text}</div>
                <MineActions text={m.text} at={m.at ?? null} />
              </div>
            ),
          )}
          {folded.map(({ item, i, steps, leads }) => (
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
                      leads ? <p className="think-from-answer quiet">From this answer</p> : null
                    }
                  />
                ) : (
                  <div key={i} className="think-message-wrap person">
                    {item.by ? <div className="think-by">{item.by}</div> : null}
                    <div className="think-message person">{item.text}</div>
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
                <div key={i} className="think-offers" role="group" aria-label="Options">
                  {item.several ? (
                    <p className="think-offers-within quiet">
                      Parts that can all belong: add any of them, each as its own {part}
                      {writable && item.added.length < item.options.length ? (
                        <>
                          {" · "}
                          <button
                            type="button"
                            className="think-more"
                            onClick={() => {
                              for (const o of item.options)
                                if (!item.added.includes(o.id) && !item.skipped.includes(o.id))
                                  useOption(thread, o, "subsection", item.heading);
                            }}
                          >
                            Add all
                          </button>
                        </>
                      ) : null}
                    </p>
                  ) : item.heading ? (
                    <p className="think-offers-within quiet">
                      For <strong>{item.heading}</strong>, under this {part}
                    </p>
                  ) : null}
                  {item.within ? (
                    <p className="think-offers-within quiet">
                      Within{" "}
                      {thread.items
                        .flatMap((x) => (x.kind === "options" ? x.options : []))
                        .find((o) => o.id === item.within)?.title ?? "an earlier option"}
                    </p>
                  ) : null}
                  {item.options.map((o) =>
                    // A part skipped: one quiet line, with Undo.
                    item.several && item.skipped.includes(o.id) && !item.added.includes(o.id) ? (
                      <p key={o.id} data-option={o.id} className="think-offer-skipped quiet">
                        Skipped “{o.title}”
                        {writable ? (
                          <>
                            {" · "}
                            <button
                              type="button"
                              className="think-more"
                              onClick={() => {
                                skipOption(thread, o.id, false);
                              }}
                            >
                              Undo
                            </button>
                          </>
                        ) : null}
                      </p>
                    ) : (
                      <div
                        key={o.id}
                        data-option={o.id}
                        className={`think-offer${item.used === o.id || item.added.includes(o.id) ? " used" : item.explored.includes(o.id) ? " explored" : ""}${openOffers.has(o.id) ? "" : " compact"}`}
                      >
                        <div className="think-offer-head">
                          {/* One line until its name is clicked: the full text is on its map box too (30.44). */}
                          <button
                            type="button"
                            className="think-offer-name"
                            aria-expanded={openOffers.has(o.id)}
                            title={openOffers.has(o.id) ? "Show less" : "Show all"}
                            onClick={() => {
                              setOpenOffers((cur) => {
                                const next = new Set(cur);
                                if (!next.delete(o.id)) next.add(o.id);
                                return next;
                              });
                            }}
                          >
                            {o.title}
                          </button>
                          {item.used === o.id || item.added.includes(o.id) ? (
                            <span className="quiet">
                              {view === "map" ? "On the map" : "On the page"}
                            </span>
                          ) : item.explored.includes(o.id) ? (
                            <span className="quiet">Explored</span>
                          ) : null}
                        </div>
                        {openOffers.has(o.id) ? (
                          <OfferText
                            open
                            onToggle={() => {
                              setOpenOffers((cur) => {
                                const next = new Set(cur);
                                next.delete(o.id);
                                return next;
                              });
                            }}
                          >
                            <Markdown text={o.text} />
                          </OfferText>
                        ) : null}
                        {writable && item.several && !item.added.includes(o.id) ? (
                          <div className="think-offer-actions">
                            <button
                              type="button"
                              className="think-button primary"
                              onClick={() => {
                                useOption(thread, o, "subsection", item.heading);
                              }}
                            >
                              Add
                            </button>
                            {item.explored.includes(o.id) ? null : (
                              <button
                                type="button"
                                className="think-more"
                                onClick={() => {
                                  exploreOption(thread, o.id);
                                }}
                              >
                                Explore this
                              </button>
                            )}
                            {/* Passed over far more than dismissed: Skip is the × on hover. */}
                            <button
                              type="button"
                              className="think-skip"
                              aria-label={`Skip ${o.title}`}
                              title="Skip"
                              onClick={() => {
                                skipOption(thread, o.id, true);
                              }}
                            >
                              ×
                            </button>
                          </div>
                        ) : writable &&
                          !item.several &&
                          item.used !== o.id &&
                          !item.added.includes(o.id) ? (
                          <div className="think-offer-actions">
                            <button
                              type="button"
                              className="think-button primary"
                              onClick={() => {
                                useOption(thread, o, "replace", item.heading);
                              }}
                            >
                              {item.used ? "Pick instead" : "Pick"}
                            </button>
                            {item.explored.includes(o.id) ? null : (
                              <button
                                type="button"
                                className="think-more"
                                onClick={() => {
                                  exploreOption(thread, o.id);
                                }}
                              >
                                Explore this
                              </button>
                            )}
                          </div>
                        ) : null}
                      </div>
                    ),
                  )}
                </div>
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
                    <span className="quiet" title="⌘Z on the page takes it back">
                      ⌘Z
                    </span>
                  ) : null}
                </ChangeRow>
              ) : item.kind === "check" ? (
                <CheckCard
                  key={i}
                  claims={item.claims}
                  corrected={item.corrected}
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
                <div key={i} className="think-changed auto" role="status">
                  <span>
                    {item.undone ? "Made, then taken back: " : "Made "}
                    <button
                      type="button"
                      className="think-link"
                      onClick={() => {
                        window.dispatchEvent(
                          new CustomEvent("anur:open-path", { detail: { path: item.doc } }),
                        );
                      }}
                    >
                      {item.doc}
                    </button>
                  </span>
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
                  {writable && !item.run && item.skipped ? (
                    <div className="think-offer-actions">
                      <span className="think-action-waits">Skipped</span>
                      <button
                        type="button"
                        className="think-button"
                        onClick={() => {
                          skipOption(thread, item.id, false);
                        }}
                      >
                        Undo
                      </button>
                    </div>
                  ) : writable && !item.run ? (
                    (() => {
                      const step = { thread: thread.id, action: item.id };
                      const now = stepNow(queue, step, actionWaits(threads, thread, item.id));
                      const waits =
                        now.kind === "next"
                          ? "Next: runs when the one before is done"
                          : now.kind === "waits"
                            ? now.why
                            : null;
                      return (
                        <div className="think-offer-actions">
                          {waits ? (
                            <span className="think-action-waits">{waits}</span>
                          ) : (
                            <button
                              type="button"
                              className="think-button primary"
                              onClick={() => {
                                runStep(step);
                              }}
                            >
                              {PURPOSE.build}
                            </button>
                          )}
                          <button
                            type="button"
                            className="think-button"
                            onClick={() => {
                              skipOption(thread, item.id, true);
                            }}
                          >
                            Skip
                          </button>
                        </div>
                      );
                    })()
                  ) : null}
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
                  {item.text}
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
          {signedOut(thread.agent) ?? (
            <Composer
              key={`thread:${thread.id}`}
              draftKey={`thread:${thread.id}`}
              placeholder="Reply in this chat"
              sendLabel="Send"
              {...composerAttach}
              pickers={
                <>
                  <AgentPicker
                    value={thread.agent}
                    agents={agentsOn ?? []}
                    disabled={thread.busy}
                    onChange={(next) => {
                      if (isDraft) {
                        setDraft((d) => (d ? { ...d, agent: next, options: [] } : d));
                        return;
                      }
                      setThreads((ts) =>
                        ts.map((t) =>
                          t.id === thread.id ? { ...t, agent: next, options: [] } : t,
                        ),
                      );
                      void anur.call("thread:agent", { thread: thread.id, agent: next });
                    }}
                  />
                  {thread.options.map((o) => (
                    <OptionPicker
                      key={o.id}
                      option={o}
                      disabled={thread.busy}
                      onChange={(value) => {
                        if (isDraft) {
                          setDraft((d) =>
                            d
                              ? {
                                  ...d,
                                  options: d.options.map((x) =>
                                    x.id === o.id ? { ...x, current: value } : x,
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
                                    x.id === o.id ? { ...x, current: value } : x,
                                  ),
                                }
                              : t,
                          ),
                        );
                        void anur.call("thread:option", { thread: thread.id, id: o.id, value });
                      }}
                    />
                  ))}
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
              onQueue={(message) => {
                const files = attached;
                setAttached([]);
                setQueued((q) => ({
                  ...q,
                  [thread.id]: [
                    ...(q[thread.id] ?? []),
                    { id: ++queuedN.current, text: message, files },
                  ],
                }));
              }}
              onUnqueue={(i) => {
                setQueued((q) => ({
                  ...q,
                  [thread.id]: (q[thread.id] ?? []).filter((_, j) => j !== i),
                }));
              }}
              onSend={async (message) => {
                if (isDraft) return start(message, undefined, thread);
                const ok = await sendReply(thread.id, message, attached);
                if (ok) setAttached([]);
                return ok;
              }}
            />
          )}
        </div>
      </div>
    );
  }

  const body = bodyOf(docText(), section);
  /** More text than the panel shows at first: it fades out, with Show more under it. */
  const long = body.split("\n").length > 6 || body.length > 400;
  return (
    <div className={`think think-home${dropOver ? " think-drop" : ""}`} {...dropProps()}>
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
          {inlineRuns(section.path.at(-1) ?? "").map((r, i) => (
            <span key={i} className={r.marks.map((m) => `md-${m}`).join(" ") || undefined}>
              {r.text}
            </span>
          ))}
        </h2>
      )}
      {/* Beside the map, the box's text: the map shows only names. Beside the page it would repeat the page. */}
      {view === "map" ? (
        <>
          <div
            className={`think-text${long ? " long" : ""}${showText ? " open" : ""}`}
            onFocus={() => {
              setTextFocused(true);
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setTextFocused(false);
            }}
            // The whole field takes a click, not only the lines already typed.
            onClick={(e) => {
              if (!(e.target as HTMLElement).closest(".cm-content"))
                e.currentTarget.querySelector<HTMLElement>(".cm-content")?.focus();
            }}
          >
            {docPath && page() ? (
              <SectionEditor
                key={`${section.path.join("\u0000")}#${String(section.ordinal)}`}
                page={page}
                onOpenLink={onOpenLink}
                notify={notify}
                docPath={docPath}
                section={section}
                editable={writable}
              />
            ) : body ? (
              <Markdown text={body} />
            ) : (
              <p className="quiet">No input description.</p>
            )}
          </div>
          {long ? (
            <button
              type="button"
              className="think-more"
              // The text keeps the caret until the click says what to do.
              onPointerDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => {
                if (showText || textFocused) {
                  setShowText(false);
                  (document.activeElement as HTMLElement | null)?.blur();
                } else setShowText(true);
              }}
            >
              {showText || textFocused ? "Show less" : "Show more"}
            </button>
          ) : null}
        </>
      ) : null}
      {/* What agents follow here first (feedback 2026-11-20 #11-18): no wrapper to open. */}
      {findings.length > 0 ? (
        <details className="think-inputs think-follows" open>
          <summary className="think-subhead">Decided here · agents follow these</summary>
          <ul>
            {[...findings]
              .sort((a, b) => Number(b.by === "person") - Number(a.by === "person"))
              .map((f) => (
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
                    {f.by === "person" ? <span className="think-decided-tag">Decided</span> : null}
                    {f.claim}
                    {f.by === "person" && f.who ? <span className="quiet"> · {f.who}</span> : null}
                  </span>
                  {f.disputed ? (
                    <span className="think-lapsed" role="group" aria-label="Disagrees">
                      <span className="think-lapsed-why">
                        Disagrees with “{f.disputed.claim}”
                        {f.disputed.who ? ` (${f.disputed.who})` : ""}: neither holds until someone
                        picks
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
              ))}
          </ul>
        </details>
      ) : null}
      {wasIn.length > 0 ? (
        <section className="think-was-in" aria-label="Chats you were in">
          <h3 className="think-subhead">You were in</h3>
          <ThreadList threads={wasIn} onOpen={setOpen} showSection />
        </section>
      ) : null}
      {here.length === 0 && loading ? (
        <h3 className="think-subhead think-loading">Loading chats…</h3>
      ) : here.length === 0 ? null : (
        <GroupedThreads threads={here} stateOf={stateOf} onOpen={setOpen} />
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
          {showClosed ? <ThreadList threads={closedHere} onOpen={setOpen} /> : null}
        </>
      ) : null}
      {underBox.length > 0 ? (
        <section className="think-under" aria-label={`Chats under this ${part}`}>
          <h3 className="think-subhead">Under this {part}</h3>
          <ThreadList
            threads={allUnder ? underBox : underBox.slice(0, UNDER_SHOWN)}
            onOpen={setOpen}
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
        </section>
      ) : null}
      {/* What this box is built from, below its threads. */}
      <div className="think-about">
        {inputs.length > 0 ? (
          <details className="think-inputs">
            <summary
              className="think-subhead"
              title="What chats here read; new chats here get them too"
            >
              Sources ({String(inputs.length)})
            </summary>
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
          </details>
        ) : null}
        {docPath && docPath !== FOLDER_DOC && features.history ? (
          <SectionHistory
            key={sectionKey}
            part={part}
            docPath={docPath}
            docText={docText}
            section={section}
            writable={writable}
            onThread={(id) => {
              setOpen(id);
            }}
          />
        ) : null}
        {/* Who links here, as one line that opens; the links in its text are on the page and map. */}
        {features.links ? (
          <div className="think-links">
            {links.into.length > 0 ? (
              <details className="think-linked-from">
                <summary className="think-subhead">{linkedFromLabel(links.into, view)}</summary>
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
              </details>
            ) : null}
          </div>
        ) : null}
        {extra}
      </div>
      <Disagreements
        findings={findings}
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
      {scope && (scope.value === "folder" || !scope.docName) ? (
        <RecentThreads
          hide={new Set([...here, ...closedHere].map((t) => t.id))}
          docPath={docPath}
        />
      ) : null}
      <div className="think-foot">
        {/* No agent on: only the way to turn one on, below. */}
        {agentsOn?.length === 0 ? null : notConnected(newAgent)}
        {error ? <p className="think-error">{error}</p> : null}
        {features.actions &&
        agentsOn?.length !== 0 &&
        writable &&
        docPath !== FOLDER_DOC &&
        runsThreads(newAgent) &&
        !signedOut(newAgent) ? (
          <div className="think-actions" role="group" aria-label="Actions">
            <button
              type="button"
              className="think-more"
              title={`${EXECUTE_TIP}, in the mode picked below${buildMode ? ` (${buildMode})` : ""}`}
              onClick={() => {
                build();
              }}
            >
              {PURPOSE.build}
            </button>
            <button
              type="button"
              className="think-more"
              title={FACT_TIP}
              onClick={() => {
                void start("-", "check");
              }}
            >
              {PURPOSE.check}
            </button>
          </div>
        ) : null}
        {agentsOn?.length === 0 ? (
          <div className="think-no-agent" role="group" aria-label="No agent">
            <p>Turn on an agent to ask about this.</p>
            <button type="button" className="think-button" onClick={openAgents}>
              Turn on an agent
            </button>
          </div>
        ) : null}
        {agentsOn?.length === 0
          ? null
          : (signedOut(newAgent) ?? (
              <Composer
                key={`new:${docPath}#${section.path.join(" › ")}`}
                draftKey={`new:${space}:${docPath}#${section.path.join(" › ")}`}
                placeholder={
                  !writable
                    ? "Chats need a folder Anur can write to"
                    : scope?.value === "folder"
                      ? `Ask about everything in ${scope.folderName}…`
                      : scope?.value === "doc" || section.index === 0
                        ? `Ask about ${section.path[0] ?? "this doc"}…`
                        : `Ask about ${section.path.at(-1) ?? `this ${noun}`}…`
                }
                chip={
                  scope ? <ScopeChip scope={scope} section={section} disabled={!!branch} /> : null
                }
                sendLabel="Start chat"
                {...composerAttach}
                pickers={
                  <>
                    <AgentPicker
                      value={newAgent}
                      agents={agentsOn ?? []}
                      disabled={!writable}
                      onChange={setNewAgent}
                    />
                    {newChoices.map((o) => (
                      <OptionPicker
                        key={o.id}
                        option={o}
                        // One agent on, so no agent menu: the model menu leads to the others.
                        onMore={
                          o.id === "model" && (agentsOn ?? []).length <= 1 ? openAgents : null
                        }
                        disabled={!writable}
                        onChange={(value) => {
                          setNewChoices((all) =>
                            all.map((x) => (x.id === o.id ? { ...x, current: value } : x)),
                          );
                        }}
                      />
                    ))}
                  </>
                }
                busy={false}
                disabled={!writable || !runsThreads(newAgent)}
                onSend={(m) => start(m)}
              />
            ))}
      </div>
    </div>
  );
}

/** A linked section as a person reads it: "Pricing › Plans". */
const linkLabel = (doc: string, heading: string | null) =>
  [doc.replace(/\.md$/i, "").split("/").pop() ?? doc, ...(heading ? heading.split("#") : [])].join(
    " › ",
  );
