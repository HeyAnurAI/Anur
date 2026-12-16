import { redoStep, undoStep } from "../../desktop/src/renderer/src/editor/map-history.ts";
import smallMark from "../../../brand/mark-small.svg";
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { FILE } from "./agent-changes.ts";
import { openLink } from "./bridge.ts";
import { AgentsList } from "./Agents.tsx";
import { Panel } from "./Panel.tsx";
import type { History } from "./history-store.ts";
import { whenLabel, type MapEntry } from "./map-history.ts";
import { ConnectScreen, useConnect } from "./Connect.tsx";
import { Folders, FoldersButton } from "./Folders.tsx";
import { readyAgent, type Link } from "./connection.ts";
import { useConnectRelease } from "./connect-release.ts";
import type { Session, Shown } from "./session.ts";
import * as edits from "./shared.ts";
import { mapMatches, stepHit } from "../../desktop/src/renderer/src/layout/map-find.ts";
import {
  FindBar,
  FirstQuestion,
  MapView,
  MoreIcon,
  ReportBug,
  Resizer,
  RightRail,
  Tour,
  TOUR,
  usePeek,
  useTips,
} from "./shared-ui.ts";
import { track } from "../../desktop/src/renderer/src/usage.ts";
import { useMapLook } from "../../desktop/src/renderer/src/regions/map-background-pref.ts";
import { provideAppActions } from "../../desktop/src/renderer/src/layout/app-actions.ts";
import { setPanelFace } from "../../desktop/src/renderer/src/layout/panel-face.ts";
import {
  isWebSection,
  Settings,
  type SettingsSection,
} from "../../desktop/src/renderer/src/regions/Settings.tsx";
import { SettingsIcon } from "../../desktop/src/renderer/src/regions/Icons.tsx";

function status(link: Link): string {
  switch (link.kind) {
    case "on": {
      // Which agents is the agents list beneath it: this stays one word however many there are.
      const ready = link.agents.some(
        (a) => a.on !== false && a.runs !== false && a.state === "ready",
      );
      if (ready) return "Connected";
      return link.agent.state === "ready"
        ? "Connected"
        : link.agent.state === "missing"
          ? "No agent"
          : "Not signed in";
    }
    case "connecting":
      return "Connecting…";
    case "blocked":
      return "Blocked by Chrome";
    case "away":
      return "Anur Connect not open";
    case "expired":
      return "Link expired";
    case "old":
      return "Anur Connect needs an update";
    case "updating":
      return "Updating Anur Connect…";
    case "unsupported":
    case "none":
      return "Not connected";
  }
}

/** Where this browser keeps that the tour is over. */
const TOUR_DONE = "anur.tourDone";
/** The web map has no page to read it as. */
const NO_PAGE = ["page"] as const;
const noShown = () => {};

