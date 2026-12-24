import { mapLegend } from "./layout/map-legend-pref.ts";
import { loadNewChatPrivacy } from "./regions/new-chat-privacy-pref.ts";
import { BrowserView } from "./regions/BrowserView.tsx";
import { aliveWebTabs, shownNow } from "./layout/web-alive.ts";
import { aliveDocs } from "./layout/doc-alive.ts";
import { openWebLink } from "./regions/open-link.ts";
import { isWebLink, OPEN_WEB_EVENT, webTitle } from "./layout/web-link.ts";
import { loadMapKeys } from "./regions/map-keys-pref.ts";
import { bookmarks } from "./regions/Bookmarks.tsx";
import {
  type Bookmark,
  bookmarksKey,
  boxIndex,
  movedDocs,
  parseBookmarks,
  refreshed,
} from "./layout/bookmarks.ts";
import { printNow } from "./regions/print.tsx";
import { EditorView } from "@codemirror/view";
import { loadPlace, savePlace, sectionIndexOf } from "./layout/doc-place.ts";
import { FOLDER_DOC, buildSectionTree, folderDocText, type SectionTree } from "@anur/core";
import {
  Activity,
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { settled } from "./editor/pending-saves.ts";
import { followsTitle, namedFor } from "./layout/file-tree.ts";
import { handover } from "./editor/handover.ts";
import { coverDoc } from "./layout/doc-cover.ts";
import { followDocMoves } from "./layout/doc-moves.ts";
import { placesRenamed } from "./layout/map-place.ts";
import {
  addBox,
  asTyped,
  copyBox,
  deleteBox,
  GONE,
  moveBox,
  moveBoxUnder,
  pasteBox,
  renameBox,
} from "./layout/map-edits.ts";
import { PluginPanel, usePluginPanels } from "./regions/PluginPanel.tsx";
import { loadVoice } from "./regions/voice-pref.ts";
import type { FileNotice } from "./regions/Regions.tsx";
import { isDrawing, isViewable, isWebPage, opensInTab } from "./layout/file-tree.ts";
import { DrawingView } from "./regions/DrawingView.tsx";
import { KeepsScroll } from "./regions/KeepsScroll.tsx";
import { useFileActions } from "./layout/file-actions.ts";
import { useWebConnect, useWebSettings, onMac } from "./web-host.ts";
import { WebPageView } from "./regions/WebPageView.tsx";
import type { Move } from "./layout/file-history.ts";
import { ImageView } from "./regions/ImageView.tsx";
import { SystemView } from "./regions/SystemView.tsx";
import { TaskView } from "./regions/TaskView.tsx";
import {
  ChatsView,
  DecisionsView,
  MyTasksView,
  forgetSpaceViews,
  useOpenTaskCount,
} from "./regions/SpaceViews.tsx";
import {
  CHATS_TAB,
  DECISIONS_TAB,
  MY_TASKS_TAB,
  isSpaceView,
  type SpaceView,
} from "./layout/space-views.ts";
import { taskIdOf, taskTab, taskTitle, type TaskReport } from "./layout/task-report.ts";
import { SYSTEM_TAB } from "./layout/system-levels.ts";
import type { FolderState } from "../../shared/ipc-contract.ts";
import type { SaveStatus } from "./editor/autosave.ts";
import { Page, type OpenDoc, type SavedView } from "./editor/Page.tsx";
import { insertById } from "./editor/insert-menu.ts";
import { Resizer } from "./layout/Resizer.tsx";
import { headingKey, resolveHref, resolveWiki } from "./layout/links.ts";
import { DOC_ITEM, folderMenu, sectionAt } from "./layout/path-row.ts";
import type { ClickedLink } from "./editor/link-click.ts";
import {
  back,
  canGoBack,
  canGoForward,
  close,
  closeWhere,
  currentDoc,
  cycle,
  docOf,
  forward,
  stepInNewTab,
  goTo,
  listItems,
  loadTabs,
  newTab,
  replaceCurrent,
  WEB_NEW,
  noTabs,
  open as openInTab,
  openFromOutside,
  openBehind,
  handToChat,
  showSystem,
  showView,
  prune,
  renamePaths,
  reopen,
  saveTabs,
  select,
  type Tabs,
} from "./layout/tabs.ts";
import {
  isDownloaded,
  markDownloaded,
  noneDownloaded,
  withDownloaded,
} from "./layout/downloaded.ts";
import { loadOpen, loadWidths, saveOpen, saveWidths, type Side } from "./layout/panel-widths.ts";
import { anur } from "./bridge.ts";
import { camera, cameraPlace } from "./layout/map-camera.ts";
import { track } from "./usage.ts";
import { CommandPalette } from "./regions/CommandPalette.tsx";
import { Think } from "./regions/Think.tsx";
import { SCOPE_EVENT, type Scope } from "./regions/ThinkScope.tsx";
import {
  forget as chatTabForget,
  loadTabs as loadChatTabs,
  openNew as chatTabOpen,
  saveTabs as saveChatTabs,
} from "./regions/chat-tabs.ts";
import { askBringsBack, staysOnSpace } from "./layout/space-chat.ts";
import { setPeople } from "./layout/people.ts";
import { Settings, type SettingsSection } from "./regions/Settings.tsx";
import { ConnectWindow } from "./regions/ConnectWindow.tsx";
import { newDocPath } from "./layout/new-doc.ts";
import { ownPage } from "./layout/own-page.ts";
import {
  Center,
  LeftSidebar,
  OutlinePanel,
  Ribbon,
  RightRail,
  RightSidebar,
  StatusBar,
} from "./regions/Regions.tsx";
import { TabBar } from "./regions/TabBar.tsx";
import { Tour } from "./regions/Tour.tsx";
import { type Asked, FirstQuestion } from "./regions/FirstQuestion.tsx";
import {
  type MapTemplate,
  mapName,
  TEMPLATE_FOLDER,
  teamTemplate,
  templateBody,
  UNNAMED,
  withTemplate,
} from "./layout/first-question.ts";
import { withNotes } from "./layout/notes-file.ts";
import { docHtml, docTitle, printable, shareableMarkdown } from "./regions/map-share.ts";
import { welcomeDone, welcomeWaits } from "./layout/welcome.ts";
import { loadDraft, saveDraft, saveOpenThread } from "./regions/think-memory.ts";
import { TOUR } from "./layout/tour.ts";
import { useTips } from "./layout/use-tips.ts";
import { BlankMap, BlankPage } from "./regions/BlankMap.tsx";
import { loadDocView, useDocView } from "./regions/doc-view-pref.ts";
import { MapView, type BoxMenuExtras } from "./regions/MapView.tsx";
import { PageVoice } from "./regions/VoiceBar.tsx";
import { ReportBug } from "./regions/ReportBug.tsx";
import { FindBar } from "./regions/FindBar.tsx";
import { endFind, findOnPage } from "./editor/find/find.ts";
import { mapMatches, stepHit } from "./layout/map-find.ts";
import { Offers } from "./regions/Offers.tsx";
import { keepSame } from "./layout/keep-same.ts";
import { panelSlot, setPanelFace, usePanelFace } from "./layout/panel-face.ts";
import { provideAppActions } from "./layout/app-actions.ts";
import { useMapLook } from "./regions/map-background-pref.ts";
import { usePeek } from "./layout/use-peek.ts";

/** The right rail: the section panel's edge, still there when the panel closes. */
const RAIL = 48;
import { redoStep as redoEdit, undoStep as undoEdit } from "./editor/map-history.ts";
import { loadAhead } from "./editor/drawings/drawing-widget.ts";
import { startupMark, watchLongTasks } from "./startup.ts";
import { keyLabel, modHeld } from "./keys.ts";

/** After an answer ends, before its map takes the agent's name. */
const NAME_AFTER_MS = 1500;

/** How long the map takes to draw a name just typed and slide its boxes to fit, before its doc's file is renamed. */
const NAME_DRAWN_MS = 350;

export function App() {
  useEffect(() => {
    startupMark("window ready");
    watchLongTasks();
  }, []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  /** Docs opened lately in this folder, the latest first, for the palette's ranking. */
  const [recentDocs, setRecentDocs] = useState<string[]>([]);
  /** The settings section shown, or null when settings are closed (2.25). */
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  /** On the web map, what Settings shows there in place of the Mac's own (web-host.ts). */
  const webSettings = useWebSettings();
  const closeSettings = useCallback(() => {
    setSettings(null);
  }, []);
  // From the side chat's "Change" next to the auto-apply line.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const { section } = (e as CustomEvent<{ section: SettingsSection }>).detail;
      setSettings(section);
    };
    window.addEventListener("anur:open-settings", onOpen);
    return () => {
      window.removeEventListener("anur:open-settings", onOpen);
    };
  }, []);
  /** Whether the Connect window is open: setting up Claude Code in steps. */
  const [connect, setConnect] = useState(false);
  const closeConnect = useCallback(() => {
    setConnect(false);
  }, []);
  // From the chat, a new doc, Settings → Agents or the status bar; it takes Settings' place.
  useEffect(() => {
    const onOpen = () => {
      setSettings(null);
      setConnect(true);
    };
    window.addEventListener("anur:open-connect", onOpen);
    return () => {
      window.removeEventListener("anur:open-connect", onOpen);
    };
  }, []);
  const [folder, setFolder] = useState<FolderState | null>(null);
  const [tabs, setTabs] = useState<Tabs>(noTabs);
  /** The tabs now, for handlers set up once. */
  const tabsNow = useRef(tabs);
  tabsNow.current = tabs;
  /** Bumped when a tab is pressed, so the sidebar reveals its doc even if it was already in focus. */
  const [reveal, setReveal] = useState(0);
  /** The doc in the active tab. */
  const selected = currentDoc(tabs);
  // Web tabs last shown, newest first: the few kept alive behind the one in front (web-alive.ts).
  const [webShown, setWebShown] = useState<string[]>([]);
  const webShowing = Boolean(selected && isWebLink(selected));
  useEffect(() => {
    if (webShowing && tabs.active) setWebShown((r) => shownNow(r, tabs.active ?? ""));
  }, [webShowing, tabs.active]);
  const aliveWeb = aliveWebTabs(tabs, webShown);
  // Each kept page's contents, by tab and address: main reads an agent's own pages (web-read.ts).
  const [webContentsOf, setWebContentsOf] = useState<Record<string, number>>({});
  const keptPages = useMemo(() => {
    const threadOf = new Map(tabs.groups.map((g) => [g.id, g.thread ?? null]));
    const groupOf = new Map(tabs.tabs.map((t) => [t.id, t.group]));
    return aliveWeb.flatMap((w) => {
      const contents = webContentsOf[`${w.tab}|${w.url}`];
      const group = groupOf.get(w.tab);
      return contents === undefined
        ? []
        : [
            {
              tab: w.tab,
              url: w.url,
              thread: group ? (threadOf.get(group) ?? null) : null,
              contents,
            },
          ];
    });
  }, [aliveWeb, tabs.groups, tabs.tabs, webContentsOf]);
  const keptKey = JSON.stringify(keptPages);
  // A kept page an agent is taking a screenshot of: drawn where it is, out of sight (web-read.ts).
  const [waking, setWaking] = useState<number[]>([]);
  const focusBeforeAgent = useRef<Element | null>(null);
  useEffect(
    () =>
      anur.on("web:wake", ({ contents, on, focus }) => {
        setWaking((w) => (on ? [...w, contents] : w.filter((x) => x !== contents)));
        // An agent acting on a page behind never keeps the person's focus: whatever had it gets
        // it back after, though a click or key needed the page to take it for a moment.
        const giveBack = () => {
          const was = focusBeforeAgent.current;
          focusBeforeAgent.current = null;
          if (document.activeElement?.closest(".web-tab:not(.front)")) {
            if (was instanceof HTMLElement && was.isConnected) was.focus();
            else (document.activeElement as HTMLElement | null)?.blur();
          }
        };
        if (!on || focus === false) {
          // Off, or still drawn with its keys sent: the person's focus comes back now.
          giveBack();
          return;
        }
        focusBeforeAgent.current ??= document.activeElement;
        if (focus)
          [...document.querySelectorAll<HTMLElement & { getWebContentsId(): number }>("webview")]
            .find((v) => v.getWebContentsId() === contents)
            ?.focus();
      }),
    [],
  );
  useEffect(() => {
    void anur.call("web:pages", { pages: JSON.parse(keptKey) as typeof keptPages });
  }, [keptKey]);
  const [doc, setDoc] = useState<OpenDoc | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [sections, setSections] = useState<SectionTree | null>(null);
  /** The section the cursor is in, by index: what the Think panel is about. */
  const [cursorSection, setCursorSection] = useState(0);
  /** ⌘F's bar while open: its word, and a count bumped by each ⌘F to take the keys again. */
  const [finding, setFinding] = useState<{ query: string; asked: number } | null>(null);
  const [found, setFound] = useState({ count: 0, at: -1 });
  /** The space opening in this window, as at launch: the page says so instead of the start page. */
  const [spaceOpening, setSpaceOpening] = useState<string | null>(null);
  useEffect(() => {
    void anur.call("folder:opening", {}).then((r) => {
      setSpaceOpening(r.name);
    });
    return anur.on("folder:opening", ({ name }) => {
      setSpaceOpening(name);
    });
  }, []);
  /** "Launch is part of the anur-product space, opened there." (spaces) */
  const [spaceNotice, setSpaceNotice] = useState<string | null>(null);
  useEffect(
    () =>
      anur.on("app:notice", ({ text }) => {
        setSpaceNotice(text);
      }),
    [],
  );
  /** What a new thread in Think is about: this section, this doc, or the whole folder. */
  const [scope, setScope] = useState<Scope>("section");
  /** The scope as it is now, for handlers made once. */
  const scopeAt = useRef(scope);
  scopeAt.current = scope;
  /** The section the outline marks: the cursor's, the map's pick, or the one scrolled to. */
  const [outlineAt, setOutlineAt] = useState(0);
  const outlineAtNow = useRef(outlineAt);
  outlineAtNow.current = outlineAt;
  /** When the cursor or a pick last set the mark: the scroll a jump causes doesn't move it. */
  const markedAt = useRef(0);
  /** Page or Map in the centre (task 7). */
  const docView = useDocView(folder?.path ?? null);
  const [centerView, setCenterView] = useState<"page" | "map">(() =>
    loadDocView(window.localStorage, folder?.path ?? null),
  );
  /** Tips come at their moments (layout/tour.ts) until all are seen or "No more tips". */
  const [tipsOn, setTipsOn] = useState(false);
  /** The person picked a box on the map, other than its title. */
  const [pickedBox, setPickedBox] = useState(false);
  /** Help ▸ Report a Bug… (⌥⌘B) is open. */
  const [reporting, setReporting] = useState(false);
  const tourChecked = useRef(false);
  const centerNow = useRef(centerView);
  centerNow.current = centerView;
  useEffect(() => {
    track("view.shown", { view: centerView });
  }, [centerView]);
  /** What the right-hand panel shows: the chat, or on a map its Style (layout/panel-face.ts). */
  const panelFace = usePanelFace();
  const styleShown = centerView === "map";
  // Style's canvas and dots: both maps read them from the page's root.
  useMapLook();
  // The app's own actions, for a typed line or an agent (layout/actions.ts).
  useEffect(
    () =>
      provideAppActions({
        showView: (view) => {
          setCenterView(view);
        },
        newMap: (name) => {
          newDocNow.current(name);
          setCenterView("map");
        },
        showPanel: (face) => {
          setPanelFace(face);
          setOpen((o) => {
            if (o.right) return o;
            const next = { ...o, right: true };
            saveOpen(window.localStorage, next);
            return next;
          });
        },
      }),
    [],
  );
  // The map finds Style's slot when it shows, and fills it.
  useEffect(() => {
    window.dispatchEvent(new Event("anur:panel-tab"));
  }, [panelFace, styleShown]);
  const sectionsNow = useRef(sections);
  sectionsNow.current = sections;
  /** The text changed under the cursor: its section is worked out once the sections are read again. */
  const placeOnceRead = useRef(false);
  const onCursor = useCallback((pos: number, edited: boolean) => {
    // Never against the sections as they were before the edit: a heading added before the
    // cursor puts it, by their count, in a section further on, which was picked for a
    // moment, and a folded branch it sat in opened (evals/ui/run.ts, "folds hold").
    if (edited) {
      placeOnceRead.current = true;
      return;
    }
    const tree = sectionsNow.current;
    const at = tree ? (sectionAt(tree, pos)?.index ?? 0) : 0;
    setCursorSection((i) => (i === at ? i : at));
    setOutlineAt(at);
    markedAt.current = Date.now();
  }, []);
  // The sections read again (a heading renamed or added, any edit): the cursor is
  // placed against them, so the section in focus is the one it is really in.
  useEffect(() => {
    const v = view.current;
    if (!sections || !v) return;
    const at = sectionAt(sections, v.state.selection.main.head)?.index ?? 0;
    setCursorSection((i) => (i === at ? i : at));
    // After an edit, the outline marks it too, as a move of the cursor does.
    if (!placeOnceRead.current) return;
    placeOnceRead.current = false;
    setOutlineAt(at);
    markedAt.current = Date.now();
  }, [sections]);
  const [source, setSource] = useState(false);
  /** The outline's lines on the page, past the third heading level: off unless turned on, and remembered. */
  const [lines, setLines] = useState(() => window.localStorage.getItem("anur.page-lines") === "1");
  const toggleLines = () => {
    setLines((on) => {
      window.localStorage.setItem("anur.page-lines", on ? "0" : "1");
      return !on;
    });
  };
  const [save, setSave] = useState<{ status: SaveStatus | null; detail: string | null }>({
    status: null,
    detail: null,
  });
  const onSaveStatus = useCallback((status: SaveStatus | null, detail: string | null) => {
    setSave({ status, detail });
  }, []);
  const [downloaded, setDownloaded] = useState(noneDownloaded);
  // Read inside the open effect without making it a dependency: marking a doc
  // downloaded must not close and reopen the doc being read.
  const downloadedNow = useRef(downloaded);
  downloadedNow.current = downloaded;
  /** The folder as shown: docs opened since it was listed aren't cloud-only. */
  const shown = useMemo(
    () => (folder ? withDownloaded(folder, downloaded) : null),
    [folder, downloaded],
  );
  const view = useRef<EditorView | null>(null);
  /** The page's text as it stands, for threads: unsaved typing included. */
  const docText = useCallback(() => view.current?.state.doc.toString() ?? "", []);
  const pageView = useCallback(() => view.current, []);
  const onView = useCallback((v: EditorView | null) => {
    view.current = v;
    // Check runs only: a probe can set a selection exactly as a mouse would.
    if (window.location.hash === "#check") {
      (window as unknown as { anurView?: EditorView | null }).anurView = v;
    }
  }, []);

  // Read in the open effect, not a dependency: a changed listing (an iCloud
  // download, a file added) mustn't close and reopen the doc being read.
  const folderNow = useRef(folder);
  folderNow.current = folder;
  const docNow = useRef(doc);
  docNow.current = doc;
  /**
   * The open doc, renamed (a new map named by its agent, or a rename in the files panel):
   * it stays on screen under its new name, never closed and opened again.
   */
  const renamedNow = useRef<{ from: string; to: string } | null>(null);
  /** Each open doc's map, by the path it was first shown at, so a rename keeps its framing. */
  const mapKeys = useRef(new Map<string, string>());
  const mapKeyOf = (path: string) => mapKeys.current.get(path) ?? path;
  const openedIn = folder?.path ?? null;

  // Docs whose page and map stay mounted behind the tab in front, so coming back is
  // instant and keeps their place and undo history (layout/doc-alive.ts).
  /** Docs last shown, newest first. */
  const [docsShown, setDocsShown] = useState<string[]>([]);
  /** Each kept doc as its page opened it: coming back hands the page the same one, never rebuilding it. */
  const keptDocs = useRef(new Map<string, OpenDoc>());
  /** What each kept page last said: its sections, editor and save status. */
  const keptSections = useRef(new Map<string, SectionTree | null>());
  const keptViews = useRef(new Map<string, EditorView>());
  const keptStatus = useRef(
    new Map<string, { status: SaveStatus | null; detail: string | null }>(),
  );
  /** The tab and doc each kept page last showed, its `viewKey`. */
  const keptViewKeys = useRef(new Map<string, string>());
  /** The map each kept doc showed as it went behind, with its props as they were then. */
  const keptMaps = useRef(
    new Map<string, { key: string; props: ComponentProps<typeof MapView> }>(),
  );
  const keptIn = useRef(openedIn);
  if (keptIn.current !== openedIn) {
    // Another space: nothing of the last one's is kept.
    keptIn.current = openedIn;
    keptDocs.current.clear();
    keptSections.current.clear();
    keptStatus.current.clear();
    keptViewKeys.current.clear();
    keptMaps.current.clear();
  }
  /** What each kept page tells the app: heard only from the one in front, kept from all. */
  const pageHooks = useRef(
    new Map<
      string,
      {
        onSections: (tree: SectionTree | null) => void;
        onView: (v: EditorView | null) => void;
        onSaveStatus: (status: SaveStatus | null, detail: string | null) => void;
        onCursor: (pos: number, edited: boolean) => void;
      }
    >(),
  );
  const hooksFor = (path: string) => {
    const had = pageHooks.current.get(path);
    if (had) return had;
    const front = () => docNow.current?.path === path;
    const made = {
      onSections: (tree: SectionTree | null) => {
        keptSections.current.set(path, tree);
        if (front()) setSections(tree);
      },
      onView: (v: EditorView | null) => {
        if (v) keptViews.current.set(path, v);
        else keptViews.current.delete(path);
        if (front()) onView(v);
      },
      onSaveStatus: (status: SaveStatus | null, detail: string | null) => {
        keptStatus.current.set(path, { status, detail });
        if (front()) onSaveStatus(status, detail);
      },
      onCursor: (pos: number, edited: boolean) => {
        if (front()) onCursor(pos, edited);
      },
    };
    pageHooks.current.set(path, made);
    return made;
  };
  /** The doc brought back to the front from behind this time: shown as it was, nothing read. */
  const keptBack = useRef<string | null>(null);

  // Open the picked doc; an offloaded one downloads from iCloud first.
  useEffect(() => {
    const folder = folderNow.current;
    const renamed = renamedNow.current;
    renamedNow.current = null;
    const was = docNow.current;
    if (selected && renamed?.to === selected && was?.path === renamed.from) {
      // The same doc under its new name: shown as it is, then read again quietly.
      // With the text its page closed with, so what was typed and its undo are still there.
      const text = handover.textOf(selected) ?? was.text;
      setDoc({ ...was, path: selected, text });
      let current = true;
      void anur.call("doc:open", { path: selected }).then((r) => {
        // The same text: the page takes the file's hash itself, and isn't built twice.
        if (current && r.kind === "doc" && r.text !== text) setDoc(r);
      });
      return () => {
        current = false;
      };
    }
    // Kept behind another tab: shown as it was (the layout effect below), not read again.
    if (selected && keptBack.current === selected) return;
    setDoc(null);
    setSections(null);
    setDocError(null);
    // The page before may be kept behind: its editor is no longer the open doc's.
    onView(null);
    // An image or an HTML page shows in its own view, not on the page.
    if (
      !selected ||
      isWebLink(selected) ||
      selected === WEB_NEW ||
      opensInTab(selected) ||
      isDrawing(selected) ||
      selected === SYSTEM_TAB ||
      isSpaceView(selected) ||
      taskIdOf(selected)
    ) {
      setOpening(null);
      // No page in front writes now: main lands what agents edit in the docs' files.
      void anur.call("doc:shown", { path: null });
      return;
    }
    let current = true;
    const inCloud =
      folder?.offloaded.includes(selected) &&
      !isDownloaded(downloadedNow.current, folder.path, selected);
    setOpening(inCloud ? "Downloading from iCloud…" : "Opening…");
    void anur.call("doc:open", { path: selected }).then((r) => {
      if (!current) return;
      setOpening(null);
      if (r.kind === "doc") {
        setDoc(r);
        if (folder?.offloaded.includes(selected)) {
          const path = folder.path;
          setDownloaded((d) => markDownloaded(d, path, selected));
        }
      } else setDocError(r.reason);
    });
    return () => {
      current = false;
    };
  }, [selected, openedIn]);

  // Each folder has its own tabs, remembered on this device.
  const folderPath = folder?.path ?? null;
  // A folder with drawings: Excalidraw loads a few seconds after it opens,
  // while Anur is idle, so the first drawing shown doesn't wait for it.
  // An Obsidian .excalidraw.md is one of the folder's docs; a plain .excalidraw isn't listed,
  // so a drawing in any open tab counts too.
  const hasDrawings =
    (folder?.docs.some((d) => isDrawing(d)) ?? false) ||
    tabs.tabs.some((t) => isDrawing(t.history[t.index] ?? ""));
  useEffect(() => {
    if (!hasDrawings) return;
    const t = window.setTimeout(() => {
      window.requestIdleCallback(() => {
        loadAhead();
      });
    }, 3000);
    return () => {
      window.clearTimeout(t);
    };
  }, [hasDrawings]);
  // Another folder: the space views' remembered lists were the last one's.
  useEffect(() => {
    forgetSpaceViews();
  }, [folderPath]);
  // Remembered on this Mac per folder: the palette ranks these docs higher.
  useEffect(() => {
    if (!folderPath) return;
    try {
      const saved = JSON.parse(
        window.localStorage.getItem(`anur.recent:${folderPath}`) ?? "[]",
      ) as unknown;
      setRecentDocs(Array.isArray(saved) ? saved.filter((d) => typeof d === "string") : []);
    } catch {
      setRecentDocs([]);
    }
  }, [folderPath]);
  useEffect(() => {
    if (!folderPath || !selected) return;
    setRecentDocs((r) => {
      const next = [selected, ...r.filter((d) => d !== selected)].slice(0, 50);
      try {
        window.localStorage.setItem(`anur.recent:${folderPath}`, JSON.stringify(next));
      } catch {
        // Storage blocked: the ranking just forgets.
      }
      return next;
    });
  }, [folderPath, selected]);
  // Each space opens in the view picked in Settings, not the one the last space was left in.
  useEffect(() => {
    if (folderPath) setCenterView(loadDocView(window.localStorage, folderPath));
  }, [folderPath]);
  const folderDocs = folder?.docs;
  /** The welcome is still to come: until this person sends or opens something, anywhere. */
  const [welcome, setWelcome] = useState(() => welcomeWaits(window.localStorage));
  useEffect(() => {
    // Done in another window: done here.
    const read = () => {
      setWelcome(welcomeWaits(window.localStorage));
    };
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("storage", read);
    };
  }, []);
  useEffect(() => {
    const loaded =
      folderPath && folderDocs ? loadTabs(window.localStorage, folderPath, folderDocs) : noTabs;
    setTabs(loaded);
    // A new, empty space opens on the welcome doc Anur wrote into it, on its map.
    const startDoc = folder?.welcome;
    if (startDoc && loaded.tabs.length === 0 && folderDocs?.includes(startDoc)) {
      linkedAt.current = { path: startDoc, view: "map" };
      openDocNow.current(startDoc, false);
      return;
    }
    // The first-time welcome stands in for the latest doc.
    if (welcomeWaits(window.localStorage) && folder?.mode === "writable") return;
    // Map first, a space with no tabs to bring back opens its latest doc.
    if (
      folderDocs &&
      loaded.tabs.length === 0 &&
      loadDocView(window.localStorage, folderPath) === "map"
    ) {
      const times = folder.times;
      const latest = [...folderDocs].sort((a, b) => (times[b]?.[0] ?? 0) - (times[a]?.[0] ?? 0))[0];
      if (latest) openDocNow.current(latest, false);
    }
    // Only when another folder opens: a changed list keeps the tabs as they are.
  }, [folderPath]);
  useEffect(() => {
    if (folderPath) saveTabs(window.localStorage, folderPath, tabs);
  }, [tabs, folderPath]);
  // The system tab shows while Engineering is on for the folder (group 20).
  const [engineeringOn, setEngineeringOn] = useState(false);
  /** The folder the System tab was last brought forward for on opening; once per opening. */
  const systemShownFor = useRef<string | null>(null);
  useEffect(() => {
    if (!folderPath || settings) return;
    let current = true;
    void anur.call("plugins:list", {}).then((r) => {
      // An answer for the space this window showed before is no answer for this one.
      if (!current || r.folder !== folderPath) return;
      const on = r.plugins.some((p) => p.id === "engineering" && p.on);
      setEngineeringOn(on);
      // No code here: a Repos tab saved or carried over closes.
      if (!on) setTabs((t) => closeWhere(t, (tab) => docOf(tab) === SYSTEM_TAB));
      // A folder opened with Engineering on starts on its System tab, except at the welcome.
      if (on && systemShownFor.current !== folderPath && !welcomeWaits(window.localStorage)) {
        systemShownFor.current = folderPath;
        setTabs((t) => showSystem(t));
      }
    });
    return () => {
      current = false;
    };
  }, [folderPath, settings]);
  // Recent task reports, listed under System in the files panel (group 21).
  const [recentTasks, setRecentTasks] = useState<TaskReport[]>([]);
  useEffect(() => {
    if (!engineeringOn) {
      setRecentTasks([]);
      return;
    }
    const read = () => {
      void anur.call("tasks:list", {}).then((r) => {
        setRecentTasks(r.reports.slice(0, 5));
      });
    };
    read();
    return anur.on("tasks:changed", read);
  }, [engineeringOn, folderPath]);
  // The system's repos, gathered under Repos in the files panel, closed until opened.
  const [repoDirs, setRepoDirs] = useState<{ dir: string; copyOf: string | null }[]>([]);
  useEffect(() => {
    if (!engineeringOn) {
      setRepoDirs([]);
      return;
    }
    let current = true;
    const read = () => {
      void anur.call("system:repoDirs", {}).then((r) => {
        if (current) setRepoDirs(r.repos);
      });
    };
    read();
    const off = anur.on("system:changed", read);
    return () => {
      current = false;
      off();
    };
  }, [engineeringOn, folderPath]);
  const openSystem = useCallback(() => {
    setTabs((t) => showSystem(t));
  }, []);
  const openSpaceView = useCallback((path: SpaceView) => {
    setTabs((t) => showView(t, path));
  }, []);
  const openTasks = useOpenTaskCount(folderPath);
  const openDocNow = useRef<(path: string, inNewTab: boolean) => void>(() => undefined);
  /** A link clicked: its doc opens in the view it was clicked in, over the preferred or last one. */
  const linkedAt = useRef<{ path: string; view: "page" | "map" } | null>(null);
  const openDoc = useCallback((path: string, inNewTab: boolean) => {
    setTabs((t) => openInTab(t, path, inNewTab));
  }, []);
  openDocNow.current = openDoc;
  useEffect(() => {
    // ⌘ held on the click that asked for a doc: it opens in a new tab, wherever
    // the link was (the map, Think, a thread's notes), as in a browser.
    let modAt = 0;
    const onPress = (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey) modAt = Date.now();
    };
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("click", onPress, true);
    // A doc named in a thread, such as one an agent made (15.6), opens in this tab.
    const onOpen = (e: Event) => {
      const { path, heading, newTab, view, existing } = (
        e as CustomEvent<{
          path: string;
          heading?: string | null;
          newTab?: boolean;
          /** Opened on this view, as My tasks opens a task on the map; else the one in front. */
          view?: "page" | "map";
          /** A tab showing it already comes to front, as a plan's line in the status bar opens it. */
          existing?: boolean;
        }>
      ).detail;
      // A linked section (8.3) opens where it is.
      if (heading) setPendingHeading({ path, heading });
      linkedAt.current = { path, view: view ?? centerNow.current };
      const shown = existing ? tabsNow.current.tabs.find((t) => docOf(t) === path) : undefined;
      if (shown) {
        setTabs((t) => select(t, shown.id));
        return;
      }
      openDocNow.current(path, newTab ?? Date.now() - modAt < 600);
    };
    window.addEventListener("anur:open-path", onOpen);
    // A doc deleted or moved outside Anur: its tabs close.
    const onGone = (e: Event) => {
      const { path } = (e as CustomEvent<{ path: string }>).detail;
      setTabs((t) => closeWhere(t, (tab) => docOf(tab) === path));
    };
    window.addEventListener("anur:doc-gone", onGone);
    return () => {
      window.removeEventListener("anur:doc-gone", onGone);
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("click", onPress, true);
      window.removeEventListener("anur:open-path", onOpen);
    };
  }, []);
  /** Where each tab left each doc it showed, kept while the app runs. */
  const savedViews = useRef(new Map<string, SavedView>());
  const viewKey = `${tabs.active ?? ""}|${doc?.path ?? ""}`;
  const leaveView = useCallback((key: string, saved: SavedView) => {
    savedViews.current.set(key, saved);
  }, []);

  /** A new doc at the folder's top, named as typed or Untitled, opened at once. */
  const newDoc = useCallback(
    (name: string) => {
      if (!folder || folder.mode !== "writable") return;
      const path = newDocPath(folder.docs, null, name);
      void anur.call("doc:create", { path }).then((r) => {
        if (r.kind === "created") {
          setFolder(r.folder);
          openDoc(r.path, false);
        } else console.warn("Anur couldn't make the doc:", r.reason);
      });
    },
    [folder, openDoc],
  );
  /** A doc named on a blank map or page: made, and shown there; on the map, Tab adds a box under it. */
  const [childFor, setChildFor] = useState<string | null>(null);
  const madeIn = useRef<{ path: string; view: "page" | "map" } | null>(null);
  const nameMap = useCallback(
    async (name: string, child: boolean, view: "page" | "map" = "map"): Promise<boolean> => {
      if (!folder || folder.mode !== "writable") return false;
      const r = await anur.call("doc:create", { path: newDocPath(folder.docs, null, name) });
      if (r.kind !== "created") {
        console.warn("Anur couldn't make the map:", r.reason);
        return false;
      }
      setFolder(r.folder);
      setChildFor(child ? r.path : null);
      madeIn.current = { path: r.path, view };
      setCenterView(view);
      openDoc(r.path, false);
      return true;
    },
    [folder, openDoc],
  );
  /** While true the page is put away, so a doc being moved saves first and isn't written behind. */
  const [holding, setHolding] = useState(false);
  const holdingNow = useRef(holding);
  holdingNow.current = holding;
  const [fileNotice, setFileNotice] = useState<FileNotice | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((notice: FileNotice | null, ms: number | null) => {
    setFileNotice(notice);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    if (notice && ms !== null)
      noticeTimer.current = setTimeout(() => {
        setFileNotice(null);
      }, ms);
  }, []);
  const tell = useCallback(
    (reason: string) => {
      show({ text: reason, tone: "error" }, 6000);
    },
    [show],
  );
  // The message box's dictation couldn't open the microphone (layout/voice-offer.ts).
  useEffect(() => {
    const on = (e: Event) => {
      tell((e as CustomEvent<string>).detail);
    };
    window.addEventListener("anur:cant-hear", on);
    return () => {
      window.removeEventListener("anur:cant-hear", on);
    };
  }, [tell]);
  /** After a rename or move: if links to those docs broke, offer to write them again. */
  const offerLinks = useCallback(
    async (moves: { from: string; to: string }[]) => {
      if (moves.length === 0) return;
      const plan = await anur.call("links:plan", { moves });
      if (plan.links === 0) return;
      const dismiss = () => {
        show(null, null);
      };
      const n = (k: number, one: string, many: string) => `${String(k)} ${k === 1 ? one : many}`;
      show(
        {
          text: `${n(plan.links, "link", "links")} in ${n(plan.docs, "doc", "docs")} pointed at the old ${moves.length === 1 ? "name" : "names"}.`,
          tone: "info",
          action: {
            label: "Update links",
            run: () => {
              dismiss();
              void anur.call("links:update", { moves }).then((r) => {
                const left =
                  r.skipped > 0
                    ? ` ${n(r.skipped, "doc", "docs")} changed meanwhile and ${r.skipped === 1 ? "was" : "were"} left as ${r.skipped === 1 ? "it was" : "they were"}.`
                    : "";
                show(
                  {
                    text: `Updated ${n(r.links, "link", "links")} in ${n(r.docs, "doc", "docs")}.${left}`,
                    tone: "info",
                  },
                  5000,
                );
              });
            },
          },
          dismiss,
        },
        null,
      );
    },
    [show],
  );
  /** Run a change to the files; if it touches the open doc, its typing is saved first. */
  const touching = useCallback(
    async <T,>(paths: readonly string[], run: () => Promise<T>, stays = false): Promise<T> => {
      const open = selected;
      const hits = open !== null && paths.some((p) => open === p || open.startsWith(`${p}/`));
      // A doc that stays open under a new name stays in sight while it is built again.
      const uncover = hits && stays ? coverDoc() : null;
      if (hits) {
        flushSync(() => {
          setHolding(true);
        });
        await settled();
      }
      try {
        return await run();
      } finally {
        if (hits) setHolding(false);
        uncover?.();
      }
    },
    [selected],
  );
  const touchingNow = useRef(touching);
  touchingNow.current = touching;
  /**
   * Docs moved, in Anur or on disk as by an agent's mv; both routes run this. The doc on
   * the page stays in sight under its new name, with its text and undo, and its tabs,
   * bookmarks and everything kept by its path follow it (`layout/doc-moves.ts`).
   */
  const followMoved = (docs: readonly Move[], now: FolderState) => {
    const open = docs.find((m) => m.from === docNow.current?.path);
    if (open) {
      renamedNow.current = open;
      handover.renamed(open.from, open.to);
      // Where each tab left it, kept under its new name.
      placesRenamed(savedViews.current, open.from, open.to);
      mapKeys.current.set(open.to, mapKeyOf(open.from));
    }
    followDocMoves(docs, now.path);
    setTabs((t) => renamePaths(t, docs));
    bookmarks.change(now.path, (list) => movedDocs(list, docs));
    setFolder(now);
  };
  const followMovedNow = useRef(followMoved);
  followMovedNow.current = followMoved;
  /** The files panel's actions, the same as the web map's (layout/file-actions.ts). */
  const followMovedStable = useCallback((docs: readonly Move[], now: FolderState) => {
    followMovedNow.current(docs, now);
  }, []);
  const closeGone = useCallback((docs: readonly string[]) => {
    setTabs((t) => prune(t, docs));
  }, []);
  const fileActions = useFileActions({
    folder,
    setFolder,
    openDoc,
    tell,
    touching,
    offerLinks,
    followMoved: followMovedStable,
    closeGone,
  });
  // A doc moved or renamed outside Anur, as by an agent's mv: its tabs, bookmarks and the
  // page on screen follow it, as after a drag, and broken links are offered to be written again.
  useEffect(
    () =>
      anur.on("docs:moved", ({ docs, folder: now }) => {
        // Held as a move made in Anur is, so the page leaves with its text and undo first.
        void touchingNow
          .current(
            docs.map((m) => m.from),
            () => {
              followMovedNow.current(docs, now);
              return Promise.resolve();
            },
            true,
          )
          .then(() => offerLinks(docs));
      }),
    [offerLinks],
  );
  const newDocNow = useRef(newDoc);
  newDocNow.current = newDoc;
  /** A line search found, selected once its doc is open on the page. */
  const [pendingLine, setPendingLine] = useState<{
    path: string;
    line: number;
    column: number;
    length: number;
  } | null>(null);
  const openLine = useCallback(
    (path: string, line: number, column: number, length: number) => {
      // A page has no line to go to: its frame is its own, and it opens at its top.
      if (!isWebPage(path)) setPendingLine({ path, line, column, length });
      openDoc(path, false);
    },
    [openDoc],
  );
  /** A heading a link asked for, scrolled to once its doc's sections are in. */
  const [pendingHeading, setPendingHeading] = useState<{ path: string; heading: string } | null>(
    null,
  );
  /** The first question's map, until its thread starts. */
  const [askFirst, setAskFirst] = useState<(Asked & { path: string }) | null>(null);
  /** The team's own templates, from docs in `templates/` (35.1), read again as they change. */
  const [teamTemplates, setTeamTemplates] = useState<MapTemplate[]>([]);
  const templateDocs = (folder?.docs ?? [])
    .filter((d) => d.startsWith(TEMPLATE_FOLDER) && d.toLowerCase().endsWith(".md"))
    .join("\n");
  useEffect(() => {
    if (!templateDocs) {
      setTeamTemplates([]);
      return;
    }
    let current = true;
    void anur.call("templates:read", {}).then((r) => {
      if (!current) return;
      setTeamTemplates(
        r.docs.map((d) => teamTemplate(d.path, d.text)).filter((t): t is MapTemplate => t !== null),
      );
    });
    return () => {
      current = false;
    };
  }, [templateDocs]);
  /** A new tab, as + and ⌘T make one. */
  const addTabNow = useRef<() => void>(() => undefined);
  /** The section panel's switch, which a blank tab has its own of. */
  const toggleRightNow = useRef<() => void>(() => undefined);
  const pressFilesNow = useRef<() => void>(() => undefined);
  const askQuestion = useCallback(
    async (asked: Asked): Promise<string | null> => {
      if (!folder) return "No folder is open.";
      const r = await anur.call("doc:create", {
        path: newDocPath(folder.docs, null, UNNAMED),
        // A template's boxes, as the map's first sections (35.1).
        ...(asked.template ? { body: templateBody(asked.template) } : {}),
      });
      if (r.kind !== "created") return r.reason;
      setFolder(r.folder);
      madeIn.current = { path: r.path, view: "map" };
      setCenterView("map");
      setAskFirst({ ...asked, path: r.path });
      openDoc(r.path, false);
      return null;
    },
    [folder, openDoc],
  );
  /** A bookmark clicked: opened in the view the person is in, whichever the doc was left in. */
  const [bookmarkAt, setBookmarkAt] = useState<{
    mark: Bookmark;
    view: "page" | "map";
    n: number;
  } | null>(null);
  /** The box a bookmark asked the map to bring into view. */
  const [showBox, setShowBox] = useState<{ path: string; index: number; n: number } | null>(null);
  useEffect(() => {
    const onBookmark = (e: Event) => {
      const mark = (e as CustomEvent<Bookmark>).detail;
      setBookmarkAt({ mark, view: centerNow.current, n: Date.now() });
      openDocNow.current(mark.path, false);
    };
    window.addEventListener("anur:open-bookmark", onBookmark);
    return () => {
      window.removeEventListener("anur:open-bookmark", onBookmark);
    };
  }, []);
  /** Follow a link clicked on the page; returns what to say when it goes nowhere. */
  const openLink = useCallback(
    (link: ClickedLink, inNewTab: boolean): string | null => {
      if (!folder || !selected) return null;
      const target =
        link.kind === "wiki"
          ? resolveWiki(folder.docs, selected, link.target, link.heading)
          : resolveHref(folder.docs, selected, link.href);
      if (target.kind === "web") {
        void openWebLink(target.url);
        return null;
      }
      if (target.kind === "missing") return `No doc called “${target.name}” in this folder.`;
      if (target.heading) setPendingHeading({ path: target.path, heading: target.heading });
      if (target.path !== selected || inNewTab) {
        linkedAt.current = { path: target.path, view: centerNow.current };
        openDoc(target.path, inNewTab);
      }
      return null;
    },
    [folder, selected, openDoc],
  );
  // A website for a tab: from a link here, one a website in a tab opened, or an agent's.
  useEffect(() => {
    const show = (url: string) => {
      setTabs((t) => openInTab(t, url, true));
    };
    const onWeb = (e: Event) => {
      show((e as CustomEvent<{ url: string }>).detail.url);
    };
    window.addEventListener(OPEN_WEB_EVENT, onWeb);
    const off = anur.on("web:open", ({ url, behind, by }) => {
      // An agent's page opens behind the tab in front, in its chat's group: a run never moves the person.
      if (behind) setTabs((t) => openBehind(t, url, by));
      else show(url);
    });
    return () => {
      window.removeEventListener(OPEN_WEB_EVENT, onWeb);
      off();
    };
  }, []);
  /** A link clicked in a section's text off the page (Think, a card on the map): opened as on the page. */
  const openLinkInSection = useCallback(
    (link: ClickedLink, inNewTab: boolean) => {
      const problem = openLink(link, inNewTab);
      if (problem) tell(problem);
    },
    [openLink, tell],
  );

  /** A breadcrumb: what the folder it names holds; picking a doc opens it here. */
  const showFolder = useCallback(
    (inside: string) => {
      if (!folder) return;
      void anur
        .call("menu:popup", { items: folderMenu(folder.docs, inside, selected, folder.files) })
        .then(({ id, mod }) => {
          if (!id?.startsWith(DOC_ITEM)) return;
          const path = id.slice(DOC_ITEM.length);
          // As in the files panel: a doc, a picture or a page opens in the tab, or in a new one
          // with ⌘ held on the pick; any other file in its own app.
          if (/\.md$/i.test(path) || opensInTab(path)) openDoc(path, mod === true);
          else void anur.call("doc:reveal", { path, how: "default-app" });
        });
    },
    [folder, selected, openDoc],
  );
  /**
   * The Anur link (https) to the section at the cursor, copied: the link
   * to give a teammate. Resolves with what to say was copied, the doc and its section.
   */
  const copySectionLink = useCallback(async (): Promise<string | null> => {
    if (!folder || !selected) return null;
    const v = view.current;
    const section = sections && v ? sectionAt(sections, v.state.selection.main.head) : null;
    const isTitle = !section || section === sections?.sections[0];
    const heading = isTitle ? null : (section.path.at(-1) ?? null);
    const { ok } = await anur.call("link:copy", { path: selected, heading });
    if (!ok) return null;
    const name = selected.replace(/\.md$/i, "").split("/").at(-1) ?? selected;
    return `Anur link to ${heading ? `${name} › ${heading}` : name}`;
  }, [folder, selected, sections]);
  /** The doc's ⋯ menu; `short` is a right-click on its name: where the doc is and links to it. */
  const showMore = useCallback(
    (short = false) => {
      if (!folder || !selected) return;
      const where = [
        // Finder is the Mac's; the web map has none.
        ...(onMac()
          ? [{ id: "finder", label: "Reveal in Finder" }, { separator: true as const }]
          : []),
        { id: "copy-path", label: "Copy Path" },
        { id: "copy-full-path", label: "Copy Full Path" },
      ];
      void anur
        .call("menu:popup", {
          items: short
            ? where
            : [
                ...where,
                // For people without Anur (35.3): the map as a picture, or the page as rich text, and a PDF.
                ...(centerView === "map"
                  ? [
                      // Walk a meeting through the map, a branch at a time (36.2).
                      { id: "map:present", label: "Present", key: "Alt+CmdOrCtrl+P" },
                      { separator: true as const },
                      { id: "map:copy-image", label: "Copy Map as Image" },
                      { id: "map:export-pdf", label: "Export Map as PDF…" },
                    ]
                  : [
                      { id: "copy-rich", label: "Copy for Docs or Notion" },
                      { id: "export-pdf", label: "Export as PDF…" },
                    ]),
                ...(folder.docs.includes(selected)
                  ? [
                      {
                        id: "bookmark",
                        label: bookmarks.has(folder.path, { path: selected, box: null })
                          ? "Remove Bookmark"
                          : "Bookmark This Doc",
                      },
                    ]
                  : []),
                { separator: true },
                { id: "source", label: keyLabel("Show Source (⌘E)"), checked: source },
                // The map's less used tools live here, off the canvas (30.44).
                ...(centerView === "map"
                  ? [
                      { separator: true as const },
                      { id: "map:legend", label: "Show Legend", checked: mapLegend() },
                      {
                        id: "map:keys",
                        label: "Show Shortcuts",
                        checked: loadMapKeys(window.localStorage),
                      },
                    ]
                  : []),
              ],
        })
        .then(({ id }) => {
          if (id?.startsWith("map:")) {
            window.dispatchEvent(
              new CustomEvent("anur:map-tool", { detail: { tool: id.slice(4) } }),
            );
            return;
          }
          if (id === "finder" || id === "default-app") {
            void anur.call("doc:reveal", { path: selected, how: id });
          } else if (id === "copy-path") {
            // As the files panel's: from the folder; Copy Full Path has the rest.
            void anur.call("clipboard:write", { text: selected });
          } else if (id === "copy-full-path") {
            void anur.call("clipboard:write", { text: `${folder.path}/${selected}` });
          } else if (id === "copy-rich") {
            const text = docText();
            void anur.call("clipboard:write", {
              text: shareableMarkdown(text),
              html: docHtml(text),
            });
            track("map.tool_used", { tool: "copy_rich" });
          } else if (id === "export-pdf") {
            const text = docText();
            const title = docTitle(text, selected.replace(/\.md$/i, "").split("/").at(-1) ?? "Doc");
            void anur.call("doc:export-pdf", { name: title, html: printable(title, text, null) });
            track("map.tool_used", { tool: "export_pdf" });
          } else if (id === "bookmark") {
            bookmarks.toggle(folder.path, { path: selected, box: null });
          } else if (id === "source") setSource((s) => !s);
        });
    },
    [folder, selected, source, centerView, docText],
  );
  const listTabs = useCallback(() => {
    void anur
      .call("menu:popup", {
        items: listItems(tabs),
      })
      .then(({ id }) => {
        if (id) setTabs((t) => select(t, id));
      });
  }, [tabs]);

  const jumpTo = useCallback(
    (index: number) => {
      const target = sections?.sections[index]?.headingRange;
      const v = view.current;
      if (!target || !v) return;
      // The heading lands at the top of the page, as in Obsidian, rather than
      // wherever the least scrolling would leave it.
      v.dispatch({
        selection: { anchor: target.from },
        effects: EditorView.scrollIntoView(target.from, { y: "start", yMargin: 24 }),
      });
      v.focus();
    },
    [sections],
  );
  /**
   * "Show … on the map" (or page) from a chat: the page's cursor goes to the section, as before,
   * and on the map the camera goes to its box and marks it.
   */
  const showSection = useCallback(
    (index: number) => {
      jumpTo(index);
      const path = doc?.path;
      if (!path || cameraPlace() !== "map") return;
      void anur
        .call("map:read", { path, text: docText() })
        .then(({ ids }) => {
          const id = ids[index];
          if (id) camera().focus([id], true);
        })
        .catch(() => undefined);
    },
    [doc, docText, jumpTo],
  );
  /**
   * A box picked on the map: Think shows its section, and the page's cursor
   * moves there unseen. The section panel stays as it was: a click, a drag or
   * an arrow from a box never docks it (the rail does).
   */
  const pickOnMap = useCallback(
    (index: number) => {
      setPickedBox(index > 0);
      setCursorSection(index);
      setOutlineAt(index);
      const target = sections?.sections[index]?.headingRange;
      const v = view.current;
      if (target && v) v.dispatch({ selection: { anchor: target.to } });
    },
    [sections],
  );
  /** Think on a section, ready to type: the right panel open, its box in focus. */
  const thinkOn = useCallback((index: number | null, fresh = true) => {
    // A chat to type in shows in the Chat tab, even with Style or View showing.
    setPanelFace("chat");
    if (index !== null) {
      setCursorSection(index);
      setOutlineAt(index);
    }
    setOpen((o) => {
      if (o.right) return o;
      const next = { ...o, right: true };
      saveOpen(window.localStorage, next);
      return next;
    });
    if (!fresh) return;
    // After Think has shown the section's new-thread box.
    window.setTimeout(() => {
      document.querySelector<HTMLElement>(".think .think-back")?.click();
      window.setTimeout(() => {
        document.querySelector<HTMLTextAreaElement>(".think .think-input")?.focus();
      }, 60);
    }, 60);
  }, []);
  // Execute or Fact-check on a box or a step: the panel opens on the thread it starts, so you see
  // what it's about to make and can stop it, and any question it asks.
  useEffect(() => {
    const on = () => {
      setOpen((o) => {
        if (o.right) return o;
        const next = { ...o, right: true };
        saveOpen(window.localStorage, next);
        return next;
      });
    };
    // A step's Execute too.
    window.addEventListener("anur:map-section-action", on);
    window.addEventListener("anur:run-action", on);
    return () => {
      window.removeEventListener("anur:map-section-action", on);
      window.removeEventListener("anur:run-action", on);
    };
  }, []);
  // Start a new thread from a box's card on the map: a deliberate ask, so the
  // panel opens for it, as the agent's mark opens it (selecting a box alone doesn't).
  useEffect(() => {
    const on = () => {
      thinkOn(null);
    };
    window.addEventListener("anur:map-new-thread", on);
    return () => {
      window.removeEventListener("anur:map-new-thread", on);
    };
  }, [thinkOn]);
  /** The ◆ in the tab bar: Think on the whole space, ready to ask. */
  const ask = useCallback(() => {
    // From a file's chats, the space chat left open comes back as it was; else a box to ask anew.
    const back = askBringsBack(scopeAt.current, loadChatTabs(window.localStorage, FOLDER_DOC));
    window.dispatchEvent(new CustomEvent(SCOPE_EVENT, { detail: { scope: "folder" } }));
    thinkOn(null, !back);
  }, [thinkOn]);
  /**
   * The page's sections as its text is now, for an edit made on the map: the
   * map's tree can be a moment behind the last edit, and its ranges with it.
   */
  const sectionsAsTyped = useCallback(() => {
    const v = view.current;
    if (!v || !sections) return null;
    return asTyped(v, sections, doc?.path.split("/").pop() ?? "");
  }, [sections, doc]);
  /**
   * A section added on the map: a heading one level under `parent`, after
   * everything already under it, or just after or before the sibling `by`
   * names. Returns its heading path.
   */
  const addSection = useCallback(
    (parent: number, name: string, by?: { sibling: number; before: boolean }): string[] | null => {
      const fresh = sectionsAsTyped();
      return fresh && addBox(fresh, parent, name, by);
    },
    [sectionsAsTyped],
  );
  // Back from the map, the page opens at the section picked there.
  const lastView = useRef(centerView);
  /** A tab returned to on the Page from one on the map: not a switch of view, so nothing jumps. */
  const backOnPage = useRef(false);
  useEffect(() => {
    const was = lastView.current;
    lastView.current = centerView;
    // To the map: the section the outline marks, the one being read, is the one picked,
    // and the page's cursor moves there unseen, so both views keep one section.
    if (was === "page" && centerView === "map") {
      const at = outlineAtNow.current;
      if (at !== cursorSection) {
        setCursorSection(at);
        const target = sectionsNow.current?.sections[at]?.headingRange;
        const v = view.current;
        if (target && v) v.dispatch({ selection: { anchor: target.to } });
      }
      return;
    }
    if (was !== "map" || centerView !== "page") return;
    if (backOnPage.current) {
      backOnPage.current = false;
      return;
    }
    // After the page is shown again: a hidden editor can't scroll.
    requestAnimationFrame(() => {
      jumpTo(cursorSection);
    });
  }, [centerView, cursorSection, jumpTo]);
  // Scrolling the page moves the outline's mark to the section at the top.
  useEffect(() => {
    const v = view.current;
    if (!v || !sections || centerView !== "page") return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (Date.now() - markedAt.current < 600) return;
        const top = v.lineBlockAtHeight(v.scrollDOM.scrollTop + 40).from;
        const at = sectionAt(sections, top)?.index;
        if (at !== undefined) setOutlineAt(at);
      });
    };
    v.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      v.scrollDOM.removeEventListener("scroll", onScroll);
    };
  }, [sections, centerView, doc]);
  /** A section deleted on the map: its heading, text and subsections, as one undoable edit. */
  /** Name a doc's file `to`, unless another doc has that name. */
  const nameFile = useCallback(
    async (path: string, to: string) => {
      if (!fileActions || !folder || to === path) return;
      const taken = folder.docs.some(
        (d) => d.toLowerCase() === to.toLowerCase() && d.toLowerCase() !== path.toLowerCase(),
      );
      if (taken) {
        tell(
          `A doc called “${to.split("/").pop() ?? to}” is already here, so the file keeps its name.`,
        );
        return;
      }
      await fileActions.move([{ from: path, to }]);
    },
    [fileActions, folder, tell],
  );
  /** The map is built again under the doc's new name: the keys go on working on it. */
  const mapKeysBack = useCallback((path: string) => {
    const until = Date.now() + 2000;
    const refocus = () => {
      if (document.activeElement !== document.body) return;
      const map = document.querySelector<HTMLElement>(".doc-tab.front > .map[tabindex]");
      if (map && docNow.current?.path === path) map.focus();
      else if (Date.now() < until) requestAnimationFrame(refocus);
    };
    requestAnimationFrame(refocus);
  }, []);
  const nameFileNow = useRef(nameFile);
  nameFileNow.current = nameFile;
  /**
   * The title changed on the page: its file follows, as it does from the map, when it was
   * named for the title. The page opens again under the new name with the cursor where it was.
   */
  const onTitle = useCallback(
    (path: string, was: string, now: string) => {
      // The page closed for a move under way: the name is being settled there.
      if (holdingNow.current) return;
      const to = followsTitle(path, was, now);
      if (!to) return;
      const rename = async () => {
        // Typing in a page just left is saved first, under the name it was typed in.
        await settled();
        if (!folderNow.current?.docs.includes(path)) return;
        const before = view.current;
        const typing = before !== null && document.activeElement === before.contentDOM;
        const onMap = document.activeElement?.matches(".doc-tab.front > .map") ?? false;
        await nameFileNow.current(path, to);
        if (onMap) mapKeysBack(to);
        if (!typing) return;
        const until = Date.now() + 2000;
        const refocus = () => {
          const v = view.current;
          if (v && v !== before && docNow.current?.path === to) {
            if (document.activeElement === document.body) v.focus();
          } else if (Date.now() < until) requestAnimationFrame(refocus);
        };
        refocus();
      };
      // A moment for a tab being closed or switched to finish.
      window.setTimeout(() => void rename(), 50);
    },
    [mapKeysBack],
  );
  /**
   * A section renamed on the map: its heading line changes, or a title is
   * written. The title's new name is the file's too, as in the files panel.
   */
  const renameSection = useCallback(
    (index: number, name: string) => {
      const fresh = sectionsAsTyped();
      const clean = fresh && renameBox(fresh, index, name);
      if (clean === null) return;
      if (index !== 0 || !selected || !fileActions || !folder) return;
      const to = namedFor(selected, clean);
      if (!to) return;
      const rename = async () => {
        // The map draws the new name first, so that is what stays in sight.
        await new Promise((r) => window.setTimeout(r, NAME_DRAWN_MS));
        await nameFileNow.current(selected, to);
        mapKeysBack(to);
      };
      void rename();
    },
    [sectionsAsTyped, selected, fileActions, folder, mapKeysBack],
  );
  /** A section reordered on the map: its text moves among its siblings, as one undoable edit. */
  const moveSection = useCallback(
    (index: number, place: { before: number | null; after: number | null }) => {
      const fresh = sectionsAsTyped();
      if (fresh) moveBox(fresh, index, place);
    },
    [sectionsAsTyped],
  );
  /** A section moved under another on the map, with everything under it: one edit, so one undo. */
  const moveSectionUnder = useCallback(
    (
      index: number,
      parent: number,
      place?: { before: number | null; after: number | null },
    ): string | null => {
      const fresh = sectionsAsTyped();
      return fresh ? moveBoxUnder(fresh, index, parent, place) : GONE;
    },
    [sectionsAsTyped],
  );
  /** A section with everything under it, as Markdown, for the clipboard. */
  const copySection = useCallback(
    (index: number): string => {
      const fresh = sectionsAsTyped();
      return fresh ? copyBox(fresh, index) : "";
    },
    [sectionsAsTyped],
  );
  /** Markdown or text pasted on the map, under the section at `parent`. */
  const pasteSection = useCallback(
    (parent: number, md: string): string | null => {
      const fresh = sectionsAsTyped();
      return fresh ? pasteBox(fresh, parent, md) : GONE;
    },
    [sectionsAsTyped],
  );
  /** A section deleted on the map with everything under it, as one undoable edit. */
  const deleteSection = useCallback(
    (index: number): "deleted" | "failed" => {
      const fresh = sectionsAsTyped();
      return fresh ? deleteBox(fresh, index) : "failed";
    },
    [sectionsAsTyped],
  );
  const undoOnPage = useCallback(() => {
    if (view.current) undoEdit(view.current);
  }, []);
  /**
   * A branch moved to its own doc beside this one: the new doc holds it, its boxes a
   * level up, and here its heading keeps only a link to it. Undo puts the branch back
   * and moves the new doc to the Trash.
   */
  const moveToOwnPage = useCallback(
    async (index: number): Promise<{ moved: string; undo: () => void } | { refused: string }> => {
      const fresh = sectionsAsTyped();
      const i = fresh?.at(index) ?? null;
      const s = i === null ? undefined : fresh?.now.sections[i];
      if (!fresh || i === null || !s || !folder || !doc) return { refused: GONE };
      const path = newDocPath(folder.docs, doc.path, s.path.at(-1) ?? "");
      const name = (path.split("/").pop() ?? path).replace(/\.md$/i, "");
      const planned = ownPage(fresh.text, fresh.now, i, name);
      if ("refused" in planned) return planned;
      const made = await anur.call("doc:create", { path, body: planned.body });
      if (made.kind !== "created") return { refused: made.reason };
      setFolder(made.folder);
      // The doc as it is now, after the wait: the branch found again by its heading path.
      const now = sectionsAsTyped();
      const j = now?.now.sections.findIndex((x) => x.path.join("\u0000") === s.path.join("\u0000"));
      const edit = now && j !== undefined && j >= 0 ? ownPage(now.text, now.now, j, name) : null;
      if (!now || !edit || "refused" in edit) {
        void anur.call("file:trash", { path: made.path }).then((r) => {
          if (r.kind === "trashed") setFolder(r.folder);
        });
        return edit && "refused" in edit ? edit : { refused: GONE };
      }
      now.v.dispatch({ changes: edit.edit, userEvent: "input.map" });
      return {
        moved: made.path,
        undo: () => {
          undoOnPage();
          void anur.call("file:trash", { path: made.path }).then((r) => {
            if (r.kind === "trashed") setFolder(r.folder);
          });
        },
      };
    },
    [sectionsAsTyped, folder, doc, undoOnPage],
  );
  const redoOnPage = useCallback(() => {
    if (view.current) redoEdit(view.current);
  }, []);
  const undoNow = useRef(undoOnPage);
  const redoNow = useRef(redoOnPage);
  /** The open doc's threads and their tokens, for the status bar (4.10). */
  const [docThreads, setDocThreads] = useState<{
    count: number;
    tokens: number;
    running: boolean;
    /** An agent has answered here, so the tour can start. */
    answered: boolean;
    options: boolean;
  } | null>(null);
  const docPathNow = doc && sections ? doc.path : null;
  useEffect(() => {
    setDocThreads(null);
    if (!docPathNow) return;
    let current = true;
    const load = () => {
      void anur.call("thread:list", { path: docPathNow, text: docText() }).then((r) => {
        if (!current) return;
        const open = r.threads.filter((t) => !t.closed);
        setDocThreads({
          count: open.length,
          running: r.threads.some((t) => t.busy),
          answered: r.threads.some((t) =>
            t.items.some((i) => i.kind === "message" && i.role === "agent"),
          ),
          options: r.threads.some((t) => t.items.some((i) => i.kind === "options")),
          tokens: r.threads.reduce((sum, t) => sum + (t.tokens?.used ?? 0), 0),
        });
      });
    };
    load();
    const off = anur.on("thread:event", (e) => {
      if (e.kind === "thread" && e.path === docPathNow) load();
    });
    return () => {
      current = false;
      off();
    };
  }, [docPathNow, docText]);
  // A link's heading: once its doc is open and parsed, scroll to it.
  useEffect(() => {
    // Wait until the page shows that doc: until then, the sections are the old doc's.
    if (!pendingHeading || doc?.path !== pendingHeading.path || !sections) return;
    const want = headingKey(pendingHeading.heading);
    const index = sections.sections.findIndex((s) => headingKey(s.path.at(-1) ?? "") === want);
    setPendingHeading(null);
    if (index < 0) return;
    // The view asked for with the link wins: it is set by the placing below, after this runs.
    const asked = linkedAt.current?.path === doc.path ? linkedAt.current.view : null;
    if ((asked ?? centerNow.current) === "map") {
      pickOnMap(index);
      markedAt.current = Date.now();
      setShowBox({ path: doc.path, index, n: Date.now() });
    } else jumpTo(index);
  }, [pendingHeading, doc, sections, jumpTo, pickOnMap]);
  // Each doc reopens where it was left: its Page or Map and its section (per space, this device).
  // A link's heading or a search hit asks for a place of its own and wins.
  const placedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!doc || !sections || !folderPath || placedFor.current === doc.path) return;
    placedFor.current = doc.path;
    const linked = linkedAt.current?.path === doc.path ? linkedAt.current.view : null;
    linkedAt.current = null;
    if (linked) setCenterView(linked);
    if (pendingHeading?.path === doc.path || pendingLine?.path === doc.path) return;
    // A bookmark keeps the view it was clicked in; a box's is its own place too.
    const marked = bookmarkAt?.mark.path === doc.path ? bookmarkAt : null;
    const asked = marked?.view ?? linked;
    if (marked) {
      setCenterView(marked.view);
      if (marked.mark.box) return;
    }
    const place = loadPlace(window.localStorage, folderPath, doc.path);
    if (!place) {
      // Made on a blank page or map: it stays in the view it was made in.
      if (!asked) setCenterView(madeIn.current?.path === doc.path ? madeIn.current.view : docView);
      return;
    }
    const shownIn = asked ?? place.view;
    setCenterView(shownIn);
    // Left in this tab, or kept behind it: the page puts back its own scroll and cursor, so no
    // heading is jumped to.
    const returned =
      !marked &&
      shownIn === "page" &&
      (savedViews.current.has(viewKey) || keptBack.current === doc.path);
    backOnPage.current = returned && centerNow.current === "map";
    const index = sectionIndexOf(sections.sections, place.section);
    if (index < 0) return;
    setCursorSection(index);
    setOutlineAt(index);
    if (shownIn === "page" && !returned)
      requestAnimationFrame(() => {
        jumpTo(index);
      });
  }, [
    doc,
    sections,
    folderPath,
    pendingHeading,
    pendingLine,
    bookmarkAt,
    jumpTo,
    docView,
    viewKey,
  ]);
  /** The doc whose kept page is in front, if one is. */
  const frontDoc =
    doc && !holding && doc.path === selected && !isWebLink(selected) ? doc.path : null;
  if (doc && frontDoc) keptDocs.current.set(doc.path, doc);
  useEffect(() => {
    if (frontDoc) setDocsShown((r) => shownNow(r, frontDoc));
  }, [frontDoc]);
  useEffect(() => {
    setDocsShown([]);
  }, [openedIn]);
  // While a doc is held for a move, its page closes, as it did before docs were kept.
  const aliveDocPaths = aliveDocs(
    tabs,
    docsShown.filter((p) => keptDocs.current.has(p) && !(holding && p === selected)),
    frontDoc,
  );
  const aliveDocKey = aliveDocPaths.join("\n");
  useEffect(() => {
    const alive = aliveDocKey ? aliveDocKey.split("\n") : [];
    for (const kept of [keptDocs, keptSections, keptStatus, keptViewKeys, keptMaps, pageHooks])
      for (const path of [...kept.current.keys()])
        if (!alive.includes(path)) kept.current.delete(path);
    // Main watches these for changes made outside Anur, so a page behind follows its file.
    void anur.call("doc:kept", { paths: alive });
  }, [aliveDocKey]);
  // A kept doc's tab brought back: its page shows as it was, before the next paint, with its
  // sections, editor, save status and the view it was left in; nothing is read (doc-alive.ts).
  useLayoutEffect(() => {
    keptBack.current = null;
    const kept = selected ? keptDocs.current.get(selected) : undefined;
    if (!selected || !kept || !keptViews.current.has(selected)) return;
    if (renamedNow.current?.to === selected) return;
    keptBack.current = selected;
    setDoc(kept);
    setSections(keptSections.current.get(selected) ?? null);
    setDocError(null);
    setOpening(null);
    setSave(keptStatus.current.get(selected) ?? { status: null, detail: null });
    onView(keptViews.current.get(selected) ?? null);
    // Its view now, so its map isn't put away for a moment on the way: as placing it would.
    const linked = linkedAt.current?.path === selected ? linkedAt.current.view : null;
    const marked = bookmarkAt?.mark.path === selected ? bookmarkAt.view : null;
    const place = folderPath ? loadPlace(window.localStorage, folderPath, selected) : null;
    const view = marked ?? linked ?? place?.view;
    if (view) setCenterView(view);
  }, [selected, openedIn]);
  // A bookmark's doc is up: its box selected on the map, or at the top of the page.
  useEffect(() => {
    if (!bookmarkAt || !sections || doc?.path !== bookmarkAt.mark.path) return;
    const { mark, view: shownIn, n } = bookmarkAt;
    const box = mark.box;
    if (!box) {
      setBookmarkAt(null);
      return;
    }
    let current = true;
    void anur.call("map:read", { path: mark.path, text: docText() }).then(({ ids }) => {
      if (!current) return;
      setBookmarkAt(null);
      const index = boxIndex(box, sections.sections, ids);
      if (index < 0) {
        tell(`“${box.path.at(-1) ?? "That box"}” isn't in this doc any more.`);
        return;
      }
      pickOnMap(index);
      markedAt.current = Date.now();
      if (shownIn === "map") setShowBox({ path: mark.path, index, n });
      else
        requestAnimationFrame(() => {
          jumpTo(index);
        });
    });
    return () => {
      current = false;
    };
  }, [bookmarkAt, sections, doc, docText, pickOnMap, jumpTo, tell]);
  // A bookmarked box renamed: its bookmark takes the new name.
  useEffect(() => {
    if (!doc || !sections || !folderPath) return;
    const { path } = doc;
    let current = true;
    const t = window.setTimeout(() => {
      const raw = window.localStorage.getItem(bookmarksKey(folderPath));
      if (!parseBookmarks(raw).some((b) => b.path === path && b.box)) return;
      void anur.call("map:read", { path, text: docText() }).then(({ ids }) => {
        if (current)
          bookmarks.change(folderPath, (list) => refreshed(list, path, sections.sections, ids));
      });
    }, 1000);
    return () => {
      current = false;
      window.clearTimeout(t);
    };
  }, [doc, sections, folderPath, docText]);
  /** What a box's right-click menu adds on the Mac: its bookmark. */
  const boxMenuExtras = useCallback(
    (index: number, id: string | null): BoxMenuExtras | null => {
      const at = sections?.sections[index];
      if (!folderPath || !doc || !at) return null;
      const mark: Bookmark = { path: doc.path, box: index === 0 ? null : { id, path: at.path } };
      const label = bookmarks.has(folderPath, mark)
        ? "Remove bookmark"
        : index === 0
          ? "Bookmark this doc"
          : "Bookmark this box";
      return {
        items: [{ id: "bookmark", label, key: "CmdOrCtrl+D" }],
        pick: (picked) => {
          if (picked === "bookmark") bookmarks.toggle(folderPath, mark);
        },
      };
    },
    [folderPath, doc, sections],
  );
  useEffect(() => {
    if (!doc || !sections || !folderPath || placedFor.current !== doc.path) return;
    const section = sections.sections[outlineAt]?.path;
    if (section)
      savePlace(window.localStorage, folderPath, doc.path, { view: centerView, section });
  }, [doc, sections, folderPath, centerView, outlineAt]);
  // A search result's line: once its doc is on the page, select the match there.
  useEffect(() => {
    if (!pendingLine || doc?.path !== pendingLine.path || !sections) return;
    const v = view.current;
    setPendingLine(null);
    if (!v || pendingLine.line > v.state.doc.lines) return;
    const line = v.state.doc.line(pendingLine.line);
    const from = Math.min(line.to, line.from + pendingLine.column);
    const to = Math.min(line.to, from + pendingLine.length);
    v.dispatch({
      selection: { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: "center" }),
    });
    v.focus();
  }, [pendingLine, doc, sections]);
  const [widths, setWidths] = useState(() => loadWidths(window.localStorage));
  // Map first, the files panel starts closed so the map has the room; opened, it stays.
  const [open, setOpen] = useState(() => {
    const o = loadOpen(window.localStorage);
    return loadDocView(window.localStorage, folderPath) === "map" ? { ...o, left: false } : o;
  });
  const docReady = doc !== null && sections !== null;
  // Tips are for someone who hasn't had them all, or said "No more tips", on this Mac.
  useEffect(() => {
    if (!docReady || tourChecked.current) return;
    tourChecked.current = true;
    void anur.call("tour:status", {}).then((t) => {
      if (t.show) setTipsOn(true);
    });
  }, [docReady]);
  /** A tip is on screen, rather than waiting for what it points at. */
  const [tipShown, setTipShown] = useState(false);
  const endTour = useCallback(() => {
    setTipsOn(false);
    void anur.call("tour:done", {});
  }, []);
  /** The tip whose moment has come (layout/use-tips.ts). */
  const { tip: tipNow, gotIt: gotTip } = useTips({
    on: tipsOn,
    ready: docReady,
    ideas: docThreads?.options === true,
    answered: docThreads?.answered === true,
    pickedBox,
    onPage: centerView === "page",
    onAllSeen: endTour,
  });
  const tipStep = tipNow ? TOUR.findIndex((t) => t.id === tipNow) : null;
  /** The new map, until its first answer is in and the agent has named it. */
  const [naming, setNaming] = useState<
    readonly { path: string; prompt: string; thread: string; startedAs: string }[]
  >([]);
  // Every blank tab can start one, so several can be waiting.
  const namingNow = useRef(naming);
  namingNow.current = naming;
  // Its name lands once the turn is over: a file renamed mid-turn would take the agent's edits
  // to the old name. A name the person gave it meanwhile stays.
  const nameIt = useRef<(thread: string, title: string) => void>(() => undefined);
  nameIt.current = (thread, title) => {
    const waiting = naming.find((n) => n.thread === thread);
    if (!waiting || !folder || !fileActions) return;
    setNaming((all) => all.filter((n) => n.thread !== thread));
    const { path, prompt, startedAs } = waiting;
    if (!folder.docs.includes(path)) return;
    const others = folder.docs.filter((d) => d !== path);
    const to = newDocPath(others, null, mapName(prompt, { title }, startedAs));
    if (to === path) return;
    // It opens under its new name as it was: its thread, and the view.
    saveOpenThread(window.localStorage, to, thread);
    madeIn.current = { path: to, view: path === selected ? centerNow.current : "map" };
    void fileActions.move([{ from: path, to }]);
  };
  useEffect(() => {
    const timers = new Map<string, number>();
    const off = anur.on("thread:event", (e) => {
      if (e.kind !== "thread") return;
      const { id, title, busy } = e.thread;
      window.clearTimeout(timers.get(id));
      if (busy || !namingNow.current.some((n) => n.thread === id)) return;
      // A moment for the turn's last edit to land.
      timers.set(
        id,
        window.setTimeout(() => {
          nameIt.current(id, title);
        }, NAME_AFTER_MS),
      );
    });
    return () => {
      off();
      for (const t of timers.values()) window.clearTimeout(t);
    };
  }, []);
  // The question's map is up: its thread starts on the title, and shows.
  useEffect(() => {
    if (!askFirst || !sections || doc?.path !== askFirst.path) return;
    const root = sections.sections[0];
    if (!root) return;
    const { path, question, agent, options, template, notes, files } = askFirst;
    setAskFirst(null);
    void anur
      .call("thread:start", {
        path,
        text: docText(),
        section: { index: root.index, path: root.path },
        message: withTemplate(withNotes(question, notes, files.length), template),
        ...(files.length ? { files } : {}),
        agent,
        options: options.map((o) => ({ id: o.id, value: o.current })),
        // Starts as Settings says new chats start.
        ...(loadNewChatPrivacy(window.localStorage) === "private" ? { private: true } : {}),
      })
      .then((r) => {
        if (r.kind !== "started") {
          if (r.kind === "refused") tell(r.reason);
          return;
        }
        // A map of dropped notes alone is named by its file until the agent names it.
        const first = notes[0]?.name ?? files[0]?.split("/").at(-1) ?? "";
        const said = question || first.replace(/\.[^.]+$/, "");
        const next = { path, prompt: said, thread: r.thread.id, startedAs: r.thread.title };
        setNaming((all) => [...all, next]);
        window.dispatchEvent(
          new CustomEvent("anur:open-thread", { detail: { thread: r.thread.id } }),
        );
      });
  }, [askFirst, sections, doc, docText, tell]);
  /** Each panel floating over the page while hovered, when it isn't docked. */
  const leftPeek = usePeek(".left-sidebar.peek");
  const rightPeek = usePeek(".right-sidebar.peek");
  const peek = leftPeek.state;
  const { reset: resetLeftPeek } = leftPeek;
  const { reset: resetRightPeek } = rightPeek;
  const toggle = useCallback(
    (side: Side) => {
      if (side === "left") resetLeftPeek();
      else resetRightPeek();
      setOpen((o) => {
        const next = { ...o, [side]: !o[side] };
        saveOpen(window.localStorage, next);
        return next;
      });
    },
    [resetLeftPeek, resetRightPeek],
  );
  /**
   * A thread to open in Think, as "Keep discussing" on a preview asks. Held
   * here, so it reaches Think however the panel was showing when it came.
   */
  const [threadRequest, setThreadRequest] = useState<{
    thread: string;
    n: number;
    behind?: boolean;
  } | null>(null);
  useEffect(() => {
    const onThread = (e: Event) => {
      // `behind`: ⌘-clicked, so it opens in a tab behind the one in front.
      const { thread, behind } = (e as CustomEvent<{ thread: string; behind?: boolean }>).detail;
      setThreadRequest((r) => ({ thread, n: (r?.n ?? 0) + 1, ...(behind ? { behind } : {}) }));
      // A chat shows in the Claude tab, even with Style showing.
      setPanelFace("chat");
      setOpen((o) => {
        if (o.right) return o;
        const next = { ...o, right: true };
        saveOpen(window.localStorage, next);
        return next;
      });
    };
    window.addEventListener("anur:open-thread", onThread);
    // ⌘-click on a box: the panel opens on its chats.
    const onPanel = (e: Event) => {
      (e as CustomEvent<{ handled: boolean }>).detail.handled = true;
      setPanelFace("chat");
      setOpen((o) => {
        if (o.right) return o;
        const next = { ...o, right: true };
        saveOpen(window.localStorage, next);
        return next;
      });
    };
    window.addEventListener("anur:open-panel", onPanel);
    // Voice mode has its own bar on the map: the side panel closes as it starts, and stays the person's to open.
    // On the page it stays: the session's chat is read there as it goes.
    const onVoice = () => {
      if (centerNow.current !== "map") return;
      setOpen((o) => {
        if (!o.right) return o;
        const next = { ...o, right: false };
        saveOpen(window.localStorage, next);
        return next;
      });
    };
    window.addEventListener("anur:voice-on", onVoice);
    // From the map: show the page, then show the edit there once the page can scroll.
    const toPage = (e: Event) => {
      if (centerNow.current !== "map") return;
      setCenterView("page");
      const { thread } = (e as CustomEvent<{ thread: string }>).detail;
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent("anur:show-preview", { detail: { thread } }));
      }, 120);
    };
    window.addEventListener("anur:show-preview", toPage);
    // A place on the page asked for from the map, such as a conflict: the page, there.
    const pageAt = (e: Event) => {
      const { at } = (e as CustomEvent<{ at: number }>).detail;
      setCenterView("page");
      window.setTimeout(() => {
        const v = view.current;
        if (!v) return;
        v.dispatch({
          selection: { anchor: Math.min(at, v.state.doc.length) },
          scrollIntoView: true,
        });
        v.focus();
      }, 120);
    };
    window.addEventListener("anur:page-at", pageAt);
    return () => {
      window.removeEventListener("anur:open-thread", onThread);
      window.removeEventListener("anur:open-panel", onPanel);
      window.removeEventListener("anur:voice-on", onVoice);
      window.removeEventListener("anur:show-preview", toPage);
      window.removeEventListener("anur:page-at", pageAt);
    };
  }, []);
  // Who works in this folder, so an owner property shows names, not handles: read
  // again on every change, as this Mac's own note lands just after the folder opens.
  useEffect(() => {
    if (!folder) return;
    const load = () => {
      void anur.call("people:list", {}).then(
        (r) => {
          setPeople(r.people);
        },
        () => {
          setPeople([]);
        },
      );
    };
    load();
    return anur.on("people:changed", load);
  }, [folder]);
  // A new doc starts on its section again, and a file with no map on itself; with neither, the whole folder's.
  const docShown = doc?.path ?? null;
  const fileShown =
    selected && !doc && !isWebLink(selected) && (opensInTab(selected) || isDrawing(selected))
      ? selected
      : null;
  /** Whether the panel has a chat open in front, as it last said (`anur:chat-open`). */
  const chatOpen = useRef(false);
  useEffect(() => {
    const on = (e: Event) => {
      chatOpen.current = (e as CustomEvent<boolean>).detail;
    };
    window.addEventListener("anur:chat-open", on);
    return () => {
      window.removeEventListener("anur:chat-open", on);
    };
  }, []);
  useEffect(() => {
    // A space chat that has started stays as files change (Mock - Space Chat Across Tabs, B):
    // it belongs to no file. An ask box with nothing sent follows the file.
    if (staysOnSpace(scopeAt.current, chatOpen.current)) return;
    setScope("section");
  }, [docShown, fileShown]);
  /** The person has been to a file's chats from a space chat: they have a tab beside it. */
  const [fileTab, setFileTab] = useState(false);
  /** Read again: the space's open chat tabs changed outside its own panel. */
  const [spaceTabsRead, setSpaceTabsRead] = useState(0);
  useEffect(() => {
    const onScope = (e: Event) => {
      setScope((e as CustomEvent<{ scope: Scope }>).detail.scope);
    };
    window.addEventListener(SCOPE_EVENT, onScope);
    // A box's chats or a new chat asked for on the map: the file's chats, whatever showed.
    const toFile = () => {
      if (scopeAt.current !== "folder") return;
      setFileTab(true);
      setScope("section");
    };
    window.addEventListener("anur:open-panel", toFile);
    window.addEventListener("anur:map-new-thread", toFile);
    return () => {
      window.removeEventListener(SCOPE_EVENT, onScope);
      window.removeEventListener("anur:open-panel", toFile);
      window.removeEventListener("anur:map-new-thread", toFile);
    };
  }, []);
  const wholeFolder = !!folder && (scope === "folder" || !doc || !sections);
  /** The space's chats open as tabs, as its panel left them: they show beside a file's chats. */
  const spaceTabs = useMemo(
    () =>
      wholeFolder
        ? []
        : loadChatTabs(window.localStorage, FOLDER_DOC).tabs.flatMap((t) => (t ? [t] : [])),
    // Read as the panel leaves the space's chats, and when one of their tabs is closed here.
    [wholeFolder, spaceTabsRead, docShown],
  );
  useEffect(() => {
    if (!wholeFolder && spaceTabs.length === 0) setFileTab(false);
  }, [wholeFolder, spaceTabs]);
  const scopeBox = doc
    ? (sections?.sections[cursorSection] ?? sections?.sections[0] ?? null)
    : null;
  // A file with no map (a page, a picture, a drawing): its chats hang on the space's doc, each
  // recording the file it was started about, and the panel lists only that file's.
  const mapless = fileShown ?? (selected && isWebLink(selected) ? selected : null);
  const aboutFile = mapless && scope !== "folder" ? mapless : null;
  const folderText = useMemo(
    () => (folder ? folderDocText(folder.name, folder.docs, aboutFile) : ""),
    [folder, aboutFile],
  );
  // A chat started on a website's tab gets that tab in its group, so its agent can read and use it.
  const webTab = aboutFile && isWebLink(aboutFile) ? tabs.active : null;
  const handWebTab = useCallback(
    (thread: { id: string; title: string }) => {
      if (webTab)
        setTabs((t) => handToChat(t, webTab, { thread: thread.id, name: thread.title || "Agent" }));
    },
    [webTab],
  );
  const folderTree = useMemo(
    () => (folder ? buildSectionTree(folderText, { fileName: "Folder" }) : null),
    [folder, folderText],
  );
  const setWidth = (side: Side) => (width: number) => {
    setWidths((w) => {
      const next = { ...w, [side]: width };
      saveWidths(window.localStorage, next);
      return next;
    });
  };

  useEffect(() => {
    void anur.call("folder:current", {}).then(setFolder);
    const offInsert = anur.on("editor:insert", ({ id }) => {
      const v = view.current;
      if (!v || v.state.readOnly) return;
      v.focus();
      insertById(v, id);
    });
    const offFolder = anur.on("folder:changed", (f) => {
      setFolder((was) => keepSame(was, f));
    });
    // An agent in a terminal asked to show a doc (6.7, 6.9).
    // An anur:// link or a file from Finder opens in a tab of its own (2026-12-13).
    const offOpenDoc = anur.on("app:open-doc", ({ path, section, view, outside }) => {
      if (outside) setTabs((t) => openFromOutside(t, path));
      else openDocNow.current(path, false);
      if (view === "map") setCenterView("map");
      if (section) setPendingHeading({ path, heading: section });
    });
    // ⌘← and ⌘→ go back and forward when nothing is being typed in, as in Chrome.
    const onNavKey = (e: KeyboardEvent) => {
      if (!e.metaKey || e.altKey || e.shiftKey || e.ctrlKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      setTabs(e.key === "ArrowLeft" ? back : forward);
    };
    window.addEventListener("keydown", onNavKey);
    // ⌘1 to ⌘8 show that tab, ⌘9 the last, as in Chrome, even while typing.
    const onTabNumber = (e: KeyboardEvent) => {
      if (!modHeld(e) || e.altKey || e.shiftKey || !/^[1-9]$/.test(e.key)) return;
      e.preventDefault();
      setTabs((t) => goTo(t, Number(e.key)));
    };
    window.addEventListener("keydown", onTabNumber);
    const offCommand = anur.on("app:command", ({ command }) => {
      if (command === "tab-new") addTabNow.current();
      else if (command === "tab-close") setTabs((t) => (t.active ? close(t, t.active) : t));
      else if (command === "tab-reopen") setTabs(reopen);
      else if (command === "back") setTabs(back);
      else if (command === "forward") setTabs(forward);
      else if (command === "report-bug") setReporting(true);
      else if (command.startsWith("map-"))
        window.dispatchEvent(new CustomEvent("anur:map-key", { detail: command }));
      else if (command === "updates") setSettings("general");
      // The map when it's shown, else the whole doc.
      else if (command === "print") {
        const title = document.title || "Anur";
        const asked =
          centerNow.current === "map"
            ? printNow({ kind: "map" }, title)
            : view.current
              ? printNow({ kind: "page", text: view.current.state.doc.toString() }, title)
              : null;
        void asked?.then((why) => {
          if (why) tell(why);
        });
      } else setTabs((t) => cycle(t, command === "tab-next" ? 1 : -1));
    });
    return () => {
      window.removeEventListener("keydown", onNavKey);
      window.removeEventListener("keydown", onTabNumber);
      offInsert();
      offFolder();
      offOpenDoc();
      offCommand();
    };
  }, []);

  const openFolder = useCallback(() => {
    void anur.call("folder:choose", {}).then((r) => {
      if (r.kind === "opened") setFolder(r.folder);
    });
  }, []);
  const newFolder = useCallback(() => {
    void anur.call("folder:new", {}).then((r) => {
      if (r.kind === "opened") setFolder(r.folder);
    });
  }, []);
  /** Bumped by "New doc" on an empty folder's page: the files panel starts a new doc. */
  const [makeDoc, setMakeDoc] = useState(0);
  const firstDoc = useCallback(() => {
    setOpen((o) => {
      if (o.left) return o;
      const next = { ...o, left: true };
      saveOpen(window.localStorage, next);
      return next;
    });
    setMakeDoc((n) => n + 1);
  }, []);

  /** Goes to a match in the view showing: the first from the selected section, or the next or previous. */
  const foundAt = useRef(-1);
  const runFind = (query: string, go: "start" | 1 | -1) => {
    if (!doc || !sections) return;
    if (centerNow.current === "map") {
      const hits = mapMatches(sections, docText(), query);
      const at = stepHit(hits, foundAt.current, go, cursorSection);
      foundAt.current = at;
      setFound({ count: hits.length, at });
      const hit = hits[at];
      if (hit) {
        pickOnMap(hit.index);
        setShowBox({ path: doc.path, index: hit.index, n: Date.now() });
      }
    } else if (view.current) {
      const r = findOnPage(view.current, query, go);
      foundAt.current = r.at;
      setFound(r);
    }
  };
  const findingNow = useRef(finding);
  findingNow.current = finding;
  const stepFindNow = useRef<(dir: 1 | -1) => void>(() => undefined);
  stepFindNow.current = (dir) => {
    if (finding?.query) runFind(finding.query, dir);
  };
  // A new word, or the other view: from the selected section again.
  useEffect(() => {
    if (!finding) return;
    foundAt.current = -1;
    if (finding.query) runFind(finding.query, "start");
    else {
      setFound({ count: 0, at: -1 });
      endFind(view.current);
    }
  }, [finding?.query, centerView, doc?.path, sections === null]);
  const closeFind = () => {
    setFinding(null);
    setFound({ count: 0, at: -1 });
    endFind(view.current);
    if (centerNow.current !== "map") view.current?.focus();
  };
  /** The map's matches, ringed, tagged or faded there. */
  const mapFind = useMemo(() => {
    if (!finding?.query || centerView !== "map" || !sections) return null;
    const hits = mapMatches(sections, docText(), finding.query);
    return {
      query: finding.query,
      hits: new Map(hits.map((h) => [h.index, h.kind] as const)),
      current: hits[found.at]?.index ?? null,
    };
  }, [finding?.query, centerView, sections, found.at, docText]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The page takes ⌘K first when text is selected, to make a link.
      if (e.defaultPrevented) return;
      // ⌘Z anywhere that has no undo of its own, such as just after Add in Think:
      // the doc's undo, which holds that Add. Text fields and the map keep theirs.
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "z") {
        const el = e.target instanceof Element ? e.target : null;
        if (!el?.closest("input, textarea, select, [contenteditable], .map")) {
          e.preventDefault();
          if (e.shiftKey) redoNow.current();
          else undoNow.current();
          return;
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        setSettings((s) => (s ? null : "general"));
      }
      // ⌘F: find in this doc, starting from the words selected on the page.
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        const sel = view.current?.state.selection.main;
        const picked =
          sel && !sel.empty && centerNow.current !== "map"
            ? (view.current?.state.sliceDoc(sel.from, sel.to) ?? "")
            : "";
        setFinding((f) => ({
          query: picked && !picked.includes("\n") ? picked : (f?.query ?? ""),
          asked: (f?.asked ?? 0) + 1,
        }));
        return;
      }
      // ⌘G and ⇧⌘G step through the matches, as in Safari and Chrome.
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        e.key.toLowerCase() === "g" &&
        findingNow.current
      ) {
        e.preventDefault();
        stepFindNow.current(e.shiftKey ? -1 : 1);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setPaletteOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        newDocNow.current("");
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
      // ⌘\ hides or shows the files panel, ⌥⌘\ the section panel.
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.code === "Backslash") {
        e.preventDefault();
        if (e.altKey) toggleRightNow.current();
        else pressFilesNow.current();
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setCenterView((v) => (v === "map" ? "page" : "map"));
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setSource((s) => !s);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [toggle]);

  /** A tab, as the question keeps its state by. */
  const blankKey = `${folderPath ?? ""}|${tabs.active ?? ""}`;
  /** Tabs where Map it myself was pressed: the empty map, ready for its name. */
  const [byHand, setByHand] = useState<ReadonlySet<string>>(new Set());
  /** A blank tab whose panel was asked for, by the rail or Ask about the whole space. */
  const [panelAt, setPanelAt] = useState<string | null>(null);
  // Every blank tab asks, with no panel beside it unless asked for.
  const webConnect = useWebConnect();
  // On the web with no agent through Anur Connect yet, a new blank map at once (Harshit, 2026-12-16).
  const asking =
    folder?.mode === "writable" && !selected && !opening && !byHand.has(blankKey) && !webConnect;
  const rightOpen = asking ? panelAt === blankKey : open.right;
  const toggleRight = () => {
    if (!asking) {
      toggle("right");
      return;
    }
    resetRightPeek();
    setPanelAt((at) => (at === blankKey ? null : blankKey));
  };
  toggleRightNow.current = toggleRight;
  // A plugin's panel shows where the files were (Mock - Plugin Panel on the Left, B).
  const panels = usePluginPanels(folder?.path ?? null);
  // Plugins speak in the voice picked here: main is told it once, then on each pick.
  useEffect(() => {
    void anur.call("voice:picked", { voice: loadVoice() });
  }, []);
  const [leftFace, setLeftFace] = useState<string | null>(null);
  const sidePanel = (open.left && panels.find((p) => p.plugin === leftFace)) || null;
  /** Files, or ⌘\: over a plugin's panel the files come back; else the panel hides or shows. */
  const pressFiles = () => {
    if (!sidePanel) toggle("left");
    setLeftFace(null);
  };
  pressFilesNow.current = pressFiles;
  /** A panel's icon: its panel shows; pressed again while it shows, the left panel hides. */
  const pressPanel = (plugin: string) => {
    if (sidePanel?.plugin === plugin) {
      toggle("left");
      return;
    }
    setLeftFace(plugin);
    if (!open.left) toggle("left");
  };
  const askSpace = () => {
    if (asking) setPanelAt(blankKey);
    ask();
  };
  const addTab = () => {
    const from = `blank:${blankKey}`;
    const draft = loadDraft(window.localStorage, from);
    const hand = byHand.has(blankKey);
    if (tabs.active || selected || (!hand && !draft)) {
      setTabs((t) => newTab(t));
      return;
    }
    // The space's first screen has no tab: what's on it gets one, to come back to.
    const kept = newTab(tabs);
    const to = `${folderPath ?? ""}|${kept.active ?? ""}`;
    saveDraft(window.localStorage, `blank:${to}`, draft);
    saveDraft(window.localStorage, from, "");
    if (hand) setByHand((all) => new Set([...[...all].filter((k) => k !== blankKey), to]));
    setTabs(newTab(kept));
  };
  addTabNow.current = addTab;
  const mapByHand = (template: MapTemplate | null) => {
    setPanelAt(null);
    welcomeDone(window.localStorage);
    setWelcome(false);
    // A template, by hand: its boxes, under its name, with no agent asked.
    if (template && folder?.mode === "writable") {
      void anur
        .call("doc:create", {
          path: newDocPath(folder.docs, null, template.label),
          body: templateBody(template),
        })
        .then((r) => {
          if (r.kind !== "created") {
            tell(r.reason);
            return;
          }
          setFolder(r.folder);
          madeIn.current = { path: r.path, view: "map" };
          setCenterView("map");
          openDoc(r.path, false);
        });
      return;
    }
    setByHand((all) => new Set([...all, blankKey]));
    setCenterView("map");
  };
  useEffect(() => {
    // With every tab closed again, the space asks again.
    if (!selected) return;
    const none = `${folderPath ?? ""}|`;
    setByHand((all) => (all.has(none) ? new Set([...all].filter((k) => k !== none)) : all));
  }, [selected, folderPath]);
  useEffect(() => {
    // A doc opened, the new map's included: the welcome is over.
    if (
      !welcome ||
      !selected ||
      selected === SYSTEM_TAB ||
      isSpaceView(selected) ||
      taskIdOf(selected)
    )
      return;
    welcomeDone(window.localStorage);
    setWelcome(false);
  }, [welcome, selected]);
  /**
   * The kept docs' pages and maps (layout/doc-alive.ts), each mounted while it's kept and
   * hidden unless in front. One behind stands down: its page writes nothing and answers
   * nothing meant for the open doc, and its map sits under a hidden <Activity>, which
   * takes away its keys, listeners and focus.
   */
  const keptLayer = (
    <div className="doc-tabs">
      {aliveDocPaths.map((path) => {
        const front = path === frontDoc;
        const kept = front && doc ? doc : keptDocs.current.get(path);
        if (!kept) return null;
        const hooks = hooksFor(path);
        if (front) keptViewKeys.current.set(path, viewKey);
        let map: ReactNode = null;
        if (front && centerView === "map" && sections) {
          // A fresh map for each doc in each tab: its own framing, positions and history,
          // so two tabs on one doc don't pan and zoom together.
          const key = `${tabs.active ?? ""}|${mapKeyOf(path)}`;
          const props: ComponentProps<typeof MapView> = {
            docPath: path,
            placeKey: viewKey,
            tree: sections,
            docText,
            selected: cursorSection,
            onSelect: pickOnMap,
            onAddSection: addSection,
            onDelete: deleteSection,
            onRename: renameSection,
            onMoveSection: moveSection,
            onMoveUnder: moveSectionUnder,
            onCopyBranch: copySection,
            onPasteBranch: pasteSection,
            onOwnPage: moveToOwnPage,
            page: pageView,
            onOpenLink: openLinkInSection,
            notify: tell,
            onUndo: undoOnPage,
            onRedo: redoOnPage,
            writable: folder?.mode === "writable" && kept.mode === "editable",
            docs: folder?.docs ?? [],
            childOnOpen: childFor === path,
            onMenu: () => {
              showMore();
            },
            boxMenuExtras,
            find: mapFind,
            show: showBox?.path === path ? showBox : null,
          };
          keptMaps.current.set(path, { key, props });
          map = <MapView key={key} {...props} />;
        } else if (front) {
          keptMaps.current.delete(path);
          // While its sections are read: an empty map, so the page doesn't show through.
          if (centerView === "map") map = <div className="map" aria-hidden="true" />;
        } else {
          // As it was when it went behind: the same props, so it isn't drawn again.
          const was = keptMaps.current.get(path);
          if (was) map = <MapView key={was.key} {...was.props} shown={false} />;
        }
        return (
          <div key={path} className={front ? "doc-tab front" : "doc-tab"}>
            <Page
              doc={kept}
              docs={folder?.docs ?? []}
              source={source}
              lines={lines}
              onSections={hooks.onSections}
              onCursor={hooks.onCursor}
              onTitle={onTitle}
              onView={hooks.onView}
              onSaveStatus={hooks.onSaveStatus}
              onOpenLink={openLink}
              viewKey={keptViewKeys.current.get(path) ?? `|${path}`}
              savedView={front ? savedViews.current.get(viewKey) : undefined}
              onLeave={leaveView}
              shown={front}
            />
            <Activity mode={front ? "visible" : "hidden"}>{map}</Activity>
          </div>
        );
      })}
    </div>
  );
  return (
    <div
      // Panel shut: the page or map runs to the window's edge under the rail's icons, which float.
      className={`shell${folder && !rightOpen ? " rail-floats" : ""}`}
      style={{
        // No space open: no files or Think to show, so neither panel takes room.
        gridTemplateColumns: `48px ${String(open.left && folder ? widths.left : 0)}px minmax(0, 1fr) ${String(rightOpen && folder ? widths.right - RAIL : 0)}px ${folder ? `${String(RAIL)}px` : "0"}`,
        // The status capsule sits at the page's bottom right, clear of the right panel.
        ["--status-right" as string]: `${String(rightOpen && folder ? widths.right : folder ? RAIL : 0)}px`,
      }}
    >
      <TabBar
        tabs={tabs}
        onChange={setTabs}
        onSelectTab={(id) => {
          setTabs((t) => select(t, id));
          setReveal((n) => n + 1);
        }}
        onNewTab={addTab}
        onNewUrl={() => {
          setTabs((t) => newTab(t, WEB_NEW));
        }}
        onListTabs={listTabs}
        view={
          selected === SYSTEM_TAB
            ? "map"
            : asking
              ? null
              : (doc && sections) || (!selected && folder?.mode === "writable")
                ? centerView
                : null
        }
        mapOnly={selected === SYSTEM_TAB}
        space={folder !== null}
        onView={setCenterView}
        onAsk={folder ? askSpace : null}
      />
      <Ribbon
        files={folder !== null}
        filesOpen={open.left && !sidePanel}
        filesPeek={peek === "on" && !open.left}
        onFiles={pressFiles}
        panels={panels}
        panel={sidePanel?.plugin ?? null}
        onPanel={pressPanel}
        onFilesHover={leftPeek.onHover}
        searchOpen={paletteOpen}
        onSearch={() => {
          setPaletteOpen((o) => !o);
        }}
        onSettings={() => {
          setSettings("general");
        }}
        onAgents={() => {
          setSettings("agent");
        }}
        onPlugins={() => {
          setSettings("community");
        }}
        onReport={() => {
          // Through main, which takes the window's screenshot before the dialog draws.
          void anur.call("report:open", {});
        }}
        view={isSpaceView(selected) ? selected : null}
        openTasks={openTasks}
        onView={openSpaceView}
      />
      <LeftSidebar
        folder={shown}
        onNewSpace={newFolder}
        opening={spaceOpening !== null}
        onOpenFolder={openFolder}
        system={
          engineeringOn
            ? {
                open: selected === SYSTEM_TAB,
                onOpen: openSystem,
                repos: repoDirs,
                tasks: recentTasks.map((r) => ({
                  id: r.id,
                  title: taskTitle(r),
                  open: taskIdOf(selected) === r.id,
                })),
                onTask: (id) => {
                  setTabs((t) => openInTab(t, taskTab(id), false));
                },
              }
            : null
        }
        selected={selected}
        onSelect={openDoc}
        hidden={!(open.left || peek !== "off") || !folder || sidePanel !== null}
        peek={
          !open.left && peek !== "off"
            ? {
                width: widths.left,
                leaving: peek === "leaving",
                onHover: leftPeek.onHover,
                onHold: leftPeek.onHold,
              }
            : null
        }
        reveal={reveal}
        actions={fileActions}
        notice={fileNotice}
        makeDoc={makeDoc}
        // The map shows the sections itself: the outline is for the page.
        outline={
          centerView === "map" ? null : (
            <OutlinePanel
              sections={sections}
              current={outlineAt}
              onJump={jumpTo}
              docKey={selected ?? ""}
            />
          )
        }
      />
      {folder && sidePanel ? <PluginPanel panel={sidePanel} /> : null}
      <Center
        folder={shown}
        selected={selected}
        preview={
          centerView === "page" && doc && doc.path === selected && doc.mode !== "plain-text"
            ? {
                source,
                onToggle: () => {
                  setSource((s) => !s);
                },
                lines,
                onLines: toggleLines,
                // Headings / Nested only changes levels 4 to 6: shown on a doc that has one.
                deep: Boolean(sections?.sections.some((s) => s.level >= 4)),
              }
            : null
        }
        webShowing={webShowing}
        docs={keptLayer}
        docShowing={frontDoc !== null}
        web={
          // Each web tab's page stays mounted while it's kept, hidden unless in front: never
          // moved in the DOM, since a moved webview reloads (web-alive.ts orders them by tab).
          <div className={webShowing ? "web-tabs showing" : "web-tabs"}>
            {aliveWeb.map((w) => (
              <div
                key={`${w.tab}|${w.url}`}
                className={
                  webShowing && w.tab === tabs.active
                    ? "web-tab front"
                    : waking.includes(webContentsOf[`${w.tab}|${w.url}`] ?? -1)
                      ? "web-tab waking"
                      : "web-tab"
                }
              >
                <BrowserView
                  url={w.url}
                  onContents={(id) => {
                    setWebContentsOf((m) =>
                      m[`${w.tab}|${w.url}`] === id ? m : { ...m, [`${w.tab}|${w.url}`]: id },
                    );
                  }}
                />
              </div>
            ))}
          </div>
        }
        page={
          // Only the doc the tab shows: after a rename the old one mustn't mount for a moment.
          selected === SYSTEM_TAB ? (
            <SystemView folder={folderPath} />
          ) : selected === CHATS_TAB ? (
            <ChatsView writable={folder?.mode === "writable"} />
          ) : selected === MY_TASKS_TAB ? (
            <MyTasksView />
          ) : selected === DECISIONS_TAB ? (
            <DecisionsView />
          ) : taskIdOf(selected) ? (
            <TaskView id={taskIdOf(selected) ?? ""} onSystem={openSystem} />
          ) : selected && isWebLink(selected) ? null : selected === WEB_NEW ? (
            <BrowserView
              url={null}
              onGo={(url) => {
                setTabs((t) => replaceCurrent(t, url));
              }}
            />
          ) : selected && isViewable(selected) ? (
            <KeepsScroll
              key={`${tabs.active ?? ""}|${selected}`}
              placeKey={`${tabs.active ?? ""}|${selected}`}
              path={selected}
            >
              <ImageView path={selected} />
            </KeepsScroll>
          ) : selected && isWebPage(selected) ? (
            <WebPageView
              key={`${tabs.active ?? ""}|${selected}`}
              path={selected}
              placeKey={`${tabs.active ?? ""}|${selected}`}
            />
          ) : selected && isDrawing(selected) ? (
            <DrawingView
              key={`${tabs.active ?? ""}|${selected}`}
              path={selected}
              placeKey={`${tabs.active ?? ""}|${selected}`}
            />
          ) : null
        }
        map={
          // A drawing has no sections: it shows as itself on Map too.
          selected && isDrawing(selected) ? null : centerView === "map" &&
            selected &&
            /\.md$/i.test(selected) ? (
            // While a doc's sections are read, or the doc is moved or renamed, an
            // empty map, so neither the page nor "Pick a doc" shows through.
            <div className="map" aria-hidden="true" />
          ) : asking ? (
            <FirstQuestion
              key={blankKey}
              draftKey={`blank:${blankKey}`}
              first={welcome}
              teamTemplates={teamTemplates}
              onByHand={mapByHand}
              onAsk={askQuestion}
            />
          ) : !selected && folder?.mode === "writable" && !opening ? (
            // A new tab is blank in the view the person is in.
            centerView === "map" ? (
              <BlankMap onName={nameMap} />
            ) : (
              <BlankPage onName={(name) => nameMap(name, false, "page")} />
            )
          ) : null
        }
        opening={opening}
        docNote={doc?.note ?? null}
        docError={docError ?? save.detail}
        spaceNotice={spaceNotice}
        overlay={
          finding && doc && doc.path === selected ? (
            <FindBar
              query={finding.query}
              count={found.count}
              at={found.at}
              asked={finding.asked}
              onQuery={(query) => {
                setFinding((f) => (f ? { ...f, query } : f));
              }}
              onStep={(dir) => {
                if (finding.query) runFind(finding.query, dir);
              }}
              onClose={closeFind}
            />
          ) : null
        }
        foot={
          // Voice mode on the page, for a doc that has a map: the map has its own bar.
          centerView === "page" &&
          doc &&
          !holding &&
          doc.path === selected &&
          sections &&
          !wholeFolder &&
          folder?.mode === "writable" &&
          doc.mode === "editable" ? (
            <PageVoice
              key={`${tabs.active ?? ""}|${doc.path}`}
              docPath={doc.path}
              docText={docText}
              first={sections.sections[0] ?? null}
              cantHear={tell}
            />
          ) : null
        }
        spaceOpening={spaceOpening}
        openOnMap={docView === "map"}
        onOpenFolder={openFolder}
        onNewFolder={newFolder}
        onFirstDoc={firstDoc}
        onCrumb={showFolder}
        onCopyLink={copySectionLink}
        onMore={() => {
          showMore();
        }}
        onPathMenu={() => {
          showMore(true);
        }}
        onBack={
          canGoBack(tabs)
            ? (how) => {
                setTabs((t) => (how === "no" ? back(t) : stepInNewTab(t, -1, how === "front")));
              }
            : null
        }
        onForward={
          canGoForward(tabs)
            ? (how) => {
                setTabs((t) => (how === "no" ? forward(t) : stepInNewTab(t, 1, how === "front")));
              }
            : null
        }
      />
      {/* Before the panel, so it hears which agent Think shows from the start. */}
      {folder ? (
        <RightRail
          open={rightOpen}
          peek={rightPeek.state === "on" && !rightOpen}
          onToggle={toggleRight}
          onHover={rightPeek.onHover}
          faces={styleShown && doc && sections && selected !== SYSTEM_TAB ? ["style", "view"] : []}
        />
      ) : null}
      <RightSidebar
        hidden={!(rightOpen || rightPeek.state !== "off") || !folder}
        peek={
          !rightOpen && rightPeek.state !== "off"
            ? {
                width: widths.right,
                leaving: rightPeek.state === "leaving",
                onHover: rightPeek.onHover,
                onHold: rightPeek.onHold,
              }
            : null
        }
        think={
          selected === SYSTEM_TAB ? (
            // The system's map fills this with recent tasks, a line's calls and its repos.
            <div id="system-panel" className="system-panel" />
          ) : (
            <>
              {styleShown && doc && sections && panelFace !== "chat" ? (
                <div
                  id={panelSlot(panelFace)}
                  className="panel-face"
                  role="region"
                  aria-label={panelFace === "style" ? "Style" : "View"}
                />
              ) : null}
              <Think
                key={wholeFolder ? "folder" : "doc"}
                beside={
                  wholeFolder
                    ? {
                        space: null,
                        file:
                          scope === "folder" && doc && sections
                            ? {
                                path: doc.path,
                                shown: fileTab,
                                open: () => {
                                  setFileTab(true);
                                  setScope("section");
                                },
                              }
                            : null,
                      }
                    : {
                        file: null,
                        space:
                          spaceTabs.length > 0
                            ? {
                                ids: spaceTabs,
                                text: () => folderText,
                                open: (id) => {
                                  const tabs = loadChatTabs(window.localStorage, FOLDER_DOC);
                                  saveChatTabs(
                                    window.localStorage,
                                    FOLDER_DOC,
                                    chatTabOpen(tabs, id),
                                  );
                                  setScope("folder");
                                },
                                close: (id) => {
                                  const tabs = loadChatTabs(window.localStorage, FOLDER_DOC);
                                  saveChatTabs(
                                    window.localStorage,
                                    FOLDER_DOC,
                                    chatTabForget(tabs, id),
                                  );
                                  setSpaceTabsRead((n) => n + 1);
                                },
                              }
                            : null,
                      }
                }
                alwaysPrivate={!!selected && isWebLink(selected)}
                about={wholeFolder ? aboutFile : null}
                onStarted={wholeFolder ? handWebTab : undefined}
                space={folder?.path ?? ""}
                docPath={wholeFolder ? FOLDER_DOC : doc && sections ? doc.path : null}
                docText={wholeFolder ? () => folderText : docText}
                tree={wholeFolder ? folderTree : sections}
                section={
                  wholeFolder
                    ? (folderTree?.sections[0] ?? null)
                    : scope === "doc"
                      ? (sections?.sections[0] ?? null)
                      : scopeBox
                }
                writable={folder?.mode === "writable" && (wholeFolder || doc?.mode === "editable")}
                request={threadRequest}
                onJump={wholeFolder ? jumpTo : showSection}
                page={wholeFolder ? () => null : pageView}
                noun={wholeFolder ? "space" : scope === "doc" ? "doc" : "section"}
                view={centerView}
                scope={
                  folder
                    ? {
                        // A file with no map is asked about as itself until the whole space is picked.
                        value: scope === "folder" || (wholeFolder && !mapless) ? "folder" : scope,
                        folderName: folder.name,
                        docName:
                          doc && sections
                            ? (doc.path.split("/").pop() ?? doc.path).replace(/\.md$/i, "")
                            : null,
                        fileName: mapless
                          ? isWebLink(mapless)
                            ? webTitle(mapless)
                            : (mapless.split("/").pop() ?? mapless)
                          : null,
                        fileNoun: mapless && isWebLink(mapless) ? "page" : "file",
                        box: scopeBox,
                        onChange: setScope,
                      }
                    : null
                }
              />
            </>
          )
        }
      />
      <StatusBar
        folder={shown}
        docMode={doc?.mode ?? null}
        saveStatus={doc ? save.status : null}
        saveDetail={doc ? save.detail : null}
        onMap={!!doc && !!sections && centerView === "map" && selected !== SYSTEM_TAB}
      />
      {/* Collapsed, the files slide out on a hover over the left bar or the window's edge. */}
      {folder && !open.left ? (
        <div
          className="peek-edge"
          aria-hidden="true"
          onMouseEnter={() => {
            leftPeek.onHover(true);
          }}
          onMouseLeave={() => {
            leftPeek.onHover(false);
          }}
        />
      ) : null}
      {/* No space open, no panels are drawn (their columns are 0), so neither are their dividers. */}
      {folder && (open.left || peek === "on") ? (
        <Resizer
          side="left"
          width={widths.left}
          offset={48 + widths.left}
          onChange={setWidth("left")}
          peek={open.left ? null : leftPeek}
        />
      ) : null}
      {folder && (rightOpen || rightPeek.state === "on") ? (
        <Resizer
          side="right"
          width={widths.right}
          offset={widths.right}
          onChange={setWidth("right")}
          peek={rightOpen ? null : rightPeek}
        />
      ) : null}
      {reporting ? (
        <ReportBug
          docPath={doc?.path ?? null}
          docText={docText}
          onClose={() => {
            setReporting(false);
          }}
        />
      ) : null}
      {tipStep !== null && tipStep >= 0 && !settings && !paletteOpen ? (
        <Tour
          // One tip, then another: each starts afresh.
          key={tipStep}
          step={tipStep}
          // A new map waits for its name too: naming draws it again.
          running={(docThreads?.running ?? false) || naming.some((n) => n.path === selected)}
          onGotIt={gotTip}
          onShown={setTipShown}
          onEnd={endTour}
        />
      ) : null}
      {/* The offer cards wait while a tip shows. */}
      {tipShown || (asking && welcome) ? null : <Offers />}
      <CommandPalette
        open={paletteOpen}
        onClose={() => {
          setPaletteOpen(false);
        }}
        folder={shown}
        onOpen={openDoc}
        recent={recentDocs}
        onOpenLine={openLine}
        onNewDoc={folder?.mode === "writable" ? newDoc : null}
        onNewDrawing={
          doc && centerView === "page" && folder?.mode === "writable"
            ? () => {
                const v = view.current;
                if (!v || v.state.readOnly) return;
                v.focus();
                insertById(v, "drawing");
              }
            : null
        }
        onSwitchView={
          doc && sections
            ? () => {
                setCenterView((v) => (v === "map" ? "page" : "map"));
              }
            : null
        }
        onThread={
          doc && sections
            ? () => {
                thinkOn(null);
              }
            : null
        }
        onAsk={folder ? askSpace : null}
        onSystem={engineeringOn ? openSystem : null}
      />
      {settings ? (
        <Settings
          section={settings}
          onSection={setSettings}
          onClose={closeSettings}
          folder={folder}
          onOpenFolder={openFolder}
          {...(webSettings ? { web: webSettings } : {})}
        />
      ) : null}
      {connect ? <ConnectWindow onClose={closeConnect} /> : null}
    </div>
  );
}
