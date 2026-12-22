import { useWebConnect } from "../web-host.ts";
import { usePlanSays } from "../layout/task-run.ts";
import { DevVersionItem, UpdatePill, WhatsNewItem } from "./UpdatePill.tsx";
import { SAVE_RETRY_EVENT } from "../editor/autosave.ts";
import { isWebLink } from "../layout/web-link.ts";
import { WEB_NEW } from "../layout/tabs.ts";
import { revealRow } from "../layout/reveal-row.ts";
import { outlineFolds, outlineRows } from "../layout/outline-fold.ts";
import { useLeftDivider } from "./left-divider.tsx";
import { Bookmarks } from "./Bookmarks.tsx";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { crumbs } from "../layout/path-row.ts";
import type { SectionTree } from "@anur/core";
import type { AgentRow, AgentStatus, FolderState } from "../../../shared/ipc-contract.ts";
import { AGENTS, type AgentId } from "../../../shared/agents.ts";
import { anur } from "../bridge.ts";
import { AGENT_SHORT, AgentMark } from "./AgentMark.tsx";
import { setPanelFace, usePanelFace, type PanelFace } from "../layout/panel-face.ts";
import { FileTree, type FileActions, type MakeRequest } from "./FileTree.tsx";
import { PanelIcon } from "./PluginPanel.tsx";
import { PluginStatusItem, usePluginStatuses } from "./PluginUI.tsx";
import { SpaceSwitcher } from "./Spaces.tsx";
import { SpacesStart } from "./SpacesStart.tsx";
import { SpaceOpening } from "./SpaceOpening.tsx";
import { NoticeBar } from "./NoticeBar.tsx";
import { openConnect } from "./ConnectWindow.tsx";
import { SORTS, type Sort } from "../layout/file-tree.ts";
import {
  BackIcon,
  BugIcon,
  CollapseAllIcon,
  FolderIcon,
  ForwardIcon,
  LinkIcon,
  MoreIcon,
  NewDocIcon,
  NewFolderIcon,
  SortIcon,
  StyleIcon,
  ViewIcon,
  AgentsIcon,
  PluginsIcon,
  SystemIcon,
  ChatsIcon,
  TasksIcon,
  DecisionsIcon,
  SearchIcon,
  SettingsIcon,
} from "./Icons.tsx";
import { SYSTEM_TAB } from "../layout/system-levels.ts";
import {
  CHATS_TAB,
  DECISIONS_TAB,
  MY_TASKS_TAB,
  SPACE_VIEW_TITLES,
  isSpaceView,
  type SpaceView,
} from "../layout/space-views.ts";
import type { SaveStatus } from "../editor/autosave.ts";
import { cloudSummary } from "./cloud-notice.ts";
import { keyLabel, modHeld } from "../keys.ts";

/**
 * The seven regions, fixed from day 1 (FR10). Plugins and later groups add
 * to them, never new ones. Each is empty until the group that fills it.
 */

/** 1. Ribbon: Files, Search, Agents, Plugins, Settings. */
/** Where a click on Back or Forward goes: this tab, or a new one behind it or in front (as Chrome). */
export type NewTab = "no" | "behind" | "front";
const newTabOf = (e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }): NewTab =>
  !modHeld(e) ? "no" : e.shiftKey ? "front" : "behind";

export function Ribbon({
  files,
  filesOpen,
  filesPeek = false,
  onFiles,
  onFilesHover,
  searchOpen,
  onSearch,
  onSettings,
  onAgents,
  onPlugins,
  onReport,
  view = null,
  openTasks = 0,
  onView,
  panels = [],
  panel = null,
  onPanel,
}: {
  /** A space is open, so there are files to show. */
  files: boolean;
  /** Docked: the files panel stays open beside the page. */
  filesOpen: boolean;
  /** Undocked, the files panel floating over the page while hovered. */
  filesPeek?: boolean;
  onFiles: () => void;
  /** Anywhere on the rail: the files float over the page while the pointer is there. */
  onFilesHover?: (over: boolean) => void;
  searchOpen: boolean;
  onSearch: () => void;
  onSettings: () => void;
  /** Opens Settings at Agents. */
  onAgents: () => void;
  onPlugins: () => void;
  /** Opens Report a Bug, as Help's menu item does. */
  onReport: () => void;
  /** The space view the open tab shows, if any: its button shows pressed. */
  view?: SpaceView | null;
  /** This person's open tasks, counted on the Tasks button. */
  openTasks?: number;
  onView?: (view: SpaceView) => void;
  /** Plugins' panels, each an icon under the space views (Mock - Plugin Panel on the Left). */
  panels?: readonly { plugin: string; name: string; icon: string }[];
  /** The plugin whose panel shows where the files were, if any: its icon shows pressed. */
  panel?: string | null;
  onPanel?: (plugin: string) => void;
}) {
  return (
    <nav
      className="ribbon"
      aria-label="Ribbon"
      onMouseEnter={() => {
        if (files) onFilesHover?.(true);
      }}
      onMouseLeave={() => {
        onFilesHover?.(false);
      }}
    >
      {files ? (
        <button
          className={`ribbon-button${filesOpen ? " pressed" : filesPeek ? " peeking" : ""}`}
          type="button"
          aria-label="Files"
          aria-pressed={filesOpen}
          title={keyLabel(filesOpen ? "Hide files (⌘\\)" : "Keep files open (⌘\\)")}
          onClick={onFiles}
        >
          <FolderIcon />
        </button>
      ) : null}
      <button
        className={`ribbon-button${searchOpen ? " active" : ""}`}
        type="button"
        aria-label="Search"
        aria-pressed={searchOpen}
        title={keyLabel("Search (⌘K)")}
        onClick={onSearch}
      >
        <SearchIcon />
      </button>
      {files && onView ? (
        <>
          <div className="ribbon-rule" />
          {(
            [
              [CHATS_TAB, "Chats", <ChatsIcon key="i" />],
              [MY_TASKS_TAB, "My tasks", <TasksIcon key="i" />],
              [DECISIONS_TAB, "Decisions", <DecisionsIcon key="i" />],
            ] as const
          ).map(([v, label, icon]) => (
            <button
              key={v}
              className={`ribbon-button${view === v ? " active" : ""}`}
              type="button"
              aria-label={label}
              aria-pressed={view === v}
              title={
                v === MY_TASKS_TAB && openTasks ? `${label}: ${String(openTasks)} open` : label
              }
              onClick={() => {
                onView(v);
              }}
            >
              {icon}
              {v === MY_TASKS_TAB && openTasks > 0 ? (
                <span className="ribbon-badge" aria-hidden="true">
                  {openTasks > 99 ? "99+" : openTasks}
                </span>
              ) : null}
            </button>
          ))}
        </>
      ) : null}
      {files && panels.length ? (
        <>
          <div className="ribbon-rule" />
          {panels.map((p) => (
            <button
              key={p.plugin}
              className={`ribbon-button${panel === p.plugin ? " pressed" : ""}`}
              type="button"
              aria-label={p.name}
              aria-pressed={panel === p.plugin}
              title={p.name}
              onClick={() => {
                onPanel?.(p.plugin);
              }}
            >
              <PanelIcon name={p.icon} />
            </button>
          ))}
        </>
      ) : null}
      <div className="ribbon-spacer" />
      <button
        className="ribbon-button"
        type="button"
        aria-label="Report a bug"
        title="Report a bug (⌥⌘B)"
        onClick={onReport}
      >
        <BugIcon />
      </button>
      <button
        className="ribbon-button"
        type="button"
        aria-label="Agents"
        title="Agents"
        onClick={onAgents}
      >
        <AgentsIcon />
      </button>
      <button
        className="ribbon-button"
        type="button"
        aria-label="Plugins"
        title="Plugins"
        onClick={onPlugins}
      >
        <PluginsIcon />
      </button>
      <button
        className="ribbon-button"
        type="button"
        aria-label="Settings"
        title={keyLabel("Settings (⌘,)")}
        onClick={onSettings}
      >
        <SettingsIcon />
      </button>
    </nav>
  );
}