function download(text: string, title: string) {
  track("map.exported", {});
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  a.href = url;
  a.download = `${title.replace(/[\\/:*?"<>|]/g, " ").trim() || "Map"}.md`;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

type MapProps = ComponentProps<typeof MapView>;
/** The web map has one doc: no others to link to. One array, so the map sees no change. */
const NO_DOCS: MapProps["docs"] = [];

function TheMap({
  session,
  shown,
  notify,
}: {
  session: Session;
  shown: Shown;
  notify: (text: string) => void;
}) {
  const { tree } = shown;
  const fresh = useCallback(() => {
    const v = session.view();
    return v && tree ? edits.asTyped(v, tree, FILE) : null;
  }, [session, tree]);
  const page = useCallback(() => session.view(), [session]);
  const docText = useCallback(() => session.get().text ?? "", [session]);
  // ⌘F, as on the Mac's map: matching sections ringed, the rest faded, ↵ and ⌘G step.
  const [finding, setFinding] = useState<{ query: string; asked: number } | null>(null);
  const [found, setFound] = useState({ count: 0, at: -1 });
  const [showAt, setShowAt] = useState<{ index: number; n: number } | null>(null);
  const run = useCallback(
    (query: string, go: "start" | 1 | -1, at: number) => {
      if (!tree) return;
      const hits = mapMatches(tree, docText(), query);
      const next = stepHit(hits, at, go, session.get().selected);
      setFound({ count: hits.length, at: next });
      const hit = hits[next];
      if (hit) {
        session.select(hit.index);
        setShowAt({ index: hit.index, n: Date.now() });
      }
    },
    [tree, docText, session],
  );
  const foundNow = useRef(found);
  foundNow.current = found;
  const findingNow = useRef(finding);
  findingNow.current = finding;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "f" && !e.shiftKey) {
        e.preventDefault();
        setFinding((f) => ({ query: f?.query ?? "", asked: (f?.asked ?? 0) + 1 }));
      } else if (k === "g" && findingNow.current?.query) {
        e.preventDefault();
        run(findingNow.current.query, e.shiftKey ? -1 : 1, foundNow.current.at);
      } else if (k === "p" && !e.shiftKey) {
        // The browser's own print shows the bare app, which prints white: the map and doc instead.
        e.preventDefault();
        mapTool("export-pdf");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [run]);
  useEffect(() => {
    if (finding?.query) run(finding.query, "start", -1);
    else setFound({ count: 0, at: -1 });
  }, [finding?.query, run]);
  const mapFind = useMemo(() => {
    if (!finding?.query || !tree) return null;
    const hits = mapMatches(tree, docText(), finding.query);
    return {
      query: finding.query,
      hits: new Map(hits.map((h) => [h.index, h.kind] as const)),
      current: hits[found.at]?.index ?? null,
    };
  }, [finding?.query, tree, found.at, docText]);
  // Stable handlers: new ones on each render (each streamed reply chunk) made the map lay
  // itself out again, a cascade React stopped as an infinite loop (#185, 2026-12-10).
  const onSelect = useCallback<NonNullable<MapProps["onSelect"]>>(
    (i) => {
      session.select(i);
    },
    [session],
  );
  const onAddSection = useCallback<NonNullable<MapProps["onAddSection"]>>(
    (parent, name, by) => {
      const f = fresh();
      return f && edits.addBox(f, parent, name, by);
    },
    [fresh],
  );
  const onDelete = useCallback<NonNullable<MapProps["onDelete"]>>(
    (i) => {
      const f = fresh();
      return f ? edits.deleteBox(f, i) : "failed";
    },
    [fresh],
  );
  const onRename = useCallback<NonNullable<MapProps["onRename"]>>(
    (i, name) => {
      const f = fresh();
      if (f) edits.renameBox(f, i, name);
    },
    [fresh],
  );
  const onMoveSection = useCallback<NonNullable<MapProps["onMoveSection"]>>(
    (i, place) => {
      const f = fresh();
      if (f) edits.moveBox(f, i, place);
    },
    [fresh],
  );
  const onMoveUnder = useCallback<NonNullable<MapProps["onMoveUnder"]>>(
    (i, parent, place) => {
      const f = fresh();
      return f ? edits.moveBoxUnder(f, i, parent, place) : edits.GONE;
    },
    [fresh],
  );
  const onCopyBranch = useCallback<NonNullable<MapProps["onCopyBranch"]>>(
    (i) => {
      const f = fresh();
      return f ? edits.copyBox(f, i) : "";
    },
    [fresh],
  );
  const onPasteBranch = useCallback<NonNullable<MapProps["onPasteBranch"]>>(
    (parent, md) => {
      const f = fresh();
      return f ? edits.pasteBox(f, parent, md) : edits.GONE;
    },
    [fresh],
  );
  const onOpenLink = useCallback<NonNullable<MapProps["onOpenLink"]>>(
    (link) => {
      if (link.kind !== "href" || !openLink(link.href))
        notify("Only web links open in the web map.");
    },
    [notify],
  );
  const onUndo = useCallback<NonNullable<MapProps["onUndo"]>>(() => {
    const v = session.view();
    if (v) undoStep(v);
  }, [session]);
  const onRedo = useCallback<NonNullable<MapProps["onRedo"]>>(() => {
    const v = session.view();
    if (v) redoStep(v);
  }, [session]);
  const onMenu = useCallback<NonNullable<MapProps["onMenu"]>>(() => {
    // The canvas's right-click: the ⋯ menu's tools.
    void window.anur
      .call("menu:popup", {
        items: mapTools(),
      })
      .then(({ id }) => {
        if (mapTools().some((t) => t.id === id)) mapTool(id as MapToolId);
      });
  }, []);
  if (!tree) return null;
  return (
    <>
      {finding ? (
        <div className="center-overlay">
          <FindBar
            query={finding.query}
            count={found.count}
            at={found.at}
            asked={finding.asked}
            onQuery={(query) => {
              setFinding((f) => (f ? { ...f, query } : f));
            }}
            onStep={(dir) => {
              if (finding.query) run(finding.query, dir, found.at);
            }}
            onClose={() => {
              setFinding(null);
              setFound({ count: 0, at: -1 });
            }}
          />
        </div>
      ) : null}
      <MapView
        key={shown.map}
        docPath={FILE}
        tree={tree}
        docText={docText}
        selected={shown.selected}
        onSelect={onSelect}
        onAddSection={onAddSection}
        onDelete={onDelete}
        onRename={onRename}
        onMoveSection={onMoveSection}
        onMoveUnder={onMoveUnder}
        onCopyBranch={onCopyBranch}
        onPasteBranch={onPasteBranch}
        page={page}
        onOpenLink={onOpenLink}
        notify={notify}
        onUndo={onUndo}
        onRedo={onRedo}
        writable
        docs={NO_DOCS}
        find={mapFind}
        show={showAt}
        copyLinks={false}
        drawings={false}
        onMenu={onMenu}
      />
    </>
  );
}

/** What opens the chat beside the map, as on the Mac. */
const OPENS_CHAT = [
  "anur:map-section-action",
  "anur:map-ask",
  "anur:open-thread",
  "anur:map-new-thread",
];

/** Of those, what a spoken line or the agent's own action sets off: these leave the chat closed in voice mode. */
const VOICE_QUIET = ["anur:map-section-action", "anur:map-ask"];

/** The chat beside the map: its width and whether it shows, kept in this browser. */
const CHAT = { width: "anur-map.chat-width", shown: "anur-map.chat-shown" };
function kept(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A remembered width is a nicety.
  }
}
const CHAT_W = 340;
/** The rail on the right, as wide as the Mac app's. */
const RAIL = 48;
const chatWidth = (w: number) =>
  Math.round(Math.min(edits.PANEL.right.max, Math.max(edits.PANEL.right.min, w)));

/** The map's less used tools, as the Mac app's ⋯ has them: one list for the ⋯ and the right-click. */
type MapToolId =
  "legend" | "keys" | "present" | "copy-image" | "export-pdf" | "export-md" | "copy-rich";
const mapTools = (): { id: MapToolId; label: string; checked?: boolean; key?: string }[] => [
  { id: "legend", label: "Show Legend", checked: edits.mapLegend() },
  { id: "keys", label: "Show Shortcuts", checked: edits.loadMapKeys(window.localStorage) },
  // Walk a meeting through the map, a branch at a time (36.2).
  { id: "present", label: "Present", key: "⌥⌘P" },
  // For people without Anur (35.3): the map as a picture or a PDF, the doc as rich text.
  { id: "copy-image", label: "Copy Map as Image" },
  { id: "export-pdf", label: "Export Map as PDF…", key: "⌘P" },
  // The map's own file, which the header's Export button used to save.
  { id: "export-md", label: "Export as Markdown" },
  { id: "copy-rich", label: "Copy for Docs or Notion" },
];
const mapTool = (tool: MapToolId) => {
  window.dispatchEvent(new CustomEvent("anur:map-tool", { detail: { tool } }));
};