/** A line under the files: a refusal, or an offer such as updating links. */
export type FileNotice = {
  text: string;
  tone: "error" | "info";
  action?: { label: string; run: () => void };
  dismiss?: () => void;
};

const SORT_LABELS: Record<Sort, string> = {
  name: "Name (A to Z)",
  "name-desc": "Name (Z to A)",
  modified: "Last changed",
  created: "Created",
};

/** The files panel's sort, remembered per folder on this device. */
function loadSort(folder: string): Sort {
  try {
    const raw = window.localStorage.getItem(`anur.sort:${folder}`);
    return SORTS.find((s) => s === raw) ?? "name";
  } catch {
    return "name";
  }
}

/** 2. Left sidebar: the folder's files, made, renamed, moved and trashed here. */
export function LeftSidebar({
  folder,
  selected,
  onSelect,
  hidden,
  reveal,
  actions,
  notice = null,
  makeDoc = 0,
  outline = null,
  system = null,
  onNewSpace,
  onOpenFolder: onOpenSpaceFolder,
  opening = false,
  peek = null,
}: {
  /** Undocked and hovered: the panel floats over the page at this width. */
  peek?: {
    width: number;
    /** Sliding away. */
    leaving: boolean;
    onHover: (over: boolean) => void;
    /** Dragging from it: it stays until the drag ends. */
    onHold: (hold: boolean) => void;
  } | null;
  /** The folder's system map, when Engineering is on: a row above the files. */
  system?: {
    open: boolean;
    onOpen: () => void;
    /** The system's repos, folder-relative: gathered under Repos, closed until opened; a second clone names its original. */
    repos: readonly { dir: string; copyOf: string | null }[];
    /** Recent task reports, newest first, under the Repos row. */
    tasks: { id: string; title: string; open: boolean }[];
    onTask: (id: string) => void;
  } | null;
  /** The open doc's outline, under the files; folds away. */
  outline?: ReactNode;
  folder: FolderState | null;
  selected: string | null;
  onSelect: (path: string, inNewTab: boolean) => void;
  /** Collapsed: kept mounted, so folders stay expanded as they were. */
  hidden: boolean;
  /** Changes whenever a tab is pressed or a doc comes into focus: reveal it in the tree. */
  reveal: number;
  actions?: FileActions | undefined;
  /** Why the last change to the files didn't happen, or what it offers next. */
  notice?: FileNotice | null;
  /** Bumped to start a new doc, as an empty folder's page asks. */
  makeDoc?: number;
  /** The space switcher's New space and Open folder as space. */
  onNewSpace?: () => void;
  onOpenFolder?: () => void;
  /** A space is opening into this window: say nothing yet, so the start text doesn't flash. */
  opening?: boolean;
}) {
  const [collapse, setCollapse] = useState(0);
  // The repos a system found sit under Repos, closed until opened: code
  // first, so the rest of the tree is the folder's docs.
  const [reposOpen, setReposOpen] = useState(false);
  const repoList = (system?.repos ?? []).map((r) => r.dir);
  const repoCount = (system?.repos ?? []).filter((r) => !r.copyOf).length;
  const copyNotes = Object.fromEntries(
    (system?.repos ?? []).flatMap((r) => (r.copyOf ? [[r.dir, `copy of ${r.copyOf}`]] : [])),
  );
  const inRepo = (p: string) => repoList.some((r) => p === r || p.startsWith(`${r}/`));
  /** The folders above a nested repo, so it shows at its own path under Repos. */
  const repoAncestors = new Set(
    repoList.flatMap((r) =>
      r
        .split("/")
        .slice(0, -1)
        .map((_, i, a) => a.slice(0, i + 1).join("/")),
    ),
  );
  const [request, setRequest] = useState<MakeRequest | null>(null);
  useEffect(() => {
    if (makeDoc > 0) setRequest((r) => ({ kind: "doc", n: (r?.n ?? 0) + 1 }));
  }, [makeDoc]);
  const folderPath = folder?.path ?? null;
  const [sort, setSort] = useState<Sort>("name");
  useEffect(() => {
    if (folderPath) setSort(loadSort(folderPath));
  }, [folderPath]);
  const aside = peek
    ? {
        className: `left-sidebar peek${peek.leaving ? " leaving" : ""}`,
        style: { width: peek.width },
        onMouseEnter: () => {
          peek.onHover(true);
        },
        onMouseLeave: () => {
          peek.onHover(false);
        },
        onDragStartCapture: () => {
          peek.onHold(true);
        },
        onDragEndCapture: () => {
          peek.onHold(false);
        },
      }
    : { className: "left-sidebar" };
  if (!folder && opening) return <aside {...aside} aria-label="Files" hidden={hidden} />;
  if (!folder) {
    return (
      <aside {...aside} aria-label="Files" hidden={hidden}>
        <p className="sidebar-title truncate" title="No folder open">
          No folder open
        </p>
        <p className="quiet">
          Make a new folder for your docs, or open one of Markdown files you already have. Anur
          works on the files as they are.
        </p>
      </aside>
    );
  }
  const editable = folder.mode === "writable";
  const chooseSort = () => {
    void anur
      .call("menu:popup", {
        items: SORTS.map((s) => ({ id: s, label: SORT_LABELS[s], checked: s === sort })),
      })
      .then(({ id }) => {
        const next = SORTS.find((s) => s === id);
        if (!next) return;
        setSort(next);
        try {
          window.localStorage.setItem(`anur.sort:${folder.path}`, next);
        } catch {
          // Storage blocked: the sort just isn't remembered.
        }
      });
  };
  return (
    <aside {...aside} aria-label="Files" hidden={hidden}>
      <div className="sidebar-head">
        {/* The space's name sits at the foot, in its switcher (Spaces mock). */}
        <span className="sidebar-title" />
        {editable ? (
          <>
            <button
              type="button"
              className="icon-button"
              aria-label="New doc"
              title="New doc"
              onClick={() => {
                setRequest((r) => ({ kind: "doc", n: (r?.n ?? 0) + 1 }));
              }}
            >
              <NewDocIcon />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="New folder"
              title="New folder"
              onClick={() => {
                setRequest((r) => ({ kind: "folder", n: (r?.n ?? 0) + 1 }));
              }}
            >
              <NewFolderIcon />
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="icon-button"
          aria-label="Sort"
          title={`Sort: ${SORT_LABELS[sort]}`}
          onClick={chooseSort}
        >
          <SortIcon />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Collapse all folders"
          title="Collapse all"
          onClick={() => {
            setCollapse((n) => n + 1);
          }}
        >
          <CollapseAllIcon />
        </button>
      </div>
      {system ? (
        <div className={`tree-row system-row${system.open ? " selected" : ""}`}>
          {system.repos.length ? (
            <button
              type="button"
              className="system-caret"
              aria-label={reposOpen ? "Hide the repos" : "Show the repos"}
              aria-expanded={reposOpen}
              onClick={() => {
                setReposOpen((o) => !o);
              }}
            >
              <span className={`caret${reposOpen ? " open" : ""}`} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            className="system-open-map"
            title="The folder's repos and the links between them, as a map"
            onClick={system.onOpen}
          >
            <SystemIcon />
            <span className="truncate">Repos</span>
            {system.repos.length ? <span className="quiet system-count">{repoCount}</span> : null}
          </button>
        </div>
      ) : null}
      {system && reposOpen && system.repos.length ? (
        <div className="system-repos">
          <FileTree
            root={folder.path}
            docs={folder.docs.filter(inRepo)}
            folders={[...new Set([...repoAncestors, ...folder.folders.filter(inRepo)])]}
            files={folder.files.filter(inRepo)}
            times={folder.times}
            sort={sort}
            offloaded={folder.offloaded}
            selected={selected}
            onSelect={onSelect}
            reveal={reveal}
            collapse={collapse}
            actions={actions}
            editable={editable}
            request={null}
            notes={copyNotes}
          />
        </div>
      ) : null}
      {system?.tasks.length ? (
        <ul className="system-tasks-tree" aria-label="Recent tasks">
          {system.tasks.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className={`tree-row task-row${t.open ? " selected" : ""}`}
                title={`Task report: ${t.title}`}
                onClick={() => {
                  system.onTask(t.id);
                }}
              >
                <span className="truncate">{t.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <FileTree
        root={folder.path}
        docs={folder.docs.filter((p) => !inRepo(p))}
        folders={folder.folders.filter((p) => !inRepo(p))}
        files={folder.files.filter((p) => !inRepo(p))}
        times={folder.times}
        sort={sort}
        offloaded={folder.offloaded}
        selected={selected}
        onSelect={onSelect}
        reveal={reveal}
        collapse={collapse}
        actions={actions}
        editable={editable}
        request={request}
      />
      {notice ? (
        <div
          className={`tree-notice ${notice.tone}`}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          <span>{notice.text}</span>
          {notice.action ? (
            <span className="tree-notice-actions">
              <button type="button" className="tree-notice-button" onClick={notice.action.run}>
                {notice.action.label}
              </button>
              <button type="button" className="tree-notice-dismiss" onClick={notice.dismiss}>
                Not now
              </button>
            </span>
          ) : null}
        </div>
      ) : null}
      {folder.truncated ? (
        <p className="quiet">This folder has more files than Anur lists; some are left out.</p>
      ) : null}
      {outline}
      <Bookmarks folder={folder.path} docs={folder.docs} />
      <SpaceSwitcher
        name={folder.name}
        path={folder.path}
        onNewSpace={() => onNewSpace?.()}
        onOpenFolder={() => onOpenSpaceFolder?.()}
      />
    </aside>
  );
}

/** 4. Center: the page or the map, per tab, under the path row. */
export function Center({
  folder,
  selected,
  page,
  web = null,
  webShowing = false,
  docs = null,
  docShowing = false,
  map,
  opening,
  docNote,
  docError,
  spaceNotice = null,
  overlay = null,
  foot = null,
  spaceOpening = null,
  openOnMap = false,
  onOpenFolder,
  onNewFolder,
  onFirstDoc,
  onBack,
  onForward,
  onCrumb,
  onCopyLink,
  onMore,
  onPathMenu,
  preview = null,
}: {
  folder: FolderState | null;
  selected: string | null;
  /** Live preview or source, beside the link and ⋯: only while the page shows, as only the page has it. */
  preview?: {
    source: boolean;
    onToggle: () => void;
    lines: boolean;
    onLines: () => void;
    /** The doc has a heading at level 4 or deeper, the only ones Nested draws differently. */
    deep: boolean;
  } | null;
  /** A breadcrumb was pressed: show a menu of what the folder it names holds. */
  onCrumb: (folder: string) => void;
  /** Copy an Anur link to the section at the cursor; resolves with what to say was copied, or null. */
  onCopyLink: () => Promise<string | null>;
  onMore: () => void;
  /** A right-click on the doc's path: where the doc is and links to it. */
  onPathMenu?: () => void;
  /**
   * Back and forward in the active tab, or in a new one (⌘-click or a middle-click, as in
   * Chrome; ⌘⇧-click brings it to the front); null where there's nowhere to go.
   */
  onBack: ((how: NewTab) => void) | null;
  onForward: ((how: NewTab) => void) | null;
  /** The open doc's page, once it has loaded. */
  page: ReactNode;
  /** Web tabs' pages, kept mounted while their tabs are behind (App, web-alive.ts). */
  web?: ReactNode;
  /** A web tab is in front: its page is in `web`, and the doc's place stays empty. */
  webShowing?: boolean;
  /** Kept docs' pages and maps, mounted while their tabs are behind (App, doc-alive.ts). */
  docs?: ReactNode;
  /** A kept doc is in front: its page and map are in `docs`, so `page` and `map` aren't drawn. */
  docShowing?: boolean;
  /** The map, when the tab shows it; the page stays mounted under it. */
  map?: ReactNode;
  /** What is happening while a doc loads, such as a download from iCloud. */
  opening: string | null;
  docNote: string | null;
  docError: string | null;
  /** A note about the space, shown once: a folder asked for opened as part of its space. */
  spaceNotice?: string | null;
  /** Over the top of the page or the map, as ⌘F's bar. */
  overlay?: ReactNode;
  /** Over the foot of the page, as voice mode's bar there. */
  foot?: ReactNode;
  /** The space this window is opening, before it's in: shown in place of the start page. */
  spaceOpening?: string | null;
  /** Docs open on the map by default: a space opening shows on the map's canvas. */
  openOnMap?: boolean;
  onOpenFolder: () => void;
  onNewFolder: () => void;
  /** Start the first doc in an empty folder. */
  onFirstDoc: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  // Bars closed on this doc; another doc shows its own again.
  const [closed, setClosed] = useState<{ doc: string | null; texts: ReadonlySet<string> }>({
    doc: selected,
    texts: new Set(),
  });
  const closedNow = closed.doc === selected ? closed.texts : new Set<string>();
  const close = (text: string) => {
    setClosed({ doc: selected, texts: new Set([...closedNow, text]) });
  };
  // The system tab is no file: no path to walk, nothing to link or move.
  const isSystem =
    selected === SYSTEM_TAB || isSpaceView(selected) || !!selected?.startsWith("anur:task/");
  return (
    <main className="center">
      {/* With no space open, there's no doc to show a path for; a website has its own bar. */}
      {folder && !(selected && (isWebLink(selected) || selected === WEB_NEW)) ? (
        <div className="path-row">
          <button
            className="icon-button"
            type="button"
            aria-label="Back"
            title={keyLabel("Back (⌘⌥←)")}
            disabled={!onBack}
            onClick={(e) => onBack?.(newTabOf(e))}
            onAuxClick={(e) => {
              if (e.button === 1) onBack?.("behind");
            }}
          >
            <BackIcon />
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label="Forward"
            title={keyLabel("Forward (⌘⌥→)")}
            disabled={!onForward}
            onClick={(e) => onForward?.(newTabOf(e))}
            onAuxClick={(e) => {
              if (e.button === 1) onForward?.("behind");
            }}
          >
            <ForwardIcon />
          </button>
          <nav
            className="path crumbs"
            aria-label="Path"
            title={selected ?? undefined}
            onContextMenu={(e) => {
              if (isSystem || !selected || !onPathMenu) return;
              // The doc's own menu, not the system's for the word under the pointer.
              e.preventDefault();
              onPathMenu();
            }}
          >
            {isSystem ? (
              <span className="crumb">
                {selected === SYSTEM_TAB
                  ? "Repos"
                  : isSpaceView(selected)
                    ? SPACE_VIEW_TITLES[selected]
                    : "Task report"}
              </span>
            ) : selected ? (
              crumbs(selected).map((c, i, arr) => (
                <Fragment key={`${String(i)}-${c.label}`}>
                  {i > 0 ? (
                    <span className="crumb-sep" aria-hidden="true">
                      /
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className="crumb truncate"
                    title={c.lists ? `What's in ${c.lists}` : `What's in ${folder.name}`}
                    onClick={() => {
                      // While the map shows one branch, the doc's name is the way back to the whole map.
                      const branch = document.getElementById("map-branch-crumbs");
                      if (i === arr.length - 1 && branch?.childElementCount) {
                        window.dispatchEvent(new CustomEvent("anur:map-whole"));
                        return;
                      }
                      onCrumb(c.lists);
                    }}
                  >
                    {c.label}
                  </button>
                </Fragment>
              ))
            ) : null}
            {/* The map fills this with the branch it's focused on (MapView's BranchCrumbs). */}
            {!isSystem && selected ? (
              <span id="map-branch-crumbs" className="crumbs-branch" />
            ) : null}
          </nav>
          <div className="path-actions" hidden={isSystem}>
            {copied ? (
              <span className="copied" role="status">
                Copied <span className="copied-link">{copied}</span>
              </span>
            ) : null}
            {preview && !preview.source && preview.deep ? (
              <button
                type="button"
                aria-pressed={preview.lines}
                className={`path-toggle${preview.lines ? " on" : ""}`}
                title="Show headings past the third level nested under each other with lines"
                onClick={preview.onLines}
              >
                Nested
              </button>
            ) : null}
            {preview ? (
              // A held-down button, as an editor's source toggle: one switch style in the app.
              <button
                type="button"
                aria-pressed={preview.source}
                className={`path-toggle${preview.source ? " on" : ""}`}
                title={keyLabel("Show the source (⌘E)")}
                onClick={preview.onToggle}
              >
                Source
              </button>
            ) : null}
            <button
              className="icon-button"
              type="button"
              aria-label="Copy an Anur link to this section"
              title="Copy an Anur link to the section the cursor is in"
              disabled={!selected}
              onClick={() => {
                void onCopyLink().then((link) => {
                  if (!link) return;
                  setCopied(link);
                  setTimeout(() => {
                    setCopied((c) => (c === link ? null : c));
                  }, 2000);
                });
              }}
            >
              <LinkIcon />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="More"
              title="More"
              disabled={!selected}
              onClick={onMore}
            >
              <MoreIcon />
            </button>
          </div>
        </div>
      ) : null}
      {folder?.mode === "read-only" && !closedNow.has(`read-only:${folder.reason ?? ""}`) ? (
        <NoticeBar
          tone="info"
          onClose={() => {
            close(`read-only:${folder.reason ?? ""}`);
          }}
        >
          <strong>Read-only.</strong> {folder.reason}
        </NoticeBar>
      ) : null}
      {docNote && !closedNow.has(docNote) ? (
        <NoticeBar
          tone="info"
          onClose={() => {
            close(docNote);
          }}
        >
          {docNote}
        </NoticeBar>
      ) : null}
      {spaceNotice && !closedNow.has(spaceNotice) ? (
        <NoticeBar
          tone="info"
          onClose={() => {
            close(spaceNotice);
          }}
        >
          {spaceNotice}
        </NoticeBar>
      ) : null}
      {docError && !closedNow.has(docError) ? (
        <NoticeBar
          tone="warn"
          onClose={() => {
            close(docError);
          }}
        >
          {docError}
        </NoticeBar>
      ) : null}
      {web}
      {docShowing && overlay ? <div className="center-overlay">{overlay}</div> : null}
      {docs}
      {docShowing ? (
        foot ? (
          <div className="center-foot">{foot}</div>
        ) : null
      ) : webShowing ? null : page ? (
        <>
          {overlay ? <div className="center-overlay">{overlay}</div> : null}
          {page}
          {map}
          {foot ? <div className="center-foot">{foot}</div> : null}
        </>
      ) : map ? (
        // The doc is away for a moment (moved, renamed, reopening): the map stays.
        <>
          {overlay ? <div className="center-overlay">{overlay}</div> : null}
          {map}
        </>
      ) : opening ? (
        <div className="page-empty">
          <p className="quiet">{opening}</p>
        </div>
      ) : folder && folder.docs.length === 0 && folder.mode === "writable" ? (
        <div className="page-empty">
          <h1>{`${folder.name} is empty`}</h1>
          <p>Start with a doc. Each one is a plain Markdown file in this folder.</p>
          <div className="page-empty-buttons">
            <button className="primary-button" type="button" onClick={onFirstDoc}>
              New doc
            </button>
          </div>
        </div>
      ) : folder ? (
        <div className="page-empty">
          <h1>Pick a doc</h1>
          <p>
            {`${String(folder.docs.length)} Markdown files in ${folder.name}. Pick one on the left.`}
          </p>
        </div>
      ) : spaceOpening !== null ? (
        <SpaceOpening name={spaceOpening} onMap={openOnMap} />
      ) : (
        <SpacesStart onNewFolder={onNewFolder} onOpenFolder={onOpenFolder} />
      )}
    </main>
  );
}

function Outline({
  sections,
  current,
  onJump,
  docKey,
}: {
  sections: SectionTree;
  current: number;
  onJump: (index: number) => void;
  docKey: string;
}) {
  const headed = sections.sections.filter((s) => s.headingRange);
  // Headings folded in the list only; the page keeps its own folds (outline-fold.ts).
  const [folded, setFolded] = useState<ReadonlySet<string>>(
    () => outlineFolds.get(docKey) ?? new Set(),
  );
  useEffect(() => {
    setFolded(outlineFolds.get(docKey) ?? new Set());
  }, [docKey]);
  const toggle = (key: string) => {
    setFolded((was) => {
      const next = new Set(was);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      outlineFolds.set(docKey, next);
      return next;
    });
  };
  const rows = outlineRows(
    headed.map((s) => ({ index: s.index, depth: s.path.length, key: s.path.join("\u0000") })),
    folded,
    current,
  );
  // The section in focus stays in view as the page scrolls.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const at = list.current?.querySelector('[aria-current="true"]');
    if (at) revealRow(at);
  }, [current]);
  if (headed.length === 0) return <p className="quiet">This doc has no headings yet.</p>;
  return (
    <ul ref={list} className="outline" aria-label="Outline">
      {rows.map((r) => {
        const s = sections.sections[r.index];
        if (!s) return null;
        const name = s.path.at(-1) ?? "";
        const pad = 22 + (r.depth - 1) * 14;
        return (
          <li key={r.index} className="outline-item">
            {r.parent ? (
              <button
                type="button"
                className="outline-fold"
                style={{ left: pad - 16 }}
                aria-label={r.folded ? `Show what's under ${name}` : `Fold ${name}`}
                aria-expanded={!r.folded}
                title={r.folded ? "Show the headings under it" : "Fold the headings under it"}
                onClick={() => {
                  toggle(r.key);
                }}
              >
                <span className={r.folded ? "caret" : "caret open"} aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              className={r.current ? "tree-row selected" : "tree-row"}
              aria-current={r.current}
              style={{ paddingLeft: pad }}
              title={s.path.join(" › ")}
              onClick={() => {
                onJump(s.index);
              }}
            >
              <span className="truncate">{name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The open doc's outline, folded under the files in the left panel: its
 * headings, the section in focus marked. Folded or open as last left.
 */
export function OutlinePanel({
  sections,
  current,
  onJump,
  docKey = "",
}: {
  sections: SectionTree | null;
  current: number;
  onJump: (index: number) => void;
  /** The open doc, so each doc keeps its own folds in the list. */
  docKey?: string;
}) {
  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem("anur.outline") !== "closed";
    } catch {
      return true;
    }
  });
  const { height, divider } = useLeftDivider("outline");
  if (!sections) return null;
  return (
    <>
      {divider}
      <details
        className="left-outline"
        open={open}
        style={open && height !== null ? { height, maxHeight: "none" } : undefined}
        onToggle={(e) => {
          const now = e.currentTarget.open;
          setOpen(now);
          try {
            window.localStorage.setItem("anur.outline", now ? "open" : "closed");
          } catch {
            // A remembered fold is a nicety.
          }
        }}
      >
        <summary className="left-outline-head">Outline</summary>
        <Outline sections={sections} current={current} onJump={onJump} docKey={docKey} />
      </details>
    </>
  );
}

/** 5. Right sidebar: Think, on the section in focus. */
/**
 * The rail on the window's right, the section panel's edge left out when it
 * closes: the agent's mark docks the panel, or hides it when docked; hovered anywhere, the panel floats over the page.
 */
export function RightRail({
  open,
  peek,
  onToggle,
  onHover,
  faces = [],
}: {
  /** Docked: the panel stays open beside the page. */
  open: boolean;
  /** Undocked, the panel floating over the page while hovered. */
  peek: boolean;
  onToggle: () => void;
  onHover: (over: boolean) => void;
  /** What the panel can show here besides the chat, each an icon under the agent's: Style on a map. */
  faces?: readonly Exclude<PanelFace, "chat">[];
}) {
  const agent = useShownAgent();
  const chatName = agent ? AGENT_SHORT[agent] : "Chat";
  const picked = usePanelFace();
  // A plan waits on the person: the agent's icon says so, whatever the panel shows (frame 3).
  const needsYou = usePlanSays().some((p) => p.needsYou && !p.ended);
  // A face not offered here (Style, away from the map) shows as the chat.
  const face: PanelFace = picked !== "chat" && faces.includes(picked) ? picked : "chat";
  // Shut, the panel floats in while the rail is hovered: it shows the face of the icon the
  // pointer is on, and goes back to the one it had once the float ends without a press.
  const before = useRef<PanelFace | null>(null);
  const hoverFace = (f: PanelFace) => {
    if (open) return;
    before.current ??= picked;
    setPanelFace(f);
  };
  const putBack = () => {
    if (before.current === null) return;
    setPanelFace(before.current);
    before.current = null;
  };
  useEffect(() => {
    // Kept open: the face it floated in with is the one picked.
    if (open) before.current = null;
    else if (!peek) putBack();
  }, [open, peek]);
  /** An icon pressed: its face shows; pressed again while it shows, the panel hides. */
  const pick = (f: PanelFace) => {
    if (open && face === f) {
      onToggle();
      return;
    }
    setPanelFace(f);
    if (!open) onToggle();
  };
  const FACES = {
    style: { name: "Style", icon: <StyleIcon /> },
    view: { name: "View", icon: <ViewIcon /> },
  } as const;
  // How many marks the open map is filtered by, told by the map: View's icon says so,
  // so a map with faded boxes explains itself whatever the panel shows.
  const [filtered, setFiltered] = useState(0);
  useEffect(() => {
    const on = (e: Event) => {
      setFiltered((e as CustomEvent<{ count: number }>).detail.count);
    };
    window.addEventListener("anur:map-filter", on);
    return () => {
      window.removeEventListener("anur:map-filter", on);
    };
  }, []);
  return (
    <nav
      className={`right-rail${open || peek ? " joined" : ""}`}
      aria-label="Right rail"
      onMouseEnter={() => {
        onHover(true);
      }}
      onMouseLeave={() => {
        onHover(false);
        // Left before the panel floated in: nothing was shown, so nothing changes.
        if (!open && !peek) putBack();
      }}
    >
      <button
        className={`ribbon-button${open && face === "chat" ? " pressed" : peek && face === "chat" ? " peeking" : ""}${needsYou ? " needs-you" : ""}`}
        onMouseEnter={() => {
          hoverFace("chat");
        }}
        type="button"
        // Named for the agent it opens, as Style and View are: a click again hides it, as Files does.
        aria-label={open && face === "chat" ? `Hide ${chatName}` : chatName}
        aria-pressed={open && face === "chat"}
        title={keyLabel(open && face === "chat" ? `Hide ${chatName} (⌥⌘\\)` : `${chatName} (⌥⌘\\)`)}
        onClick={() => {
          pick("chat");
        }}
      >
        {agent ? <AgentMark agent={agent} /> : null}
      </button>
      {faces.map((f) => (
        <button
          key={f}
          className={`ribbon-button${open && face === f ? " pressed" : peek && face === f ? " peeking" : ""}`}
          type="button"
          aria-label={FACES[f].name}
          aria-pressed={open && face === f}
          data-face={f}
          onMouseEnter={() => {
            hoverFace(f);
          }}
          data-filtered={f === "view" && filtered > 0 ? String(filtered) : undefined}
          title={
            f === "view" && filtered > 0
              ? `View: filtered by ${String(filtered)} ${filtered === 1 ? "mark" : "marks"}`
              : open && face === f
                ? `Hide ${FACES[f].name}`
                : FACES[f].name
          }
          onClick={() => {
            pick(f);
          }}
        >
          {FACES[f].icon}
        </button>
      ))}
    </nav>
  );
}

/**
 * The agent Think last said it shows, heard from the page's start: a parent's listener
 * is added after Think's first word, so it would miss it.
 */
let lastShown: AgentId | null = null;
window.addEventListener("anur:agent-shown", (e) => {
  lastShown = (e as CustomEvent<{ agent: AgentId }>).detail.agent;
});

/** The agent Think is working with: the open thread's, or the one picked for a new thread, else the default. */
export function useShownAgent(): AgentId | null {
  const [agent, setAgent] = useState<AgentId | null>(lastShown);
  useEffect(() => {
    let shown = lastShown !== null;
    if (lastShown) setAgent(lastShown);
    const onShown = (e: Event) => {
      shown = true;
      setAgent((e as CustomEvent<{ agent: AgentId }>).detail.agent);
    };
    window.addEventListener("anur:agent-shown", onShown);
    void anur.call("agent:status", { connect: false }).then((s) => {
      if (!shown) setAgent(s.id);
    });
    return () => {
      window.removeEventListener("anur:agent-shown", onShown);
    };
  }, []);
  return agent;
}

export function RightSidebar({
  hidden,
  think,
  peek = null,
}: {
  hidden: boolean;
  /** Undocked and hovered: the panel floats over the page at this width. */
  peek?: {
    width: number;
    /** Sliding away. */
    leaving: boolean;
    onHover: (over: boolean) => void;
    /** Dragging from it: it stays until the drag ends. */
    onHold: (hold: boolean) => void;
  } | null;
  /** Think for a doc; for the system, a slot its map fills with what's clicked. */
  think: React.ReactNode;
}) {
  return (
    <aside
      className={`right-sidebar${peek ? ` peek${peek.leaving ? " leaving" : ""}` : ""}`}
      // Across its 0-wide column and the rail: it spills left over the page.
      style={
        peek
          ? { width: peek.width, marginLeft: `calc(var(--rail) - ${String(peek.width)}px)` }
          : undefined
      }
      aria-label="Think"
      hidden={hidden}
      onMouseEnter={() => {
        peek?.onHover(true);
      }}
      onMouseLeave={() => {
        peek?.onHover(false);
      }}
      onDragStartCapture={() => {
        peek?.onHold(true);
      }}
      onDragEndCapture={() => {
        peek?.onHold(false);
      }}
    >
      <div className="right-main">{think}</div>
    </aside>
  );
}

const SAVE_LABELS: Record<SaveStatus, string> = {
  saved: "Saved",
  editing: "Edited",
  saving: "Saving…",
  "changed-outside": "Not saved: changed outside Anur",
  failed: "Not saved",
};

/**
 * Whether the agent in use is connected: the one Think is working with (the
 * open thread's, or the one picked for a new thread), else the default. It
 * connects when a thread first needs it.
 */
/** `quiet`: a connected agent says nothing, as on a map where the status speaks only when needed. */
function AgentState({ quiet = false }: { quiet?: boolean }) {
  const [agent, setAgent] = useState<AgentId | null>(null);
  const [status, setStatus] = useState<AgentStatus | null>(null);
  useEffect(() => {
    const onShown = (e: Event) => {
      setAgent((e as CustomEvent<{ agent: AgentId }>).detail.agent);
    };
    window.addEventListener("anur:agent-shown", onShown);
    return () => {
      window.removeEventListener("anur:agent-shown", onShown);
    };
  }, []);
  useEffect(() => {
    let current = true;
    let shown: string | null = agent;
    void anur.call("agent:status", { connect: false, ...(agent ? { agent } : {}) }).then((s) => {
      if (!current) return;
      shown = s.id;
      setStatus(s);
    });
    const off = anur.on("agent:status", (s) => {
      if (shown === null || s.id === shown) setStatus(s);
    });
    return () => {
      current = false;
      off();
    };
  }, [agent]);
  // Not on this computer is said as that, never as a connection that failed.
  const [rows, setRows] = useState<AgentRow[]>([]);
  useEffect(() => {
    const read = () => {
      void anur.call("agents:list", {}).then((r) => {
        setRows(r.agents);
      });
    };
    read();
    window.addEventListener("focus", read);
    const off = anur.on("agents:changed", read);
    return () => {
      window.removeEventListener("focus", read);
      off();
    };
  }, []);
  const webConnect = useWebConnect();
  const on = status?.connected === true;
  const missing = rows.find((r) => r.id === (status?.id ?? agent) && !r.ready && r.install);
  // On the web, until an agent is ready through Anur Connect: how to get one (web-host.ts).
  if (webConnect)
    return (
      <span className="status-item">
        <span className="dot off" aria-hidden="true" />
        <webConnect.Status />
      </span>
    );
  if (on && !missing && quiet) return null;
  // Connected is the usual case: the green dot alone, its words on hover.
  if (on && !missing)
    return (
      <span className="status-item" title={`${AGENTS[status.id].name} connected`}>
        <span className="dot on" role="img" aria-label={`${AGENTS[status.id].name} connected`} />
      </span>
    );
  return (
    <span className="status-item" title={status?.reason ?? undefined}>
      <span className={`dot ${on ? "on" : "off"}`} aria-hidden="true" />
      {missing ? (
        <>
          {missing.name} not connected ·{" "}
          <button type="button" className="status-connect" onClick={openConnect}>
            Connect
          </button>
        </>
      ) : on ? (
        `${AGENTS[status.id].name} connected`
      ) : status?.connected === false ? (
        `${AGENTS[status.id].name} not connected`
      ) : status ? (
        `${AGENTS[status.id].name} connects with the first chat`
      ) : (
        "Agent connects with the first chat"
      )}
    </span>
  );
}

/**
 * 6. Status: a small capsule at the page's bottom right, as Obsidian's. It says what holds
 * quietly and speaks up only when something needs you: a save that failed, an agent not
 * connected, a plan waiting. Thread counts and the version (Settings → General) aren't here.
 */
export function StatusBar({
  folder,
  docMode,
  saveStatus,
  saveDetail,
  onMap = false,
}: {
  /** A map is showing: only what needs the person shows, so the map stays clear (Harshit, 2026-12-20). */
  onMap?: boolean;
  folder: FolderState | null;
  docMode: "editable" | "read-only" | "plain-text" | null;
  saveStatus: SaveStatus | null;
  /** Why the last save failed, said on hover. */
  saveDetail: string | null;
}) {
  const failed =
    docMode === "editable" && (saveStatus === "failed" || saveStatus === "changed-outside");
  const saved =
    onMap && !failed
      ? null
      : docMode === "editable"
        ? SAVE_LABELS[saveStatus ?? "saved"]
        : docMode === "read-only"
          ? "Read-only"
          : docMode === "plain-text"
            ? "Plain text, read-only"
            : folder?.mode === "read-only"
              ? "Read-only folder"
              : null;
  return (
    <footer className="status-bar" aria-label="Status">
      <AgentState quiet={onMap} />
      {saved ? (
        <span
          className={`status-item${failed ? " status-needs" : ""}`}
          title={failed ? (saveDetail ?? undefined) : undefined}
        >
          {saved}
          {saveStatus === "failed" && docMode === "editable" ? (
            <button
              type="button"
              className="status-connect"
              onClick={() => {
                window.dispatchEvent(new CustomEvent(SAVE_RETRY_EVENT));
              }}
            >
              Retry
            </button>
          ) : null}
        </span>
      ) : null}
      {/* The cloud's name alone says nothing to act on; files it holds back do. */}
      {!onMap && folder?.cloud && folder.offloaded.length > 0 ? (
        <span className="status-item" title={cloudSummary(folder)?.join("\n")}>
          {`${String(folder.offloaded.length)} not downloaded`}
        </span>
      ) : null}
      <PluginStatuses folder={folder?.path ?? null} warnOnly={onMap} />
      <PlansRunning />
      <UpdatePill />
      <WhatsNewItem />
      {onMap ? null : <DevVersionItem />}
    </footer>
  );
}

/**
 * How many plans run now, and how many need you, only while one runs (Design - Several Plans,
 * mock frames 1 to 3). A click lists them, one line each with its doc; a row opens its doc at
 * the plan, the step waiting on you in front.
 */
function PlansRunning() {
  const all = usePlanSays().filter((p) => !p.ended);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement | null>(null);
  // Closed when none runs, so it never opens by itself with the next; and on a click outside
  // or Escape, as a menu is.
  useEffect(() => {
    if (all.length === 0) setOpen(false);
  }, [all.length]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);
  if (all.length === 0) return null;
  const needs = all.filter((p) => p.needsYou).length;
  const waits = all.filter((p) => p.waits).length;
  return (
    <span className="status-plans" ref={box}>
      <button
        type="button"
        className="status-item status-plans-button"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        {all.length === 1 ? "1 plan running" : `${String(all.length)} plans running`}
        {needs ? <span className="status-needs">{` · ${String(needs)} needs you`}</span> : null}
        {waits ? ` · ${String(waits)} waits` : ""}
      </button>
      {open ? (
        <div className="status-plans-list" role="menu" aria-label="Plans running">
          <div className="status-plans-head">Plans running</div>
          {all.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitem"
              className={`status-plan${p.needsYou ? " needs" : ""}`}
              onClick={() => {
                setOpen(false);
                window.dispatchEvent(
                  new CustomEvent("anur:show-plan", {
                    detail: { id: p.id, doc: p.doc, name: p.name, step: p.step },
                  }),
                );
              }}
            >
              <span className="status-plan-says">{p.says}</span>
              {p.doc ? (
                <span className="status-plan-doc">{p.doc.replace(/\.md$/i, "")}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

/** Each plugin's item in the status bar, such as Git's sync state. */
function PluginStatuses({
  folder,
  warnOnly = false,
}: {
  folder: string | null;
  warnOnly?: boolean;
}) {
  const items = usePluginStatuses(folder).filter(([, st]) => !warnOnly || st.tone === "warn");
  return (
    <>
      {items.map(([plugin, status]) => (
        <PluginStatusItem key={plugin} plugin={plugin} status={status} />
      ))}
    </>
  );
}