/** The map's less used tools, and whether usage data is shared. */
function MoreMenu({
  onReport,
  mapOpen,
  historyCount,
  onHistory,
}: {
  onReport: () => void;
  /** A map is open: its tools show. On the new-map screen only history and the rest do. */
  mapOpen: boolean;
  /** How many earlier maps this browser keeps: Map history… shows when there are any. */
  historyCount: number;
  onHistory: () => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest(".web-more")) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="web-more">
      <button
        type="button"
        className="icon-button"
        aria-label="More"
        title="More"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <MoreIcon />
      </button>
      {open ? (
        <div className="web-more-menu" role="menu">
          {historyCount > 0 ? (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onHistory();
                }}
              >
                <span className="web-more-check" />
                Map history…
                <kbd className="web-more-key">{historyCount}</kbd>
              </button>
              <hr className="web-more-rule" />
            </>
          ) : null}
          {(mapOpen ? mapTools() : []).map((t) => (
            <button
              key={t.id}
              type="button"
              role={t.checked === undefined ? "menuitem" : "menuitemcheckbox"}
              aria-checked={t.checked}
              onClick={() => {
                setOpen(false);
                mapTool(t.id);
              }}
            >
              <span className="web-more-check">{t.checked ? "✓" : ""}</span>
              {t.label}
              {t.key ? <kbd className="web-more-key">{t.key}</kbd> : null}
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onReport();
            }}
          >
            <span className="web-more-check" />
            Report a bug
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** ⋯ → Map history: the maps this browser keeps, newest first; a click opens one, × deletes one. */
function MapHistory({
  maps,
  current,
  onOpen,
  onDelete,
  onClose,
}: {
  maps: readonly MapEntry[];
  /** The title of the map open now, listed first; null on the new-map screen. */
  current: string | null;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const at = e.target as Element | null;
      if (!at?.closest(".web-history") && !at?.closest(".web-undo")) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);
  return (
    <div className="web-history" role="dialog" aria-label="Maps in this browser">
      <h4>Maps in this browser</h4>
      {current !== null ? (
        <div className="web-history-row current">
          <span>
            <span className="name">{current}</span>
            <span className="open-now"> · open now</span>
          </span>
        </div>
      ) : null}
      {maps.length === 0 ? <p className="quiet">No earlier maps.</p> : null}
      {maps.map((m) => (
        <div key={m.id} className="web-history-row">
          <button
            type="button"
            className="web-history-open"
            onClick={() => {
              onOpen(m.id);
            }}
          >
            <span className="name">{m.title}</span>
            <span className="when">{whenLabel(m.at)}</span>
          </button>
          <button
            type="button"
            className="web-history-delete"
            aria-label={`Delete ${m.title}`}
            title="Delete"
            onClick={() => {
              onDelete(m.id);
            }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

export function App({ session, history }: { session: Session; history: History }) {
  // Dots and the canvas color behind the map, as Style sets them, read from the page's root as on the Mac.
  useMapLook();
  // The app's own actions, for a typed line or an agent: the web map has no page view to show.
  useEffect(() => provideAppActions({ showPanel: setPanelFace }), []);
  const shown = useSyncExternalStore(session.subscribe, session.get);
  /** The tour's tips, until all are seen or "No more tips", kept in this browser. */
  const [tipsOn, setTipsOn] = useState(() => kept(TOUR_DONE) !== "1");
  const endTips = useCallback(() => {
    keep(TOUR_DONE, "1");
    setTipsOn(false);
  }, []);
  const { tip: tipNow, gotIt: gotTip } = useTips({
    on: tipsOn,
    ready: shown.tree !== null,
    ideas: shown.threads.some((t) => t.items.some((i) => i.kind === "options")),
    answered: shown.threads.some((t) =>
      t.items.some((i) => i.kind === "message" && i.role === "agent"),
    ),
    pickedBox: shown.selected > 0,
    onPage: false,
    skip: NO_PAGE,
    onAllSeen: endTips,
  });
  /** Earlier maps (map-history.ts), and whether their list is open. */
  const maps = useSyncExternalStore(history.subscribe, history.list);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Folders on the Mac, through Anur Connect, and whether their list is open. */
  const [foldersOpen, setFoldersOpen] = useState(false);
  /** A map just deleted from the list, kept a moment for Undo. */
  const [deleted, setDeleted] = useState<MapEntry | null>(null);
  useEffect(() => {
    if (!deleted) return;
    const t = window.setTimeout(() => {
      setDeleted(null);
    }, 6000);
    return () => {
      window.clearTimeout(t);
    };
  }, [deleted]);
  const [notice, setNotice] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const reportText = useCallback(() => session.get().text ?? "", [session]);
  // From the chat, as on the Mac: its voice buttons while voice mode is off open Settings → Voice,
  // and a microphone that couldn't be opened for dictation is said here.
  useEffect(() => {
    const onSettings = (e: Event) => {
      const { section } = (e as CustomEvent<{ section: SettingsSection }>).detail;
      if (isWebSection(section)) setSettings(section);
    };
    const cantHear = (e: Event) => {
      setNotice((e as CustomEvent<string>).detail);
    };
    window.addEventListener("anur:open-settings", onSettings);
    window.addEventListener("anur:cant-hear", cantHear);
    // A doc in a folder on the Mac: what happened to its file (doc-sync.ts).
    window.addEventListener("anur:notice", cantHear);
    return () => {
      window.removeEventListener("anur:open-settings", onSettings);
      window.removeEventListener("anur:cant-hear", cantHear);
      window.removeEventListener("anur:notice", cantHear);
    };
  }, []);
  const { text, tree, link: told } = shown;
  const link = useConnectRelease(told);

  useEffect(() => {
    if (!notice) return;
    track("notice.shown", { where: "web" });
    const timer = setTimeout(() => {
      setNotice(null);
    }, 6000);
    return () => {
      clearTimeout(timer);
    };
  }, [notice]);

  // The side chat starts and opens chats itself, as on the Mac (32.4); here the agent is looked at again.
  useEffect(() => {
    const check = () => {
      session.checkAgent();
    };
    window.addEventListener("focus", check);
    return () => {
      window.removeEventListener("focus", check);
    };
  }, [session]);

  const title = tree?.sections[0]?.path[0] ?? "";
  useEffect(() => {
    document.title = title ? `${title} · Anur` : "Anur map";
  }, [title]);
  // Export as Markdown, from the ⋯ menu or the map's right-click: the map's own file.
  const exportNow = useRef({ text, title });
  exportNow.current = { text, title };
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<{ tool: string }>).detail.tool !== "export-md") return;
      const { text: now, title: name } = exportNow.current;
      if (now !== null) download(now, name);
    };
    window.addEventListener("anur:map-tool", on);
    return () => {
      window.removeEventListener("anur:map-tool", on);
    };
  }, []);
  const on = readyAgent(link) !== null;
  const [chatW, setChatW] = useState(() => chatWidth(Number(kept(CHAT.width) ?? CHAT_W) || CHAT_W));
  // As on the Mac: the rail's mark docks the chat or puts it away; hovering the rail floats it.
  const [docked, setDocked] = useState(() => kept(CHAT.shown) !== "0");
  // ⌘-click on a box: the panel opens on its chats.
  useEffect(() => {
    const onPanel = (e: Event) => {
      (e as CustomEvent<{ handled: boolean }>).detail.handled = true;
      keep(CHAT.shown, "1");
      setDocked(true);
    };
    window.addEventListener("anur:open-panel", onPanel);
    return () => {
      window.removeEventListener("anur:open-panel", onPanel);
    };
  }, []);
  const peek = usePeek(".web-chat-float");
  const floating = !docked && peek.state !== "off";
  const connect = useConnect(link, {
    signIn: () => {
      session.signIn();
    },
    update: () => {
      session.updateConnect();
    },
  });
  /** Voice mode is on: kept across this effect's runs. */
  const voiceOnNow = useRef(false);
  // Execute, Check, /deeper or /plan on a box, or a chat's label: the chat opens on it, as on the Mac.
  useEffect(() => {
    // Voice mode has its own bar on the map: the chat closes as it starts, as on the Mac, and
    // what is said or done by voice doesn't open it. It stays the person's to open.
    const open = (e: Event) => {
      if (voiceOnNow.current && VOICE_QUIET.includes(e.type)) return;
      peek.reset();
      setDocked(true);
      keep(CHAT.shown, "1");
    };
    const voiceOn = () => {
      voiceOnNow.current = true;
      setDocked(false);
      keep(CHAT.shown, "0");
    };
    const voiceOff = () => {
      voiceOnNow.current = false;
    };
    for (const e of OPENS_CHAT) window.addEventListener(e, open);
    window.addEventListener("anur:voice-on", voiceOn);
    window.addEventListener("anur:voice-off", voiceOff);
    return () => {
      for (const e of OPENS_CHAT) window.removeEventListener(e, open);
      window.removeEventListener("anur:voice-on", voiceOn);
      window.removeEventListener("anur:voice-off", voiceOff);
    };
  }, [peek]);

  return (
    <div className="web-shell">
      <header className="web-bar">
        <img className="web-mark" src={smallMark} alt="" width={24} height={24} />
        {link.kind === "on" && link.calls.includes("folder:choose") ? (
          <FoldersButton
            open={foldersOpen}
            onToggle={() => {
              setFoldersOpen((o) => !o);
            }}
          />
        ) : null}
        <span className="web-name truncate" title={session.doc()?.path}>
          {title || "Anur"}
        </span>
        {link.kind === "on" ? (
          // Connected: the status opens the agents on this computer, in Settings (34.3).
          <button
            type="button"
            className="web-status opens"
            onClick={() => {
              setSettings("agent");
            }}
          >
            <i className={link.agent.state === "ready" ? "on" : ""} />
            <span role="status">{status(link)}</span>
          </button>
        ) : (
          <span className="web-status" role="status">
            <i className={on ? "on" : ""} />
            {status(link)}
          </span>
        )}
        {link.kind === "on" && link.newer && link.updates ? (
          // A newer Anur Connect is ready: one click updates it, and the page reconnects by itself.
          <button
            type="button"
            className="web-update"
            title={`Anur Connect ${link.newer} is ready`}
            onClick={() => {
              track("helper.update_clicked", {});
              session.updateConnect();
            }}
          >
            Update
          </button>
        ) : null}
        <button
          type="button"
          className="icon-button"
          aria-label="Settings"
          title="Settings"
          onClick={() => {
            setSettings("general");
          }}
        >
          <SettingsIcon />
        </button>
        {text === null ? null : (
          <button
            type="button"
            className="settings-button"
            onClick={() => {
              // The map it replaces goes into Map history, so nothing is asked first.
              void history.keepCurrent().then(() => {
                session.clear();
              });
            }}
          >
            New map
          </button>
        )}
        {/* On the new-map screen too: Map history is how an earlier map comes back. */}
        <MoreMenu
          mapOpen={text !== null}
          historyCount={maps.length}
          onHistory={() => {
            setHistoryOpen(true);
          }}
          onReport={() => {
            setReporting(true);
          }}
        />
      </header>
      {settings ? (
        <Settings
          section={settings}
          onSection={setSettings}
          onClose={() => {
            setSettings(null);
          }}
          folder={null}
          onOpenFolder={() => undefined}
          web={{
            agents:
              link.kind === "on" ? (
                <AgentsList
                  link={link}
                  acts={{
                    setAgent: (id, value) => {
                      session.setAgent(id, value);
                    },
                    setDefault: (id) => {
                      session.setDefault(id);
                    },
                    update: () => {
                      session.updateConnect();
                    },
                  }}
                />
              ) : (
                <p className="settings-row-detail">{status(link)}.</p>
              ),
            voice:
              link.kind !== "on"
                ? "Talk to the map and hear it answer, with Anur Connect on your Mac. Connect it first."
                : link.voice
                  ? null
                  : "Talk to the map and hear it answer: update Anur Connect to the latest version first.",
            ...(link.kind === "on" && !link.voice && link.updates
              ? {
                  updateConnect: () => {
                    track("helper.update_clicked", {});
                    session.updateConnect();
                  },
                }
              : {}),
          }}
        />
      ) : null}
      {reporting ? (
        <ReportBug
          docPath={text === null ? null : FILE}
          docText={reportText}
          onClose={() => {
            setReporting(false);
          }}
        />
      ) : null}
      {shown.saveFailed ? (
        <p className="web-banner" role="alert">
          This browser couldn&apos;t save the map. Export it before you close the tab.
        </p>
      ) : null}
      <main
        className="web-main"
        style={{ "--chat-w": `${String(chatW)}px` } as React.CSSProperties}
      >
        <div className="web-center">
          {text === null && connect ? (
            <ConnectScreen
              step={connect}
              byHand={(template) => {
                session.byHand(template);
              }}
            />
          ) : text === null ? (
            <FirstQuestion
              key={shown.map}
              first={false}
              draftKey="web-first"
              onByHand={(template) => {
                session.byHand(template);
              }}
              // What the page can't read goes to Connect for the agent, once Connect takes files (35.7).
              takesUploads={link.kind === "on" && link.files}
              onAsk={({ question, agent, options, template, notes, uploads }) =>
                Promise.resolve(
                  session.ask(
                    question,
                    agent,
                    options.map((o) => ({ id: o.id, value: o.current })),
                    template,
                    notes,
                    uploads,
                  ),
                )
              }
            />
          ) : (
            <TheMap session={session} shown={shown} notify={setNotice} />
          )}
        </div>
        {text === null ? null : (
          <>
            {docked || peek.state === "on" ? (
              <Resizer
                side="right"
                width={chatW + RAIL}
                offset={chatW + RAIL}
                onChange={(w) => {
                  const next = chatWidth(w - RAIL);
                  setChatW(next);
                  keep(CHAT.width, String(next));
                }}
                peek={docked ? null : peek}
              />
            ) : null}
            {/* One chat, docked, floating or closed, as the Mac's panel is: only its frame
                changes. Drawn anew on opening, it lost the chat a command had just opened
                (a /deeper from a closed panel showed the box's list). Closed, it stays
                mounted out of sight: Keep, Drop and Deeper on a faint option go through it. */}
            <div
              className={
                docked
                  ? "web-chat-dock"
                  : floating
                    ? `web-chat-float${peek.state === "leaving" ? " leaving" : ""}`
                    : undefined
              }
              hidden={!docked && !floating}
              onMouseEnter={() => {
                if (floating) peek.onHover(true);
              }}
              onMouseLeave={() => {
                if (floating) peek.onHover(false);
              }}
            >
              <Panel session={session} shown={shown} />
            </div>
            <RightRail
              open={docked}
              peek={peek.state === "on" && !docked}
              onToggle={() => {
                peek.reset();
                setDocked((was) => {
                  keep(CHAT.shown, was ? "0" : "1");
                  return !was;
                });
              }}
              onHover={peek.onHover}
              faces={["style", "view"]}
            />
          </>
        )}
      </main>
      {notice ? (
        <p className="web-notice" role="status">
          {notice}
        </p>
      ) : null}
      {tipNow ? (
        // The Mac's tour, tip by tip at its moment (layout/tour.ts); the page tip has nothing here to point at.
        <Tour
          key={tipNow}
          step={TOUR.findIndex((t) => t.id === tipNow)}
          running={shown.turns.length > 0}
          onGotIt={gotTip}
          onShown={noShown}
          onEnd={endTips}
        />
      ) : null}
      {foldersOpen ? (
        <Folders
          doc={session.doc() ?? null}
          onOpenDoc={(d) => {
            setFoldersOpen(false);
            void history.openDoc(d);
          }}
          onOpenMoved={(to) => {
            session.movedDoc(to);
          }}
          onClose={() => {
            setFoldersOpen(false);
          }}
        />
      ) : null}
      {historyOpen ? (
        <MapHistory
          maps={maps}
          current={text === null ? null : title}
          onOpen={(id) => {
            setHistoryOpen(false);
            void history.open(id);
          }}
          onDelete={(id) => {
            setDeleted(history.remove(id));
          }}
          onClose={() => {
            setHistoryOpen(false);
          }}
        />
      ) : null}
      {deleted ? (
        <p className="web-notice web-undo" role="status">
          Deleted “{deleted.title}”
          <button
            type="button"
            onClick={() => {
              history.restore(deleted);
              setDeleted(null);
            }}
          >
            Undo
          </button>
        </p>
      ) : null}
    </div>
  );
}
