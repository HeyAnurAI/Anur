// First of all: a check run's home folder is a stand-in before any module reads it.
import { checkHome } from "./check-home.ts";
// Before anything uses Node's worker threads.
import { voiceMessage, voiceTold } from "../shared/voice-ask.ts";
import { createHash, randomBytes } from "node:crypto";
import { MOONSHINE_DIR, moonshine } from "./voice/hear-moonshine.ts";
import { preferApple } from "./voice/hear-apple.ts";
import { whisperSmall } from "./voice/hear-whisper.ts";
import { silero } from "./voice/speech.ts";
import { phonon } from "./voice/speak-phonon.ts";
import { sharedVoiceDir, Voice } from "./voice/voice.ts";
import { voiceCalls } from "./voice/voice-calls.ts";
import { INTENT_MODEL } from "../shared/intent-models.ts";
import { DEFAULT_FLAGS } from "../shared/features.ts";
import "./threadpool.ts";
import { logLine, startLog } from "./log.ts";
import { retitleMoved } from "./folder/title-follows.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  FOLDER_DOC,
  FOLDER_DOC_ID,
  folderLocated,
  SYSTEM_DOC,
  SYSTEM_DOC_ID,
  systemLocated,
  type SystemShape,
  boxCounts,
} from "./threads/system-doc.ts";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { mkdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  FORMAT_VERSION,
  PreviewPart,
  docsBefore,
  isWorkRule,
  readAnurLink,
  teamEntries,
} from "@anur/core";
import { AGENTS, runsThreads, type AgentId } from "../shared/agents.ts";
import { TEMPLATE_FOLDER, TEMPLATES_MAX } from "../shared/templates.ts";
import type { SessionOption } from "../agent/protocol.ts";
import {
  BrowserWindow,
  ClipboardItem,
  Menu,
  clipboard as systemClipboard,
  type MenuItemConstructorOptions,
  app,
  dialog,
  nativeImage,
  ipcMain,
  nativeTheme,
  safeStorage,
  screen,
  protocol,
  session,
  shell,
} from "electron";
import {
  CHANNELS,
  type Channel,
  type EventName,
  type EventPayload,
  type FolderState,
  type PluginStatusView,
  type MenuEntry,
} from "../shared/ipc-contract.ts";
import { VisitStore } from "./web/sites.ts";
import { WebTabs } from "./web/web-tabs.ts";
import { HistoryStore } from "./web/history.ts";
import { actForChat, pageContents, readForChat } from "./web/web-read.ts";
import type { KeptPage } from "./web/web-pages.ts";
import type { ToolAnswer } from "./threads/anur-socket.ts";
import { AppSettingsStore, commitsAnur, setCommitsAnur } from "./app-settings.ts";
import { startUsage, type Usage } from "./usage.ts";
import { AWS_CONFIG } from "@anur/services";
import { LiveEvents } from "./live/live-events.ts";
import { devVersion } from "./dev-version.ts";
import { fetchOffloaded } from "./folder/offloaded.ts";
import { keepAnurCopiesIn } from "../vault/anur-copy.ts";
import { settleConflicts } from "./folder/conflicts.ts";
import { FolderService, type OpenOutcome } from "./folder/folder-service.ts";
import { readEmbeddedBase } from "./folder/bases.ts";
import { emptyDrawing, findDrawing, sceneOf, withScene } from "./drawings/drawing-file.ts";
import { textMenuItems } from "./text-menu.ts";
import {
  chatAt,
  isInside,
  keepTranscript,
  listClaudeCode,
  listKiro,
  titleFrom,
  transcript,
  turnsOf,
  type ChatAgent,
} from "./past-chats/past-chats.ts";
import { readExport, type ExportChat } from "./past-chats/claude-export.ts";
import { listDocs } from "./folder/list-docs.ts";
import { ClaudeSkill, claudeHome } from "./claude-skill/install.ts";
import { terminalHandler, writeTerminalFile } from "./claude-skill/terminal.ts";
import { threadsTools } from "./claude-skill/threads-tools.ts";
import {
  findClaude,
  findCopilot,
  findGrok,
  findKiro,
  findOpencode,
  loginPath,
} from "../agent/find-claude.ts";
import { copilotDir } from "../agent/copilot-hook.ts";
import { SKILL_FILES } from "./claude-skill/skill-files.ts";
import {
  baseAsMarkdown,
  buildSectionTree,
  issueDescription,
  opensOutside,
  ownerWritable,
  today,
  type CreatedProperties,
  type FeedPlugin,
  type TrackerNew,
} from "@anur/core";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, readImage, saveImage, savePasted } from "./folder/images.ts";
import { PAGE_POLICY, PAGE_SCHEME, WebPages, isWebPage } from "./folder/web-page.ts";
import { MapInk } from "./folder/map-ink.ts";
import { MapMarks } from "./folder/map-marks.ts";
import { marksById, writeHeadingMarks, writeIssueMarks } from "./folder/heading-marks.ts";
import { MapLayouts } from "./folder/map-layout.ts";
import { TableWidths } from "./folder/table-widths.ts";
import { writeFileAtomic } from "../vault/anur-folder.ts";
import { createDoc, searchFolder, textOf } from "./folder/search.ts";
import {
  copyInto,
  createFolder,
  duplicateDoc,
  moveEntry,
  restoreEntry,
  trashEntry,
} from "./folder/file-ops.ts";
import { isInTrash, trashTelling } from "./folder/system-trash.ts";
import { FILES_TYPE, filePathsPlist, readFilePaths } from "./folder/finder-clipboard.ts";
import { FolderWatch } from "./folder/folder-watch.ts";
import { agentMemoryMb } from "./threads/agent-memory.ts";
import { docFromText, obsidianVaults, resolveIncoming } from "./folder/incoming.ts";
import { planLinkUpdates } from "./folder/link-updates.ts";
import { openDoc } from "./folder/open-doc.ts";
import { movedScope, type Move } from "./folder/outside-moves.ts";
import { DocWatcher } from "./folder/doc-watcher.ts";
import { Journal } from "./folder/journal.ts";
import { lastSavedIn } from "./folder/versions.ts";
import { HomeVersions } from "./folder/home-versions.ts";
import { sectionCommits } from "./folder/git-history.ts";
import { tidyGone } from "./folder/orphans.ts";
import { notePerson, peopleIn, personName, setPerson } from "./folder/people.ts";
import { closedAt, myTasks } from "./folder/my-tasks.ts";
import { spaceDecisions } from "./space-decisions.ts";
import { Plugins } from "./plugins/plugins.ts";
import { PluginSecrets } from "./plugins/secrets.ts";
import { statusAt, Trackers } from "./trackers/trackers.ts";
import { readLinked } from "./trackers/read-linked.ts";
import { inICloud, onSyncedHome } from "./folder/icloud.ts";
import { inOrder } from "./folder/in-order.ts";
import { CommittedDecisions, personIn } from "./committed-decisions.ts";
import { publicRepoFor } from "./public-repo.ts";
import { writeShim } from "./pre-commit-shim.ts";
import { recentRows } from "./folder/recent-menu.ts";
import { PluginHost, PluginRefused, type CommittedEntry } from "@anur/core";
import { FIRST_PARTY, pluginById } from "../plugins/index.ts";
import {
  devicesStillOpen,
  namesOf,
  noteName,
  noteOpened,
  noteQuit,
  removeSnapshots,
  storageOf,
  unusedAttachments,
  unusedSnapshots,
} from "./folder/storage.ts";
import { SnapshotStore } from "../vault/snapshot-store.ts";
import { loadDeviceId } from "../device/device-id.ts";
import { RecoveryStore } from "./folder/recovery.ts";
import { saveDoc } from "./folder/save-doc.ts";
import { forgetFolder, readRecent } from "./folder/recent.ts";
import {
  fitted,
  readOpenWindows,
  saveOpenWindows,
  type OpenWindow,
  type WindowBounds,
  type WindowFilling,
} from "./folder/open-windows.ts";
import { windowMemory } from "./folder/window-memory.ts";
import { AWAY_MS, quietToRestart } from "./quiet-restart.ts";
import { LAUNCH_MS, slowCall, startupMark } from "./startup-marks.ts";
import { SessionWatch, heartbeat, poolProbe, watchDns } from "./session-watch.ts";
import { memoryLogger, swapNow, totalGb } from "./memory-now.ts";
import { profileStartup } from "./startup-profile.ts";
import { onGitHub, spaceAbove, spacesIn } from "./folder/spaces.ts";
import { makeStartFolder } from "./folder/new-folder.ts";
import { guarded, trustedSenders, type Handler } from "./ipc.ts";
import { buildMenu } from "./menu.ts";
import {
  BUNDLE_ID,
  DEV_BUNDLE_ID,
  OpenerOffer,
  makeMarkdownOpener,
  markdownOpener,
} from "./default-opener.ts";
import {
  checkNow,
  download,
  restartQuietly,
  restartToUpdate,
  startUpdates,
  showForCheck,
  updateState,
} from "./updater.ts";
import { findLinked, linkTo } from "./folder/anur-links.ts";
import { folderFor } from "./open-file.ts";
import { anurHomeOf, docsIn } from "./folder/carry-doc.ts";
import { offerMoveToApplications } from "./move-to-applications.ts";
import { AgentHub, hookEntry, hostEntry } from "./threads/hub.ts";
import { IndexProcess, indexEntry } from "./index-process/client.ts";
import { MeaningProcess, meaningEntry } from "./meaning/client.ts";
import type { FolderRead } from "./index-process/protocol.ts";
import { loadRead, saveRead } from "./system-saved.ts";
import { TaskHooks, taskHooksRun } from "./claude-plugin/task-hooks.ts";
import { CopilotInstall } from "./agents/copilot-install.ts";
import { OpencodeInstall } from "./agents/opencode-install.ts";
import { GrokInstall } from "./agents/grok-install.ts";
import { switchAgent, type Installs } from "./agents/installs.ts";
import { wireEverywhere } from "./agents/decisions.ts";
import { KiroInstall } from "./agents/kiro-install.ts";
import { agentRowsKept } from "./agents/rows.ts";
import { claudeWatch } from "./agents/claude-watch.ts";
import { SAY_TIMEOUT_MS, sayScript, type Said } from "./check-say.ts";
import { kiroDir } from "../agent/kiro-hook.ts";
import { ReportWatch, listReports, readReport, writeReport } from "./task-reports.ts";
import { codeRepos, looksLikeCode } from "./engineering-offer.ts";
import { SystemReview } from "./system-review.ts";
import {
  appendReview,
  excludedRepos,
  findRepoDirs,
  findRepos,
  hookFileFor,
  includedRepoDirs,
  installPreCommit,
  readReview,
  reviewState,
  readAgainst,
  type AgainstFound,
  type InScope,
} from "@anur/system";
import { AgentChoices, lone, replacesKnown } from "./threads/agent-choices.ts";
import { AnurSocket } from "./threads/anur-socket.ts";
import { Threads } from "./threads/threads.ts";
import { systemName } from "../shared/system-name.ts";

/**
 * The main process stays thin (Architecture, "Processes"): windows, menus,
 * the folder lock and routing checked messages. Parsing, the index and
 * agents run elsewhere.
 */
const here = import.meta.dirname;
const devUrl = process.env.ELECTRON_RENDERER_URL;
const isCheck = Boolean(process.env.ANUR_SCREENSHOT);
/** Check mode: what the page's next right-click menus answer, as if picked (ANUR_SCREENSHOT_POPUP="pin,rename"). */
const checkPopups = isCheck
  ? (process.env.ANUR_SCREENSHOT_POPUP?.split(",").filter(Boolean) ?? [])
  : [];
/** A check run that asks, as a person's open does, before a folder inside a space opens. */
const checkAsks = isCheck && process.env.ANUR_CHECK_ASK === "1";
/** Windows reopen at launch as they were; checks opt in with ANUR_CHECK_RESTORE. */
const restoresWindows = !isCheck || Boolean(process.env.ANUR_CHECK_RESTORE);
const rendererUrl = () =>
  devUrl ?? pathToFileURL(path.join(here, "..", "renderer", "index.html")).href;
const senders = trustedSenders(rendererUrl);

// Two apps from one code: Anur, the signed release people install, and
// Anur Dev, what `pnpm dev` and local builds run. Only the name, profile,
// bundle id and updates differ. Anur's profile is "Anur Desktop", where it
// has always been; Anur Dev keeps its own, so it never touches Anur's data.
// Checks run in a throwaway profile.
const isRelease = app.isPackaged && app.getName() === "Anur";
app.setName(isRelease ? "Anur" : "Anur Dev");
const sharedProfile = path.join(app.getPath("appData"), "Anur Desktop");
/** A check run's own profile, deleted when it quits; none when checks share one. */
const throwawayProfile =
  isCheck && !process.env.ANUR_CHECK_PROFILE
    ? mkdtempSync(path.join(tmpdir(), "anur-check-"))
    : null;
// Profiles left by check runs that crashed or were killed, a day old or more.
if (isCheck)
  for (const name of readdirSync(tmpdir()).filter((n) => n.startsWith("anur-check-"))) {
    const dir = path.join(tmpdir(), name);
    try {
      if (dir !== throwawayProfile && Date.now() - statSync(dir).mtimeMs > 86_400_000)
        rmSync(dir, { recursive: true, force: true });
    } catch {
      // Gone already, or another run's: leave it.
    }
  }
app.setPath(
  "userData",
  isCheck
    ? // ANUR_CHECK_PROFILE lets two check runs share one, to test what is remembered.
      (process.env.ANUR_CHECK_PROFILE ?? throwawayProfile ?? "")
    : isRelease
      ? sharedProfile
      : path.join(app.getPath("appData"), "Anur Dev"),
);

// The log, in ~/Library/Logs/Anur (Anur Dev's own for local builds); a check run's
// in its throwaway profile, so checks never write the person's log.
/** Each window's screenshot for a bug report, taken when Report a Bug was chosen. */
const reportShots = new Map<number, { png: string; at: number }>();
const logFile = startLog(
  isCheck ? path.join(app.getPath("userData"), "logs") : app.getPath("logs"),
  `Anur ${app.getVersion()} started on macOS ${process.getSystemVersion()} (${process.arch})`,
);

// For checks: ANUR_THEME=light or dark overrides the system theme.
const theme = process.env.ANUR_THEME;
if (theme === "light" || theme === "dark") nativeTheme.themeSource = theme;

const windows = new Map<number, BrowserWindow>();
let folders: FolderService;
let journal: Journal;
let appSettings: AppSettingsStore;
let webTabs: WebTabs;
/** Writes the terminal's file again, as when Let agents use Anur's browser changes. */
let rewriteTerminalFile: () => Promise<void> = () => Promise.resolve();
/** Settings → Browser → Let agents use Anur's browser; a check turns it on with ANUR_BROWSER=1. */
const agentBrowserOn = () =>
  isCheck ? process.env.ANUR_BROWSER === "1" : appSettings.get().agentBrowser;
/** Each window's kept web pages, as it last reported them (`web:pages`), checked as its own. */
const keptPages = new Map<number, KeptPage[]>();
/** `anur_web_read` for a chat, on its own group's pages in `win`; refused with the switch off. */
async function readWebFor(
  win: BrowserWindow | undefined,
  thread: string,
  args: unknown,
  use: typeof readForChat = readForChat,
): Promise<ToolAnswer> {
  if (!agentBrowserOn())
    return {
      error:
        "Anur's browser is off for agents (Settings → Browser). Ask the person to switch it on.",
    };
  if (!win || win.isDestroyed()) return { error: "The app has no window open on this folder." };
  return use(win.webContents, keptPages.get(win.webContents.id) ?? [], thread, args).catch(
    (e: unknown) => ({ error: `Anur couldn't use the page: ${String(e)}` }),
  );
}
/** An agent's page, in a tab behind the one in front of `win`: it never moves the person. */
function openWebBehind(
  win: BrowserWindow | undefined,
  url: string,
  by: { thread: string; name: string },
): boolean {
  if (!win || win.isDestroyed() || !agentBrowserOn()) return false;
  send(win, "web:open", { url, behind: true, by });
  return true;
}
/** Usage events, always on; null until the app is ready. */
let usage: Usage | null = null;
/** Live notices from Anur's backend, as a webhook says an issue changed (AnurService's RealtimeStack). */
let live: LiveEvents | null = null;
/** Plugins from Anur's feed (Plugins and Git mock). */
let plugins: Plugins;
/** Actions an agent asked the page to run, waiting on its answer, by request ID. */
const actionsAsked = new Map<string, (r: { ok: boolean; says: string }) => void>();

/** Run one of the app's actions in a window, as the person's click would (`anur_run_action`). */
function askAction(
  win: BrowserWindow,
  call: { action: string; value: string | null; text: string | null; boxes: string[] },
): Promise<{ ok: boolean; says: string }> {
  return new Promise((resolve) => {
    const id = randomBytes(8).toString("hex");
    const timer = setTimeout(() => {
      actionsAsked.delete(id);
      resolve({ ok: false, says: "The app didn't answer." });
    }, 5000);
    actionsAsked.set(id, (r) => {
      clearTimeout(timer);
      resolve(r);
    });
    send(win, "actions:run", { id, ...call });
  });
}
/** Voice mode: hearing and speaking, their models fetched behind the app. */
let voice: Voice | null = null;
/** Voice mode's calls, as Anur Connect answers the web map's too (voice/voice-calls.ts). */
const voiceOf = voiceCalls(() => voice);
/** Ends the startup profile, which must not be running while voice's models are (startup-profile.ts). */
let endStartupProfile: () => void = () => undefined;
/** What each voice chat was last told of the map: told again only when it changes (shared/voice-ask.ts). */
const told = voiceTold();
const newly = told.newly;
/** The folders' task trackers, such as Linear, and the headings kept in step with them. */
let trackers: Trackers;
/**
 * A new issue's description, from the box it's made from: where it sits, its
 * text and its parent's, and the https Anur link back to it (core's `issueDescription`).
 */
async function describeIssue(
  folder: string,
  from: { doc: string; text: string; path: string[] },
): Promise<string> {
  const tree = buildSectionTree(from.text, { fileName: path.basename(from.doc) });
  const index = tree.sections.findIndex(
    (s) => s.path.length === from.path.length && s.path.every((p, i) => p === from.path[i]),
  );
  if (index <= 0) return "";
  const link = await linkTo(folder, from.doc, from.path.at(-1) ?? null).catch(() => null);
  return issueDescription(from.text, tree, index, link);
}
/** What a new issue starts with: the box's description and its status, so the sync doesn't take Linear's default back. */
async function newIssueFrom(
  folder: string,
  from: { doc: string; text: string; path: string[] },
): Promise<TrackerNew | undefined> {
  const description = await describeIssue(folder, from).catch(() => "");
  const status = statusAt(from.text, path.basename(from.doc), from.path);
  const more: TrackerNew = {
    ...(description ? { description } : {}),
    ...(status ? { status } : {}),
  };
  return Object.keys(more).length ? more : undefined;
}
/** Where a folder's last agreed issue fields live, on this Mac: never in the folder. */
const trackerAgreedFile = (folder: string) =>
  path.join(
    app.getPath("userData"),
    "tracker-sync",
    `${createHash("sha256").update(folder).digest("hex").slice(0, 32)}.json`,
  );
/** How often a folder's linked issues are read again while it's open. */
const TRACKER_EVERY_MS = 5 * 60_000;
/** With live notices coming, how long a folder's issues may go unread. */
const LIVE_BACKSTOP_MS = 30 * 60_000;
/** Each folder's plugins' last status, for a window that asks after they reported. */
const pluginStatuses = new Map<string, Map<string, PluginStatusView>>();
let device: string | null = null;
/** The doc each window shows, so leaving it ends its typing session. */
const shownDoc = new Map<number, string>();
/** Section IDs and versions (2.21), one writer per open folder; none for a read-only folder. */
const versions = new Map<string, HomeVersions>();
/** The folder a doc's map layout and ink live in: its home's, once located (18.15.4). */
const homeDir = (folder: string, ids: HomeVersions, doc: string) =>
  path.join(folder, ids.homeOfDoc(doc));
/** Section IDs and history, kept in each doc's home beneath the folder (18.15.2). */
/**
 * Docs copied in from another Anur folder (another window, or Finder) bring
 * their threads and the rest of what Anur kept on them there.
 */
async function carryCopied(folder: FolderState, pairs: readonly { from: string; to: string }[]) {
  const ids = versionsFor(folder);
  if (!ids) return;
  for (const { from, to } of pairs)
    for (const inside of await docsIn(from)) {
      const src = inside ? path.join(from, inside) : from;
      const home = await anurHomeOf(src);
      if (!home) continue;
      await ids.adopt(inside ? `${to}/${inside}` : to, home).catch((e: unknown) => {
        logLine("warn", "copy", `threads not carried for ${to}: ${String(e)}`);
      });
    }
}

/**
 * Headings gone from a doc (11.1), tidied without asking: what only had its
 * history goes, and threads move to the section it most likely became, else
 * to the doc. Run when a doc is opened and after a change made outside Anur,
 * never mid-typing, when a cut heading may be pasted back.
 */
async function tidyOrphans(folder: FolderState, rel: string, text: string): Promise<void> {
  const v = versionsFor(folder);
  const t = threadsFor(folder);
  if (!v || !t || folder.mode !== "writable" || !folder.docs.includes(rel)) return;
  if (!(await tidyGone(v, t, rel, text))) return;
  // The windows on this doc show its threads where they are now.
  const views = await t.list(rel, text);
  for (const [id, win] of windows)
    if (folders.current(id)?.path === folder.path)
      for (const thread of views) send(win, "thread:event", { kind: "thread", path: rel, thread });
}

function versionsFor(folder: FolderState): HomeVersions | null {
  if (!device || folder.mode !== "writable") return null;
  let v = versions.get(folder.path);
  if (!v) {
    v = new HomeVersions(folder.path, device, {
      onError: (e) => {
        console.error("Anur couldn't record section versions:", e);
      },
      memoryFor: (home) => lastSavedIn(app.getPath("userData"), home),
      recording: () => appSettings.get().features.history,
    });
    versions.set(folder.path, v);
  }
  return v;
}
/** The index process, where plugins read folders; started when first asked (group 20). */
/**
 * The last read of each folder's system, so the System tab opens at once:
 * kept until a watcher sees a change or the person's review changes.
 */
const systemReads = new Map<string, { plugins: string; read: Promise<FolderRead> }>();
/** Tell a folder's windows to read the system again. */
const systemNotify = (changed: string) => {
  for (const win of windows.values())
    if (folders.current(win.webContents.id)?.path === changed) send(win, "system:changed", {});
};
const systemChanged = (changed: string) => {
  systemReads.delete(changed);
  systemNotify(changed);
};
const indexProcess = new IndexProcess(indexEntry(here), systemChanged);
/** Search by meaning: the model and its files ship beside the app, not in its bundle. */
const meaningFiles = app.isPackaged
  ? path.join(process.resourcesPath, "meaning")
  : path.join(app.getAppPath(), "build", "meaning");
/** The model, its runtime and this Mac's index: also read by `/anur` with Anur closed. */
const meaningAt = {
  model: path.join(meaningFiles, "model"),
  onnx: app.isPackaged
    ? path.join(meaningFiles, "node_modules", "onnxruntime-node")
    : path.join(app.getAppPath(), "node_modules", "onnxruntime-node"),
  store: path.join(app.getPath("userData"), "meaning"),
};
/** Voice's hearing with macOS's own speech model (scripts/apple-hear.mjs); none on Windows. */
const appleHear =
  process.platform === "darwin"
    ? app.isPackaged
      ? path.join(process.resourcesPath, "apple-hear", "anur-hear")
      : path.join(app.getAppPath(), "build", "apple-hear", "anur-hear")
    : null;
const meaning = new MeaningProcess(
  meaningEntry(here),
  { model: meaningAt.model, onnx: meaningAt.onnx },
  meaningAt.store,
);
meaning.onSearch = (r) => {
  usage?.track("perf.search", r);
};
/** New task reports in a folder reach its windows (group 21). */
const reportWatch = new ReportWatch((changed) => {
  for (const win of windows.values())
    if (folders.current(win.webContents.id)?.path === changed) send(win, "tasks:changed", {});
  againstSoon(changed);
});

const execFileP = promisify(execFile);
const againstRunning = new Set<string>();
/**
 * "Against" (24.1): a new task report is checked once against the decisions
 * on what it touched, by the person's own agent in a short session of its
 * own, and only when some decisions are in scope. Reports over two hours
 * old aren't checked, so opening a folder never asks about old work.
 */
function againstSoon(folderPath: string): void {
  if (!pluginsOn(folderPath).includes("engineering") || againstRunning.has(folderPath)) return;
  againstRunning.add(folderPath);
  void checkAgainst(folderPath)
    .catch((e: unknown) => {
      console.error("Anur couldn't check the task against decisions:", e);
    })
    .finally(() => againstRunning.delete(folderPath));
}

async function checkAgainst(folderPath: string): Promise<void> {
  const folder = [...windows.keys()]
    .map((id) => folders.current(id))
    .find((f) => f?.path === folderPath);
  const t = folder ? threadsFor(folder) : null;
  if (!folder || !t || !device) return;
  for (const r of listReports(folderPath, 10)) {
    if (r.against !== undefined || Date.now() - Date.parse(r.endedAt) > 2 * 3600_000) continue;
    const { stdout } = await execFileP(
      process.execPath,
      [path.join(here, "system-cli.js"), "against-prompt", folderPath, r.id],
      {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        timeout: 120_000,
        maxBuffer: 16 * 1024 * 1024,
      },
    );
    const asked = JSON.parse(stdout) as { inScope: InScope[]; prompt: string | null };
    let found: AgainstFound[] = [];
    if (asked.prompt) {
      const answer = await t.askOnce(asked.prompt).catch(() => null);
      // No answer: checked again on the next change, not marked as clean.
      if (answer === null) continue;
      found = readAgainst(answer, asked.inScope).map((f) => {
        // The agent cites the diff's path, from the repo; the report's are from the folder.
        const cited = f.file;
        const line = cited
          ? r.lines.find((l) => l.file === cited || l.file.endsWith(`/${cited}`))
          : undefined;
        return { ...f, file: line?.file ?? f.file };
      });
    }
    writeReport(folderPath, { ...r, against: found });
    const store = committedFor(folderPath, device);
    for (const f of found) {
      const repo = r.lines.find((l) => l.file === f.file)?.repo ?? r.lines[0]?.repo ?? "";
      await store.noteAgainst(repo, {
        target: f.target,
        task: r.id,
        file: f.file,
        line: f.line,
        why: f.why,
        confidence: f.confidence,
        status: f.status,
      });
    }
  }
}
// A low disk makes macOS offload iCloud files again: fetch open folders' files back now and then.
setInterval(() => {
  for (const id of windows.keys()) {
    const f = folders.current(id);
    if (f) void fetchOffloaded(f.path).catch(() => undefined);
  }
}, 10 * 60_000).unref();
/** Claude's names for the system's groups, asked on the person's own agent (20.6). */
const systemReview = new SystemReview(systemChanged);
// This Mac's copies of iCloud folders' .anur files, read when macOS has offloaded the files.
const anurCopies = path.join(app.getPath("userData"), "anur-copies");
keepAnurCopiesIn(anurCopies);
// Spaces in a synced ~/Documents or ~/Desktop get copies too, once one opens there.
onSyncedHome((synced) => {
  keepAnurCopiesIn(anurCopies, synced);
});
/** The agent host, shared by every window; started when a thread first needs it (3.1). */
let choices: AgentChoices;
const hub = new AgentHub(
  hostEntry(here),
  (status) => {
    for (const win of windows.values()) send(win, "agent:status", status);
  },
  (agent, options) => {
    rememberChoices(agent, options);
  },
  (e) => {
    for (const win of windows.values()) send(win, "agent:auth", e);
  },
);
/** An agent's choices changed: keep them, and tell every window. */
function rememberChoices(agent: AgentId, options: SessionOption[]) {
  // None read, as from an agent not signed in yet: the next ask reads them again.
  if (options.length === 0) {
    probed.delete(agent);
    return;
  }
  // A lone model from a session that opened early never replaces the list already known.
  if (!replacesKnown(choices.get(agent), options)) return;
  void choices.set(agent, options);
  for (const win of windows.values()) send(win, "agent:options", { agent, options });
}
/** The socket Anur's MCP tools reach it over, in a folder only this account can open (3.12). */
const anurSocket = new AnurSocket(mkdtempSync(path.join(tmpdir(), "anur-")));
/** Copied images pasted into a message wait here until it is sent; removed on quit. */
const pastedImages = mkdtempSync(path.join(tmpdir(), "anur-pasted-"));
/** Past chats written out to attach; each is copied into the folder when sent. */
const pastedChats = mkdtempSync(path.join(tmpdir(), "anur-chats-"));
/** Where each agent keeps its chats on this Mac. */
const chatHomes = (): Record<ChatAgent, string> => ({
  "claude-code": claudeHome().claudeDir,
  kiro: path.join(homedir(), ".kiro"),
});
const AGENT_NAME: Record<ChatAgent, string> = { "claude-code": "Claude Code", kiro: "Kiro" };
/** The Claude export last opened, read once, so picking from it is quick. */
let openExport: { zip: string; chats: ExportChat[] } | null = null;
void anurSocket.start().catch((e: unknown) => {
  console.error("Anur's tool socket didn't start; threads run without Anur's tools:", e);
});
/** Anur in the person's Claude Code (group 6); set up once the app is ready. */
let claudeSkill: ClaudeSkill | null = null;
/** Anur in the person's Kiro: hook, skill and MCP server, while Kiro is switched on. */
let kiroInstall: KiroInstall | null = null;
/** Anur in each agent that runs threads, while it's switched on; set up once the app is ready. */
let installs: Installs | null = null;
/** The `anur` Claude Code plugin with the task hooks (group 21). */
let taskHooks: TaskHooks | null = null;
/** Whether the person turned down making Anur the opener for Markdown files. */
const openerOffer = () => new OpenerOffer(app.getPath("userData"));

/** The front window, and the folder it shows. */
function front() {
  const win = BrowserWindow.getFocusedWindow() ?? [...windows.values()][0] ?? null;
  const folder = win ? folders.current(win.webContents.id) : null;
  return win && folder ? { win, folder } : null;
}

/**
 * Group 6: the terminal token and its file (6.4), the tools an agent in a
 * terminal reaches (6.5 to 6.9), and the check of the installed skill on
 * every launch (6.3).
 */
async function startClaudeSkill(): Promise<void> {
  const support = app.getPath("userData");
  const terminalFile = path.join(support, "agent", "terminal.json");
  claudeSkill = new ClaudeSkill({
    stateFile: path.join(support, "claude-skill.json"),
    ...claudeHome(),
    release: isRelease,
    claude: async () => findClaude(await loginPath()),
    entry: {
      type: "stdio",
      command: process.execPath,
      args: [path.join(here, "mcp-server.js")],
      env: { ELECTRON_RUN_AS_NODE: "1", ANUR_TERMINAL: terminalFile },
    },
  });
  kiroInstall = new KiroInstall({
    dir: kiroDir(app.getPath("userData")),
    node: process.execPath,
    hook: hookEntry(here),
    kiro: async () => findKiro(await loginPath()),
    mcp: {
      type: "stdio",
      command: process.execPath,
      args: [path.join(here, "mcp-server.js")],
      env: { ELECTRON_RUN_AS_NODE: "1", ANUR_TERMINAL: terminalFile },
    },
    skillFiles: SKILL_FILES,
    release: isRelease,
  });
  // The script repos' pre-commit hooks call, pointing at this app (23.6).
  void writeShim({
    app: process.execPath,
    cli: path.join(here, "system-cli.js"),
    release: isRelease,
  }).catch((e: unknown) => {
    console.error("Anur couldn't write its pre-commit script:", e);
  });
  taskHooks = new TaskHooks({
    dir: path.join(support, "claude-plugin"),
    stateFile: path.join(support, "task-hooks.json"),
    claudeDir: claudeHome().claudeDir,
    release: isRelease,
    claude: async () => findClaude(await loginPath()),
    node: process.execPath,
    cli: path.join(here, "system-cli.js"),
  });
  const kiro = kiroInstall;
  installs = {
    "claude-code": {
      // Not installed yet: nothing to put Anur into; the next launch after it is installed does.
      add: async () => {
        if (!claudeSkill || !taskHooks || !(await claudeSkill.status()).claude) return;
        if (!(await claudeSkill.state()).added) await claudeSkill.add();
        if (taskHooksRun() && !(await taskHooks.status()).added) await taskHooks.add();
      },
      remove: async () => {
        await claudeSkill?.remove();
        await taskHooks?.remove();
      },
      check: async () => {
        await installs?.["claude-code"].add();
        return [];
      },
    },
    kiro,
    copilot: new CopilotInstall({
      dir: copilotDir(app.getPath("userData")),
      node: process.execPath,
      hook: hookEntry(here),
      copilot: async () => findCopilot(await loginPath()),
      mcp: {
        type: "stdio",
        command: process.execPath,
        args: [path.join(here, "mcp-server.js")],
        env: { ELECTRON_RUN_AS_NODE: "1", ANUR_TERMINAL: terminalFile },
      },
      skillFiles: SKILL_FILES,
      release: isRelease,
    }),
    opencode: new OpencodeInstall({
      opencode: async () => findOpencode(await loginPath()),
      mcp: {
        type: "stdio",
        command: process.execPath,
        args: [path.join(here, "mcp-server.js")],
        env: { ELECTRON_RUN_AS_NODE: "1", ANUR_TERMINAL: terminalFile },
      },
      skillFiles: SKILL_FILES,
      release: isRelease,
      warn: (m) => {
        logLine("warn", "agents", m);
      },
    }),
    grok: new GrokInstall({
      grok: async () => findGrok(await loginPath()),
      mcp: {
        type: "stdio",
        command: process.execPath,
        args: [path.join(here, "mcp-server.js")],
        env: { ELECTRON_RUN_AS_NODE: "1", ANUR_TERMINAL: terminalFile },
      },
      skillFiles: SKILL_FILES,
      release: isRelease,
    }),
  };
  const token = anurSocket.issue(
    terminalHandler({
      front: () => {
        const f = front();
        return f
          ? { folder: f.folder.path, docs: f.folder.docs, webContentsId: f.win.webContents.id }
          : null;
      },
      // Every window's folder, the front one first: a decision goes to the one holding the session.
      openFolders: () => {
        const first = front()?.win;
        return [...windows.values()]
          .sort((a, b) => Number(b === first) - Number(a === first))
          .flatMap((w) => {
            const f = folders.current(w.webContents.id);
            return f ? [{ folder: f.path, docs: f.docs }] : [];
          });
      },
      // The same tools as with Anur closed (claude-skill/threads-tools.ts), on the front window's folder.
      ...threadsTools(
        () => {
          const at = front();
          const threads = at ? threadsFor(at.folder) : null;
          return at && threads ? { folder: at.folder, threads } : null;
        },
        {
          createdBy,
          // The map shows them at once, all together; an owner new to the folder was added by name.
          marked: (rel, owners) => {
            const at = front();
            if (!at) return;
            send(at.win, "map:marks-changed", { path: rel });
            if (owners) send(at.win, "people:changed", {});
          },
          created: async () => {
            const at = front();
            const now = at ? await folders.refresh(at.win.webContents.id) : null;
            if (at && now) send(at.win, "folder:changed", now);
          },
          open: (rel, section, view) => {
            const win = front()?.win;
            if (!win) return false;
            if (win.isMinimized()) win.restore();
            win.focus();
            void openDocIn(win, rel, section, view);
            return true;
          },
        },
      ),
      // As an in-app chat's call, on the doc shown as its map first (2026-12-12).
      runAction: async (webContentsId, rel, call) => {
        const win = [...windows.values()].find((w) => w.webContents.id === webContentsId);
        if (!win) return { ok: false, says: "The app has no window open on this folder." };
        const noBox = (says: string) => /^No one box|needs a box/.test(says);
        if (shownDoc.get(webContentsId) === rel) {
          const done = await askAction(win, call);
          if (done.ok || !noBox(done.says)) return done;
        }
        // Shown as its map: the map names its boxes once it has drawn them, so asked until then.
        await openDocIn(win, rel, null, "map");
        const until = Date.now() + 5000;
        for (;;) {
          await new Promise((r) => setTimeout(r, 150));
          if (shownDoc.get(webContentsId) !== rel && Date.now() < until) continue;
          const done = await askAction(win, call);
          if (done.ok || !noBox(done.says) || Date.now() >= until) return done;
        }
      },
      // A file outside the front folder, or behind a link, opens as Finder opens it.
      openFile: (file, section) => openMarkdownFile(file, section),
      // A terminal's agent has no chat in Anur: its pages share one group.
      readWeb: (webContentsId, args) => readWebFor(windows.get(webContentsId), "terminal", args),
      actWeb: (webContentsId, args) =>
        readWebFor(windows.get(webContentsId), "terminal", args, actForChat),
      openWeb: (webContentsId, url) =>
        openWebBehind(windows.get(webContentsId), url, { thread: "terminal", name: "Claude Code" }),
      shown: () => {
        const at = front();
        return at
          ? { folder: at.folder.path, doc: shownDoc.get(at.win.webContents.id) ?? null }
          : null;
      },
      committed: (base) => storeFor(base, device ?? "terminal"),
      me: () => {
        const at = front();
        return personName(at?.folder.path ?? homedir(), appSettings.get().name);
      },
    }),
  );
  try {
    await anurSocket.start();
    rewriteTerminalFile = () =>
      writeTerminalFile(terminalFile, anurSocket.path, token, meaningAt, agentBrowserOn());
    await rewriteTerminalFile();
    if (isCheck) console.log(`terminal-file: ${terminalFile}`);
  } catch (e) {
    console.error("Anur couldn't open its tools to a terminal:", e);
  }
  const hooksRepaired = await taskHooks.check().catch(() => []);
  if (hooksRepaired.length > 0)
    console.log(`Anur brought its task hooks up to date: ${hooksRepaired.join(", ")}.`);
  const repaired = await claudeSkill.check().catch(() => []);
  if (repaired.length > 0)
    console.log(`Anur brought its Claude Code skill up to date: ${repaired.join(", ")}.`);
  // Every agent switched on has Anur in it, put back where it no longer matches.
  if (!isCheck)
    for (const id of appSettings.get().agents) {
      if (!runsThreads(id)) continue;
      const fixed = await installs[id].check().catch((e: unknown) => {
        logLine("warn", "agents", `${AGENTS[id].name}: ${(e as Error).message}`);
        return [];
      });
      if (fixed.length > 0)
        logLine("info", "agents", `${AGENTS[id].name} brought up to date: ${fixed.join(", ")}`);
    }
  // And each has the decisions kept for everywhere; one switched off, none of them.
  if (!isCheck) await rewireDecisions(appSettings.get().agents);
}

/** Every look for Claude Code passes through here (agents/claude-watch.ts). */
const noteClaude = claudeWatch({
  log: (level, line) => {
    logLine(level, "agents", line);
  },
  changed: () => {
    for (const win of windows.values()) send(win, "agents:changed", {});
  },
  on: () => appSettings.get().agents.includes("claude-code"),
  sync: () => syncAgent("claude-code", true),
  reconnect: () => {
    if (hub.status("claude-code").connected === false) void hub.connect("claude-code");
  },
});

/**
 * An agent switched on has Anur in it, and one switched off has none of it:
 * its install (`installs`: the /anur skill and Anur's tools, and for some a
 * guard or Claude Code's task hooks), then the decisions kept for everywhere
 * in its user-level file (`agents/decisions.ts`).
 */
async function syncAgent(id: AgentId, on: boolean): Promise<void> {
  if (!installs) return;
  await switchAgent({ installs, was: appSettings.get().agents, rewire: rewireDecisions }, id, on);
}

/** Decisions kept for everywhere, in what each agent in `on` reads and out of the rest (18.3). */
function wireDecisions(entries: readonly CommittedEntry[], on: readonly AgentId[]): void {
  const changed = wireEverywhere(entries, on);
  if (changed.length > 0) logLine("info", "agents", `decisions written: ${changed.join(", ")}`);
}

/** The same, read afresh: when an agent is switched on or off, and on launch. */
async function rewireDecisions(on: readonly AgentId[]): Promise<void> {
  try {
    const home = homedir();
    wireDecisions(await storeFor(home, device ?? "terminal").current(home), on);
  } catch (e) {
    logLine("warn", "agents", `decisions not written: ${(e as Error).message}`);
  }
}

/** Agents whose choices were read this run, or are being read; once per run is enough. */
const probed = new Set<AgentId>();
/** When each was last asked, so a lone model known is asked about again, not at every call. */
const probedAt = new Map<AgentId, number>();
const probeFolder = () => {
  const dir = path.join(app.getPath("userData"), "agent", "empty");
  mkdirSync(dir, { recursive: true });
  return dir;
};
/** Each folder's threads, so a reply reaches the windows showing that folder. */
const threads = new Map<string, Threads>();
/** Whether each folder holds code repos, read once per opening. */
const holdsCode = new Map<string, boolean>();
/** The plugins on for a folder: Engineering whenever it holds code repos, with no switch. */
function pluginsOn(folderPath: string): string[] {
  let code = holdsCode.get(folderPath);
  if (code === undefined) {
    code = codeRepos(folderPath) > 0;
    holdsCode.set(folderPath, code);
  }
  return FIRST_PARTY.map((p) => p.manifest.id).filter((id) => id === "engineering" && code);
}

/** Main's plugin host for each folder: it keeps main's points (context providers, surfaces). */
const pluginHosts = new Map<string, PluginHost>();

async function syncPlugins(folderPath: string): Promise<PluginHost> {
  let host = pluginHosts.get(folderPath);
  if (!host) {
    host = new PluginHost("main");
    pluginHosts.set(folderPath, host);
  }
  const want = new Set(pluginsOn(folderPath));
  for (const p of host.plugins()) if (!want.has(p.manifest.id)) await host.unload(p.manifest.id);
  const have = new Set(host.plugins().map((p) => p.manifest.id));
  for (const id of want) {
    const p = pluginById(id);
    if (p && !have.has(id))
      await host.load(p).catch((e: unknown) => {
        if (e instanceof PluginRefused) console.error(`Anur couldn't load ${id}:`, e.message);
        else throw e;
      });
  }
  return host;
}

async function pluginHostFor(folderPath: string): Promise<PluginHost> {
  return pluginHosts.get(folderPath) ?? syncPlugins(folderPath);
}

/**
 * Decisions committed with the folder (18.9), written where a doc lives and
 * read through the opened folder alone (18.14): its own and every home a
 * plugin names, such as each repo of a system.
 */
/** Defaults for every argument before the last, so a store can name only its sides. */
function storeFor(base: string, dev: string): CommittedDecisions {
  return new CommittedDecisions(
    base,
    dev,
    undefined,
    undefined,
    undefined,
    undefined,
    (entries) => {
      wireDecisions(entries, appSettings.get().agents);
    },
    () => {
      edgeSidesSoon(base);
    },
  );
}

/** A new doc's owner and day (people): the person's handle, else their name. */
async function createdBy(folderPath: string): Promise<CreatedProperties> {
  const handle = await personIn(folderPath).catch(() => null);
  return {
    owner: handle ?? (await personName(folderPath, appSettings.get().name)),
    created: today(),
  };
}

/**
 * Whether threads may run on this path: a doc in the folder, the whole
 * folder's virtual doc, or the system map's where the engineering plugin is on (29.1).
 */
function threadable(folder: { path: string; docs: readonly string[] }, rel: string): boolean {
  return (
    folder.docs.includes(rel) ||
    rel === FOLDER_DOC ||
    (rel === SYSTEM_DOC && pluginsOn(folder.path).includes("engineering"))
  );
}

/** The part IDs of the folder's last system read, or null before one (18.2). */
function partsRead(folderPath: string): ReadonlySet<string> | null {
  const saved = lastParts.get(folderPath);
  return saved ?? null;
}
const lastParts = new Map<string, Set<string>>();
/** Each folder's map as last read: where a box sits and what each line joins (29.8). */
const systemShapes = new Map<string, SystemShape>();

function shapeOf(
  sections: readonly { id: string; path: string[]; text: string; parent: string | null }[],
  edges: readonly {
    id: string;
    from: string;
    to: string;
    label: string;
    aliases?: string[] | undefined;
  }[],
): SystemShape {
  const parents = new Map(sections.map((x) => [x.id, x.parent] as const));
  const byId = new Map(sections.map((x) => [x.id, x] as const));
  const repoDir = new Map<string, string>();
  const dirs = new Map<string, string>();
  for (const x of sections) {
    let at: string | null | undefined = x.id;
    while (at && !at.startsWith("repo:")) at = parents.get(at);
    const repo = at ? byId.get(at) : undefined;
    if (repo?.path[0] !== undefined) repoDir.set(x.id, repo.path[0] === "." ? "" : repo.path[0]);
    // A part's text names its build file, from the opened folder: "stack in api/bin/app.ts".
    const file = x.id.startsWith("part:") ? / in (.+)$/.exec(x.text)?.[1] : undefined;
    if (file) dirs.set(x.id, path.posix.dirname(file) === "." ? "" : path.posix.dirname(file));
  }
  return {
    parents,
    repoDir,
    names: new Map(sections.map((x) => [x.id, x.path.at(-1) ?? x.id] as const)),
    dirs,
    edges: edges.map((e) => ({
      id: e.id,
      from: e.from,
      to: e.to,
      label: e.label,
      aliases: e.aliases ?? [],
    })),
  };
}

type HookTroubleRow = { repo: string; why: string; fix: boolean };
const hookChecks = new Map<string, { at: number; rows: HookTroubleRow[]; running: boolean }>();
/**
 * Repos whose hook isn't rebuilding their `CLAUDE.md` block (23.8), read by
 * the headless CLI in its own process; the last answer at once, a fresh one
 * at most every 30 s, and the tab told when it changes.
 */
function hookTroubles(folderPath: string): HookTroubleRow[] {
  const known = hookChecks.get(folderPath);
  if (known && (known.running || Date.now() - known.at < 30_000)) return known.rows;
  const rows = known?.rows ?? [];
  hookChecks.set(folderPath, { at: known?.at ?? 0, rows, running: true });
  execFile(
    process.execPath,
    [path.join(here, "system-cli.js"), "hooks", folderPath],
    { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, timeout: 120_000 },
    (err, stdout) => {
      let fresh = rows;
      if (!err)
        try {
          fresh = JSON.parse(stdout) as HookTroubleRow[];
        } catch {
          fresh = rows;
        }
      hookChecks.set(folderPath, { at: Date.now(), rows: fresh, running: false });
      if (JSON.stringify(fresh) !== JSON.stringify(rows)) systemNotify(folderPath);
    },
  );
  return rows;
}

const sidesTimers = new Map<string, NodeJS.Timeout>();
const sidesRead = new Set<string>();
/**
 * Each repo's `CLAUDE.local.md` lists decisions on its calls kept at the
 * other end (23.10), written by the headless CLI in its own process, since
 * reading every repo's calls takes seconds; at most once a second per folder.
 */
function edgeSidesSoon(folderPath: string): void {
  if (!pluginsOn(folderPath).includes("engineering")) return;
  clearTimeout(sidesTimers.get(folderPath));
  sidesTimers.set(
    folderPath,
    setTimeout(() => {
      sidesTimers.delete(folderPath);
      execFile(
        process.execPath,
        [path.join(here, "system-cli.js"), "edge-sides", folderPath],
        { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, timeout: 120_000 },
        (err) => {
          if (err) console.error("Anur couldn't list decisions on calls:", err.message);
        },
      );
    }, 1000),
  );
}

/**
 * Decisions kept on a moved doc or its sections are kept on it at its new path, as its
 * chats and history are: they're stored by path (`section:<doc>#<section>`), so a move,
 * in Anur or outside it, would leave them on a doc that isn't there.
 */
/**
 * What follows a doc when it moves, however it moved: a drag or rename in Anur
 * (`file:move`) or a move seen on disk, as by an agent's mv. Its ID and history
 * have moved already. Something new main keeps by a doc's path follows here; the
 * window's own follow is `followMoved` in App.tsx (`layout/doc-moves.ts`).
 */
async function followMoves(folder: FolderState, docs: readonly Move[]) {
  threadsFor(folder)?.moved(docs);
  await decisionsFollow(folder.path, docs);
}

async function decisionsFollow(folderPath: string, docs: readonly Move[]): Promise<void> {
  if (!device || docs.length === 0) return;
  const store = committedFor(folderPath, device);
  for (const e of await store.collected().catch(() => [])) {
    const to = movedScope(e.scope, e.home, docs);
    if (to) await store.revise(e.home, e.id, { scope: to });
  }
}

function committedFor(folderPath: string, device: string) {
  const store = storeFor(folderPath, device);
  return {
    keep: store.keep.bind(store),
    drop: store.drop.bind(store),
    revise: store.revise.bind(store),
    keepFor: store.keepFor.bind(store),
    noteAgainst: store.noteAgainst.bind(store),
    collected: async () => {
      const host = await pluginHostFor(folderPath);
      const homes = await Promise.all(
        host.decisionHomes().map((h) => h.homes(folderPath).catch(() => [] as string[])),
      );
      return store.all(homes.flat());
    },
  };
}

/**
 * Each edge's decisions and kept findings (23.10), from every repo in the
 * system: one kept by the caller's repo and one by the provider's both show
 * on the same line.
 */
async function edgeDecisions(folderPath: string) {
  const out = new Map<
    string,
    {
      id: string;
      kind: "decision" | "finding";
      text: string;
      who: string | null;
      repo: string;
      private?: boolean;
    }[]
  >();
  if (!device) return out;
  const all = await committedFor(folderPath, device)
    .collected()
    .catch(() => []);
  for (const e of all) {
    if (!e.scope.startsWith("edge:") || isWorkRule(e)) continue;
    const edge = e.scope.slice("edge:".length);
    const list = out.get(edge) ?? [];
    list.push({
      id: e.id,
      kind: e.kind,
      text: e.kind === "decision" ? e.decision : e.claim,
      who: e.kind === "decision" ? e.who : null,
      repo: e.home,
      ...(e.local === true ? { private: true } : {}),
    });
    out.set(edge, list);
  }
  return out;
}

function threadsFor(folder: FolderState): Threads | null {
  const ids = versionsFor(folder);
  if (!device || !ids) return null;
  let t = threads.get(folder.path);
  if (!t) {
    t = new Threads({
      folder: folder.path,
      device,
      // An agent's marks on a linked task reach its tracker in seconds, as the page's do.
      marksWritten: (_rel, text) => {
        if (text.includes("](https://")) trackers.soon(folder.path);
      },
      newIssue: async (rel, text, at) => {
        const made = await trackers.createInHome(
          folder.path,
          at.at(-1) ?? "Task",
          await newIssueFrom(folder.path, { doc: rel, text, path: [...at] }),
        );
        return made.url;
      },
      appSupport: app.getPath("userData"),
      localChats: pastedChats,
      hub,
      hookScript: hookEntry(here),
      node: process.execPath,
      // The system map's virtual doc (29.1): its IDs are the boxes' own.
      locate: (rel, text) =>
        rel === SYSTEM_DOC
          ? Promise.resolve(systemLocated(text))
          : rel === FOLDER_DOC
            ? Promise.resolve(folderLocated(text))
            : ids.locate(rel, text),
      anurDirOf: (doc) => ids.anurDirOf(doc),
      relOf: (doc) =>
        doc === SYSTEM_DOC_ID
          ? Promise.resolve(SYSTEM_DOC)
          : doc === FOLDER_DOC_ID
            ? Promise.resolve(FOLDER_DOC)
            : ids.relOf(doc),
      systemShape: () => systemShapes.get(folder.path) ?? null,
      anurDirs: () => ids.anurDirs(),
      committed: committedFor(folder.path, device),
      liveParts: () => partsRead(folder.path),
      emit: (event) => {
        for (const [id, win] of windows) {
          if (folders.current(id)?.path === folder.path) send(win, "thread:event", event);
        }
      },
      defaultAgent: () => appSettings.get().defaultAgent,
      runAction: (call) => {
        const win = [...windows].find(([id]) => folders.current(id)?.path === folder.path)?.[1];
        return win
          ? askAction(win, call)
          : Promise.resolve({ ok: false, says: "The app has no window open on this folder." });
      },
      namesChats: true,
      rememberOptions: rememberChoices,
      knownOptions: (agent) => choices.get(agent),
      voiceOn: () => (isCheck ? process.env.ANUR_VOICE === "1" : appSettings.get().voice),
      browserOn: agentBrowserOn,
      readWeb: (thread, args) =>
        readWebFor(
          [...windows].find(([id]) => folders.current(id)?.path === folder.path)?.[1],
          thread,
          args,
        ),
      actWeb: (thread, args) =>
        readWebFor(
          [...windows].find(([id]) => folders.current(id)?.path === folder.path)?.[1],
          thread,
          args,
          actForChat,
        ),
      openWeb: (url, by) =>
        openWebBehind(
          [...windows].find(([id]) => folders.current(id)?.path === folder.path)?.[1],
          url,
          by,
        )
          ? { ok: true, says: `Opened ${url} in a tab in Anur, behind the one the person is on.` }
          : !agentBrowserOn()
            ? {
                ok: false,
                says: "Anur's browser is off for agents (Settings → Browser). Ask the person to switch it on.",
              }
            : { ok: false, says: "The app has no window open on this folder." },
      mcp: { socket: anurSocket, script: path.join(here, "mcp-server.js") },
      features: () => appSettings.get().features,
      plugins: {
        ids: () => pluginsOn(folder.path),
        context: async (rel, section) => {
          const host = await pluginHostFor(folder.path);
          return Promise.all(
            host.contextProviders().map(async (c) => ({
              label: c.label,
              lines: await c.provide({ folder: folder.path, doc: rel, section }).catch(() => []),
            })),
          );
        },
        standard: async () => {
          const installed = await plugins.installed();
          const on = await plugins.onIn(folder.path);
          return on.flatMap((id) => {
            const p = installed[id];
            if (!p || !plugins.isRunning(folder.path, id)) return [];
            const status = pluginStatuses.get(folder.path)?.get(id)?.text ?? null;
            return [{ id, name: p.name, what: p.what, status, actions: p.actions }];
          });
        },
        act: (id, action) => plugins.action(folder.path, id, action),
      },
      people: async () => ({
        me: await personName(folder.path, appSettings.get().name),
        byDevice: await namesOf(folder.path),
      }),
      createdBy: () => createdBy(folder.path),
      folderState: () =>
        [...windows.keys()].map((id) => folders.current(id)).find((f) => f?.path === folder.path) ??
        null,
      meaning: (query, skip, max) => meaning.nearest(folder.path, query, skip, max),
      trash: (full) => shell.trashItem(full),
      filesChanged: () => {
        for (const [id, win] of windows) {
          if (folders.current(id)?.path !== folder.path) continue;
          void folders.refresh(id).then((now) => {
            if (now) send(win, "folder:changed", now);
          });
        }
      },
      isOpen: (rel) =>
        [...shownDoc.entries()].some(
          ([win, doc]) => doc === rel && folders.current(win)?.path === folder.path,
        ),
      applied: async (rel, text, section, applied, thread) => {
        const at = await ids.locate(rel, text);
        const i = at ? at.ids.indexOf(section) : -1;
        if (!at || i < 0) return;
        await ids.applied(
          rel,
          section,
          applied,
          at.tree.sections[i]?.path ?? [],
          `p${thread}`,
          thread,
        );
      },
      baseTables: async (rel, target) => {
        const r = await readEmbeddedBase(folder, target, rel);
        if (r.kind !== "base") return null;
        const views = r.view ? r.views.filter((v) => v.name === r.view) : r.views;
        const tables = (views.length > 0 ? views : r.views).map((v) =>
          r.views.length > 1 && !r.view
            ? `**${v.name}**\n\n${baseAsMarkdown(v)}`
            : baseAsMarkdown(v),
        );
        return [`The base ${r.path}, as a table:`, "", ...tables.flatMap((t) => [t, ""])]
          .join("\n")
          .trimEnd();
      },
      previewsChanged: (rel) => {
        for (const [id, win] of windows) {
          if (folders.current(id)?.path === folder.path)
            send(win, "preview:changed", { path: rel });
        }
      },
      draftChanged: (rel, thread, text) => {
        for (const [id, win] of windows) {
          if (folders.current(id)?.path === folder.path)
            send(win, "preview:draft", { path: rel, thread, text });
        }
      },
      statusToPage: (rel, section, status) => {
        let shown = false;
        for (const [id, win] of windows) {
          if (folders.current(id)?.path !== folder.path || shownDoc.get(id) !== rel) continue;
          send(win, "map:set-status", { path: rel, section, status });
          shown = true;
        }
        return shown;
      },
      marksChanged: (rel, people) => {
        for (const [id, win] of windows) {
          if (folders.current(id)?.path !== folder.path) continue;
          send(win, "map:marks-changed", { path: rel });
          // An owner new to the folder was added by name.
          if (people) send(win, "people:changed", {});
        }
      },
    });
    threads.set(folder.path, t);
  }
  return t;
}
let recovery: RecoveryStore;
/** Each window's open doc and the docs kept behind its other tabs, watched for changes made outside Anur (2.17). */
const docWatcher = new DocWatcher((windowId, change) => {
  const folder = folders.current(windowId);
  if (folder && change.kind === "changed")
    void versionsFor(folder)
      ?.outside(change.path, change.text)
      .then(() => tidyOrphans(folder, change.path, change.text))
      .catch((e: unknown) => {
        logLine("warn", "orphans", `not tidied in ${change.path}: ${String(e)}`);
      });
  const win = windows.get(windowId);
  if (win) send(win, "doc:changed", change);
});

/** The notes of a downloaded update, kept for What's new after the restart into it. */
const whatsNewFile = () => path.join(app.getPath("userData"), "whats-new.json");

/** Plain .excalidraw files per folder, scanned at most every 30 s. */
const plainScans = new Map<string, { at: number; files: Promise<string[]> }>();
function plainDrawings(root: string): Promise<string[]> {
  const kept = plainScans.get(root);
  if (kept && Date.now() - kept.at < 30_000) return kept.files;
  const files = listDocs(root, 5_000, ".excalidraw").then((r) => r.docs);
  plainScans.set(root, { at: Date.now(), files });
  return files;
}

/** Folders settling their sync conflict copies now, so two passes never overlap. */
const settling = new Set<string>();
/** Sync conflict copies, settled without asking (folder/conflicts.ts). */
async function settleCopies(windowId: number): Promise<void> {
  const folder = folders.current(windowId);
  const ids = folder ? versionsFor(folder) : null;
  if (!folder || !ids || folder.conflicts.length === 0 || settling.has(folder.path)) return;
  settling.add(folder.path);
  try {
    const changed = await settleConflicts(folder, {
      history: async (rel, text, at) => (await ids.list(rel, text, at)).map((v) => v.text),
      known: (rel) => ids.has(rel),
      trash: async (file) => {
        await shell.trashItem(file);
      },
      log: (message) => {
        logLine("info", "conflicts", message);
      },
    });
    const fresh = changed ? await folders.refresh(windowId) : null;
    const win = windows.get(windowId);
    if (fresh && win) send(win, "folder:changed", fresh);
  } finally {
    settling.delete(folder.path);
  }
}

/** Files added, moved or removed outside Anur, as in Finder: the files panel catches up. */
const folderWatch = new FolderWatch((windowId) => {
  void (async () => {
    const before = folders.current(windowId);
    const now = await folders.refresh(windowId);
    const win = windows.get(windowId);
    if (!before || !now || !win) return;
    const lists = (f: FolderState) => JSON.stringify([f.docs, f.folders, f.files, f.offloaded]);
    // New or gone folders may be repos cloned or removed: find the homes again (18.15.2).
    if (JSON.stringify(before.folders) !== JSON.stringify(now.folders))
      void versions.get(now.path)?.refresh();
    // A doc moved or renamed outside Anur, as by an agent's mv: it keeps its ID, chats and
    // history, as after a drag, and its tabs follow it (outside-moves.ts).
    const gone = before.docs.filter((d) => !now.docs.includes(d));
    const added = now.docs.filter((d) => !before.docs.includes(d) && !now.offloaded.includes(d));
    if (gone.length > 0 && added.length > 0) {
      const docs =
        (await versionsFor(now)
          ?.movedOutside(gone, added, (rel) =>
            readFile(path.join(now.path, rel), "utf8").catch(() => null),
          )
          .catch((e: unknown) => {
            logLine("warn", "moves", `not followed: ${String(e)}`);
            return [];
          })) ?? [];
      if (docs.length > 0) {
        letGoOf(
          windowId,
          docs.map((d) => d.from),
        );
        await followMoves(now, docs);
        for (const [id, w] of windows)
          if (folders.current(id)?.path === now.path) send(w, "docs:moved", { docs, folder: now });
      }
    }
    if (lists(before) !== lists(now)) send(win, "folder:changed", now);
    void settleCopies(windowId);
  })();
});

/** The window's open or kept docs are moving or going: stop watching them, so they aren't reported gone. */
function letGoOf(windowId: number, docs: readonly string[]) {
  const shown = shownDoc.get(windowId);
  if (shown && docs.includes(shown)) shownDoc.delete(windowId);
  for (const rel of docs) docWatcher.stopDoc(windowId, rel);
}

/** Opens Report a Bug in a window: its screenshot is the window as it was, before the dialog draws over it. */
function openReport(win: BrowserWindow) {
  const id = win.webContents.id;
  void win.webContents
    .capturePage()
    .catch(() => null)
    .then((shot) => {
      if (shot && !shot.isEmpty()) reportShots.set(id, { png: shot.toDataURL(), at: Date.now() });
      send(win, "app:command", { command: "report-bug" });
    });
}

function send<E extends EventName>(win: BrowserWindow, event: E, payload: EventPayload<E>) {
  if (!win.isDestroyed()) win.webContents.send(event, payload);
  if (event === "folder:changed") {
    const f = payload as EventPayload<"folder:changed">;
    // Docs still in iCloud wait until they're on this Mac, as word search does.
    if (f)
      meaning.folder(
        f.path,
        f.docs.filter((d) => !f.offloaded.includes(d)),
      );
  }
  usage?.fromEvent(event, payload);
}

/** The space each window is opening now, by name, so its page says so instead of the start page. */
const openingIn = new Map<number, string>();

/** Open a folder: in its own window if it is open already, in a new window if this one has a folder. */
/**
 * Open a folder in `win`, or a new window if it has one. A folder inside a
 * space asks first: on its own, or as part of that space (`ask: false`
 * opens the space, as reopening at launch does).
 */
async function openFolderIn(
  win: BrowserWindow,
  folder: string,
  { ask = true }: { ask?: boolean } = {},
): Promise<OpenOutcome> {
  if (ask && (!isCheck || checkAsks)) {
    const real = await realpath(folder).catch(() => null);
    const above = real ? await spaceAbove(real) : null;
    if (real && above && above !== real) {
      const name = path.basename(real);
      const outer = path.basename(above);
      const { response } = await dialog.showMessageBox(win, {
        type: "question",
        message: `“${name}” is in the “${outer}” space`,
        detail: `Open just “${name}”, or all of “${outer}”? Opening just “${name}” makes “${outer}” a regular folder until you open it again. Nothing is deleted.`,
        buttons: [`Open Just “${name}”`, `Open All of “${outer}”`, "Cancel"],
        defaultId: 0,
        cancelId: 2,
      });
      if (response === 2) return { kind: "cancelled" };
      if (response === 0) {
        const r = await folders.standAlone(real);
        if (!r.ok) {
          const other = r.windowId === undefined ? undefined : windows.get(r.windowId);
          if (other) {
            if (other.isMinimized()) other.restore();
            other.focus();
          }
          await dialog.showMessageBox(other ?? win, {
            type: "info",
            message: `“${name}” can't open on its own yet`,
            detail: r.reason,
          });
          return { kind: "cancelled" };
        }
      }
    }
  }
  // iCloud may have offloaded the folder's files; fetch them now, not one by one as they're read.
  void fetchOffloaded(folder).catch(() => undefined);
  let target = win;
  if (folders.current(win.webContents.id)) target = createWindow();
  const id = target.webContents.id;
  openingIn.set(id, path.basename(folder));
  holdsCode.clear();
  send(target, "folder:opening", { name: path.basename(folder) });
  const outcome = await folders.open(id, folder).finally(() => {
    openingIn.delete(id);
    send(target, "folder:opening", { name: null });
  });
  if (outcome.kind === "opened") {
    // 11.4: other devices hold off Clean up while this one has the folder open.
    if (device && outcome.folder.mode === "writable") {
      const at = outcome.folder.path;
      void personName(at, appSettings.get().name)
        .then(async (name) => {
          await noteOpened(at, device as string, new Date(), name);
          // Committed, so teammates see this person's name and handle (people).
          await notePerson(at, device as string, name, await personIn(at).catch(() => null));
          send(target, "people:changed", {});
        })
        .catch(() => undefined);
    }
    folderWatch.start(target.webContents.id, outcome.folder.path);
    void settleCopies(target.webContents.id);
    if (outcome.folder.mode === "writable") void plugins.startFolder(outcome.folder.path);
    // Asked for a folder inside a space: the space opened; say so once, once the page listens.
    if (outcome.inside) {
      const text = `${path.basename(outcome.inside)} is part of the ${outcome.folder.name} space, opened there.`;
      const shown = target;
      void whenLoaded(shown).then(() => {
        send(shown, "app:notice", { text });
      });
    }
    target.setTitle(outcome.folder.name);
    target.setRepresentedFilename(outcome.folder.path);
    logLine("info", `window ${String(id)}`, `opened ${outcome.folder.name}`);
    send(target, "folder:changed", outcome.folder);
    void refreshDockMenu();
    void refreshAppMenu();
    return outcome;
  }
  if (target !== win) target.close();
  if (outcome.kind === "elsewhere") {
    const other = windows.get(outcome.windowId);
    if (other) {
      if (other.isMinimized()) other.restore();
      other.focus();
    }
  }
  return outcome;
}

/**
 * An open as the window that asked hears it: the folder only when it opened
 * there. A window with a space open opens the next in a new window, which
 * hears its folder itself; the asker taking it too showed one space's docs
 * under another's name, read and saved against the wrong folder.
 */
function forAsker(outcome: OpenOutcome | { kind: "cancelled" }, asker: number) {
  if (outcome.kind === "elsewhere") return { kind: "elsewhere" as const };
  if (outcome.kind === "opened" && folders.windowFor(outcome.folder.path) !== asker)
    return { kind: "elsewhere" as const };
  return outcome;
}

async function chooseFolder(win: BrowserWindow): Promise<OpenOutcome | { kind: "cancelled" }> {
  const picked = await dialog.showOpenDialog(win, {
    title: "Open a folder",
    buttonLabel: "Open",
    properties: ["openDirectory", "createDirectory"],
  });
  const [folder] = picked.filePaths;
  if (picked.canceled || !folder) return { kind: "cancelled" };
  const outcome = await openFolderIn(win, folder);
  if (outcome.kind === "refused") {
    await dialog.showMessageBox(win, {
      type: "warning",
      message: "Anur can't open this folder",
      detail: outcome.reason,
    });
  }
  return outcome;
}

/** "New Folder…": name it and pick where in one sheet; Anur makes it and opens it. */
async function newFolder(win: BrowserWindow): Promise<OpenOutcome | { kind: "cancelled" }> {
  const picked = await dialog.showSaveDialog(win, {
    title: "New folder",
    message: "Name the folder your docs will live in.",
    nameFieldLabel: "Folder name:",
    buttonLabel: "Create",
    defaultPath: path.join(app.getPath("documents"), "Docs"),
    properties: ["createDirectory"],
  });
  if (picked.canceled || !picked.filePath) return { kind: "cancelled" };
  const made = await makeStartFolder(picked.filePath);
  const outcome: OpenOutcome =
    made.kind === "made"
      ? await openFolderIn(win, picked.filePath)
      : { kind: "refused", reason: made.reason };
  if (outcome.kind === "refused") {
    await dialog.showMessageBox(win, {
      type: "warning",
      message: "Anur can't make this folder",
      detail: outcome.reason,
    });
  }
  return outcome;
}

/** A doc map's saves and reads, in the order asked. */
const mapInOrder = inOrder();

const handlers: { [C in Channel]: Handler<C> } = {
  "app:info": () => ({
    name: app.getName(),
    version: app.getVersion(),
    formatVersion: FORMAT_VERSION,
    platform: process.platform as "darwin" | "win32" | "linux",
  }),
  "folder:opening": (_req, { webContentsId }) => ({ name: openingIn.get(webContentsId) ?? null }),
  "folder:current": (_req, { webContentsId }) => folders.current(webContentsId),
  "folder:choose": async (_req, { webContentsId }) => {
    const win = windows.get(webContentsId);
    if (!win) return { kind: "cancelled" };
    return forAsker(await chooseFolder(win), webContentsId);
  },
  "folder:new": async (_req, { webContentsId }) => {
    const win = windows.get(webContentsId);
    if (!win) return { kind: "cancelled" };
    return forAsker(await newFolder(win), webContentsId);
  },
  "doc:open": async ({ path: requested }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    const opened = await openDoc(folder, requested);
    if (opened.kind === "doc") {
      // Moving to another doc ends the typing session on the one before (2.24).
      const before = shownDoc.get(webContentsId);
      if (before && before !== opened.path) void versionsFor(folder)?.endSession(before);
      shownDoc.set(webContentsId, opened.path);
      // Beside the docs kept behind other tabs, which go on being watched (doc:kept).
      docWatcher.watch(webContentsId, folder.path, opened.path, opened.hash);
      if (opened.mode === "editable")
        void versionsFor(folder)
          ?.opened(opened.path, opened.text)
          .then(() => tidyOrphans(folder, opened.path, opened.text))
          .catch((e: unknown) => {
            logLine("warn", "orphans", `not tidied in ${opened.path}: ${String(e)}`);
          });
    }
    return opened;
  },
  "doc:shown": ({ path: rel }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    // No doc in front: none is open, so an agent's edit in Auto lands in its file, here,
    // rather than waiting on a page that stands down behind another tab.
    if (rel === null) {
      const before = shownDoc.get(webContentsId);
      if (folder && before) void versionsFor(folder)?.endSession(before);
      shownDoc.delete(webContentsId);
      return { kept: false };
    }
    // Its page followed every change while behind, so there's nothing to read.
    if (!folder || !docWatcher.has(webContentsId, rel)) return { kept: false };
    const before = shownDoc.get(webContentsId);
    if (before && before !== rel) void versionsFor(folder)?.endSession(before);
    shownDoc.set(webContentsId, rel);
    return { kept: true };
  },
  "doc:kept": ({ paths }, { webContentsId }) => {
    const shown = shownDoc.get(webContentsId);
    docWatcher.keepOnly(webContentsId, shown ? [...paths, shown] : paths);
    return { ok: true };
  },
  "doc:save": async (request, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    const saved = await saveDoc(folder, request);
    if (saved.kind === "saved") {
      docWatcher.setHash(webContentsId, request.path, saved.hash);
      void versionsFor(folder)?.saved(request.path, request.text);
      // Anur's own save: never flagged as a change made during a thread's turn.
      threadsFor(folder)?.ownWrite(request.path, request.text);
      // A linked heading's marks or name may have changed: its issue hears in seconds.
      if (request.text.includes("](https://")) trackers.soon(folder.path);
    }
    return saved;
  },
  "recovery:write": async ({ path: doc, text, saved }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder?.docs.includes(doc)) return { ok: false };
    await recovery.write(folder.path, doc, { text, saved });
    return { ok: true };
  },
  "recovery:clear": async ({ path: doc }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (folder) await recovery.clear(folder.path, doc);
    return { ok: Boolean(folder) };
  },
  "recovery:read": async ({ path: doc }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    return { entry: folder?.docs.includes(doc) ? await recovery.read(folder.path, doc) : null };
  },
  "journal:keep": async (entry, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder?.docs.includes(entry.path)) return { id: "" };
    return { id: (await journal.keep(folder.path, entry)).id };
  },
  "journal:list": async ({ path: doc }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    return { entries: folder ? await journal.list(folder.path, doc) : [] };
  },
  "journal:drop": async ({ id }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (folder) await journal.drop(folder.path, id);
    return { ok: Boolean(folder) };
  },
  "report:open": (_req, { webContentsId }) => {
    const win = windows.get(webContentsId);
    if (win) openReport(win);
    return { ok: Boolean(win) };
  },
  "report:prepare": async ({ path: rel, text }, { webContentsId }) => {
    const win = windows.get(webContentsId);
    // Taken as the menu asked, before the dialog drew; a minute old at most.
    const kept = reportShots.get(webContentsId);
    reportShots.delete(webContentsId);
    const shot = kept && Date.now() - kept.at < 60_000 ? kept.png : null;
    const lines = await readFile(logFile, "utf8").catch(() => "");
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    const threads =
      t && rel && folder?.docs.includes(rel)
        ? {
            threads: await t.list(rel, text).catch(() => []),
            proposals: await t.listPreviews(rel, text).catch(() => []),
          }
        : null;
    const bounds = win?.getBounds();
    return {
      screenshot: shot,
      log: lines.split("\n").slice(-400).join("\n"),
      threads: threads ? JSON.stringify(threads, null, 1) : "",
      about: {
        app: `Anur ${app.getVersion()}`,
        channel: isRelease ? "release" : "dev",
        // Mac or Windows, with its version: "macOS 26.2", "Windows 10.0.26100".
        system: systemName(process.platform, process.getSystemVersion()),
        arch: process.arch,
        window: bounds ? `${String(bounds.width)}×${String(bounds.height)}` : "",
        theme: nativeTheme.shouldUseDarkColors ? "dark" : "light",
        doc: rel ?? "",
      },
    };
  },
  "report:send": async ({ expected, files }) => {
    if (!usage) return { kind: "failed", error: "Reports are off in this run." };
    return usage.reports.send(
      expected,
      files.map((f) => ({
        name: f.name,
        data:
          f.base64 !== undefined ? new Uint8Array(Buffer.from(f.base64, "base64")) : (f.text ?? ""),
      })),
    );
  },
  "menu:popup": ({ items, at }, { webContentsId }) =>
    new Promise((resolve) => {
      const win = windows.get(webContentsId);
      if (!win) {
        resolve({ id: null });
        return;
      }
      // Check mode: ANUR_SCREENSHOT_POPUP answers the next menus with these ids, in order.
      const popped = isCheck ? checkPopups.shift() : undefined;
      if (popped !== undefined) {
        // `mod:<id>` answers as a pick with the shortcut key held.
        resolve(popped.startsWith("mod:") ? { id: popped.slice(4), mod: true } : { id: popped });
        return;
      }
      let chosen: string | null = null;
      let mod = false;
      const build = (entries: MenuEntry[]): MenuItemConstructorOptions[] =>
        entries.map((item) =>
          "separator" in item
            ? { type: "separator" as const }
            : "submenu" in item
              ? { label: item.label, submenu: build(item.submenu) }
              : {
                  label: item.label,
                  enabled: item.enabled ?? true,
                  ...(item.key ? { accelerator: item.key, registerAccelerator: false } : {}),
                  ...(item.checked === undefined
                    ? {}
                    : { type: "checkbox" as const, checked: item.checked }),
                  click: (_item, _window, event) => {
                    chosen = item.id;
                    // ⌘ held on the pick (Ctrl on Windows): what was picked opens in a new tab.
                    mod = Boolean(process.platform === "darwin" ? event.metaKey : event.ctrlKey);
                    resolve({ id: item.id, mod });
                  },
                },
        );
      // Closing without a choice resolves null. On macOS the click can arrive
      // a moment after the close, so the close waits briefly for it.
      Menu.buildFromTemplate(build(items)).popup({
        window: win,
        ...(at ? { x: at.x, y: at.y } : {}),
        callback: () => {
          setTimeout(() => {
            resolve({ id: chosen, mod });
          }, 250);
        },
      });
    }),
  "image:read": async ({ target, from }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    return readImage(folder.path, target, from);
  },
  "image:save": async ({ from, name, type, data }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || folder.mode !== "writable" || !folder.docs.includes(from))
      return { kind: "failed", reason: "Images can be kept only in a folder Anur can write to." };
    const saved = await saveImage(folder.path, from, name, type, Buffer.from(data, "base64"));
    if (saved.kind === "saved") {
      const fresh = await folders.refresh(webContentsId);
      const win = windows.get(webContentsId);
      if (win && fresh) send(win, "folder:changed", fresh);
    }
    return saved;
  },
  "page:open": async ({ path: rel }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    // Only a page the file list shows: never a path of the caller's making.
    if (!isWebPage(rel) || !folder.files.includes(rel))
      return { kind: "failed", reason: "That page isn't in this folder." };
    const url = webPages.open(folder.path, rel);
    const found = await webPages.fileFor(url);
    if (!found) return { kind: "failed", reason: "That page can't be shown." };
    const changed = await stat(found.file).then(
      (s) => s.mtimeMs,
      () => 0,
    );
    return { kind: "page", url, changed };
  },
  "page:place": async ({ url, at }, { webContentsId }) => {
    const win = windows.get(webContentsId);
    const frame = win?.webContents.mainFrame.framesInSubtree.find((f) => f.url === url);
    // Only a folder's page, in this window: nothing but numbers go into it.
    if (!frame || !url.startsWith(`${PAGE_SCHEME}://`)) return {};
    const to = at ? `scrollTo(${String(at.x)}, ${String(at.y)});` : "";
    await frame
      .executeJavaScript(
        `(() => { if (!window.__anurPlace) { window.__anurPlace = true; let t;
          addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(() =>
            parent.postMessage({ anurPlace: [scrollX, scrollY] }, "*"), 150); }, { passive: true }); }
          ${to} })()`,
      )
      .catch(() => undefined);
    return {};
  },
  "drawing:read": async ({ target, from }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    // Obsidian's drawings are .excalidraw.md docs, already listed. Only a plain
    // .excalidraw file needs the disk, scanned once and kept a while: a scan per
    // embed held up opening docs in a large iCloud folder.
    const found =
      findDrawing(folder.docs, target, from) ??
      findDrawing(await plainDrawings(folder.path), target, from);
    if (!found) return { kind: "failed", reason: `There's no drawing called ${target} here.` };
    const full = path.resolve(folder.path, found);
    if (!full.startsWith(path.resolve(folder.path) + path.sep))
      return { kind: "failed", reason: "That drawing is outside this folder." };
    const text = await readFile(full, "utf8").catch(() => null);
    const scene = text === null ? null : sceneOf(text, found);
    if (scene === null) return { kind: "failed", reason: `${found} has no drawing in it.` };
    return { kind: "drawing", path: found, scene, editable: folder.mode === "writable" };
  },
  "drawing:create": async ({ near, name, scene }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || folder.mode !== "writable")
      return { kind: "failed", reason: "This folder is read-only." };
    const dir = near.includes("/") ? near.slice(0, near.lastIndexOf("/") + 1) : "";
    const base =
      name
        .replace(/[\\/:*?"<>|#^[\]]/g, " ")
        .replace(/\s+/g, " ")
        .trim() || "Drawing";
    const taken = new Set(folder.docs.map((d) => d.toLowerCase()));
    let rel = `${dir}${base}.excalidraw.md`;
    for (let n = 2; taken.has(rel.toLowerCase()); n++)
      rel = `${dir}${base} ${String(n)}.excalidraw.md`;
    const full = path.resolve(folder.path, rel);
    if (!full.startsWith(path.resolve(folder.path) + path.sep))
      return { kind: "failed", reason: "That's outside this folder." };
    try {
      await writeFile(full, withScene(emptyDrawing(), rel, scene), { flag: "wx" });
    } catch (e) {
      return { kind: "failed", reason: (e as Error).message };
    }
    const now = await folders.refresh(webContentsId);
    const win = windows.get(webContentsId);
    if (win && now) send(win, "folder:changed", now);
    return { kind: "created", path: rel };
  },
  "drawing:save": async ({ path: rel, scene }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || folder.mode !== "writable")
      return { ok: false, reason: "This folder is read-only." };
    const full = path.resolve(folder.path, rel);
    if (!full.startsWith(path.resolve(folder.path) + path.sep))
      return { ok: false, reason: "That drawing is outside this folder." };
    const text = await readFile(full, "utf8").catch(() => null);
    if (text === null) return { ok: false, reason: `${rel} is gone.` };
    await writeFileAtomic(full, withScene(text, rel, scene));
    return { ok: true, reason: null };
  },
  "base:read": async ({ target, from }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    return readEmbeddedBase(folder, target, from);
  },
  "agents:list": async () => ({
    agents: await agentRowsKept(appSettings.get().agents, false, noteClaude),
  }),
  "agents:set": async ({ id, on }) => {
    let error: string | null = null;
    const was = appSettings.get().agents;
    const rows = await agentRowsKept(was, true, noteClaude);
    if (on && !rows.find((r) => r.id === id)?.ready) error = "This agent can't run here yet.";
    else {
      try {
        // Turning an agent on puts Anur into it; off takes it back out.
        await syncAgent(id, on);
        const agents = on ? [...new Set([...was, id])] : was.filter((a) => a !== id);
        const def = appSettings.get().defaultAgent;
        await appSettings.set({
          agents,
          defaultAgent: agents.includes(def) ? def : (agents[0] ?? def),
        });
        logLine("info", "agents", `${id} switched ${on ? "on" : "off"}`);
      } catch (e) {
        error = `Anur couldn't set up ${id === "kiro" ? "Kiro" : "the agent"}: ${(e as Error).message}`;
        logLine("warn", "agents", error);
      }
    }
    for (const win of windows.values()) send(win, "agents:changed", {});
    return { agents: await agentRowsKept(appSettings.get().agents, true, noteClaude), error };
  },
  "settings:get": async (_request, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    return {
      commitAnur: folder ? await commitsAnur(folder.path) : null,
      defaultAgent: appSettings.get().defaultAgent,
      autoApply: appSettings.get().autoApply,
      shareUsage: appSettings.get().shareUsage,
      name: await personName(folder?.path ?? homedir(), appSettings.get().name),
      openLinksIn: appSettings.get().openLinksIn,
      agentBrowser: appSettings.get().agentBrowser,
    };
  },
  "settings:set": async (
    { commitAnur, defaultAgent, autoApply, shareUsage, name, openLinksIn, agentBrowser },
    { webContentsId },
  ) => {
    const folder = folders.current(webContentsId);
    if (name !== undefined) {
      await appSettings.set({ name: name.trim().slice(0, 80) || null });
      // Every open folder's note follows, so others see the new name on their next look.
      for (const id of windows.keys()) {
        const f = folders.current(id);
        if (f && device && f.mode === "writable") {
          const now = await personName(f.path, appSettings.get().name);
          await noteName(f.path, device, now);
          await notePerson(f.path, device, now, await personIn(f.path).catch(() => null));
          const win = windows.get(id);
          if (win) send(win, "people:changed", {});
        }
      }
    }
    if (defaultAgent !== undefined) await appSettings.set({ defaultAgent });
    if (autoApply !== undefined) await appSettings.set({ autoApply });
    if (shareUsage !== undefined) await appSettings.set({ shareUsage });
    if (openLinksIn !== undefined) await appSettings.set({ openLinksIn });
    if (agentBrowser !== undefined) {
      await appSettings.set({ agentBrowser });
      // Terminal agents list the tool from this file; threads get it as their sessions start.
      await rewriteTerminalFile().catch(() => undefined);
    }
    if (commitAnur !== undefined && folder?.mode === "writable") {
      await setCommitsAnur(folder.path, commitAnur);
    }
    return {
      commitAnur: folder ? await commitsAnur(folder.path) : null,
      defaultAgent: appSettings.get().defaultAgent,
      autoApply: appSettings.get().autoApply,
      shareUsage: appSettings.get().shareUsage,
      name: await personName(folder?.path ?? homedir(), appSettings.get().name),
      openLinksIn: appSettings.get().openLinksIn,
      agentBrowser: appSettings.get().agentBrowser,
    };
  },
  "usage:track": ({ name, props }) => {
    usage?.track(name, (props ?? {}) as never);
    return {};
  },
  "thread:session-info": async ({ thread, path: rel }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    const dev = devVersion();
    const info: Record<string, string> = {
      App: dev
        ? `${app.getName()} ${String(dev.count)} on ${dev.branch} (${dev.commit})`
        : `${app.getName()} ${app.getVersion()}`,
      Folder: folder?.path ?? "none open",
      ...(rel ? { Page: rel } : {}),
      ...((t ? await t.sessionInfo(thread) : null) ?? { Chat: `${thread} (not found)` }),
      Log: logFile,
    };
    const text = ["Anur session info", ...Object.entries(info).map(([k, v]) => `${k}: ${v}`)].join(
      "\n",
    );
    return { text };
  },
  "thread:rename": async ({ thread, path: rel, text, title }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return { ok: t ? await t.rename(rel, text, thread, title) : false };
  },
  "thread:close": async ({ thread, path: rel, text, closed }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return { ok: t ? await t.setClosed(rel, text, thread, closed) : false };
  },
  "thread:private": async ({ thread, path: rel, text, private: on }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return t
      ? t.setPrivate(rel, text, thread, on)
      : { kind: "refused", reason: "No folder is open." };
  },
  "thread:delete": async ({ thread }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return t ? t.deleteThread(thread) : { kind: "refused", reason: "No folder is open." };
  },
  "storage:read": async (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !device || folder.mode !== "writable")
      return { kinds: [], cleanable: { count: 0, bytes: 0 }, blockedBy: [], attachments: [] };
    const [kinds, unused, open, attachments] = await Promise.all([
      storageOf(folder.path),
      unusedSnapshots(folder.path),
      devicesStillOpen(folder.path, device),
      unusedAttachments(folder.path, folder.docs, folder.files),
    ]);
    return {
      kinds,
      cleanable: { count: unused.length, bytes: unused.reduce((n, s) => n + s.bytes, 0) },
      blockedBy: open.map((d) => ({ openedAt: d.openedAt || null })),
      attachments,
    };
  },
  "storage:clean": async (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !device || folder.mode !== "writable")
      return { kind: "refused", reason: "Needs a folder Anur can write to." };
    if ((await devicesStillOpen(folder.path, device)).length > 0)
      return {
        kind: "refused",
        reason:
          "Another device has this folder open, or didn't quit cleanly. Quit Anur there first.",
      };
    const found = await unusedSnapshots(folder.path);
    const me = device;
    // Each home keeps its own snapshots, a repo's in the repo's own .anur/.
    const removed = await removeSnapshots(folder.path, found, (home, h) =>
      new SnapshotStore(path.join(folder.path, home, ".anur"), me).delete(h as never, "cleanup"),
    );
    return { kind: "ok", removed };
  },
  "attachment:trash": async ({ path: rel }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || folder.mode !== "writable" || !folder.files.includes(rel)) return { ok: false };
    const unused = await unusedAttachments(folder.path, folder.docs, folder.files);
    if (!unused.some((f) => f.path === rel)) return { ok: false };
    await shell.trashItem(path.join(folder.path, rel));
    return { ok: true };
  },
  "plugins:list": (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const on = folder ? pluginsOn(folder.path) : [];
    return {
      folder: folder?.path ?? null,
      plugins: FIRST_PARTY.map((p) => ({
        id: p.manifest.id,
        name: p.manifest.name,
        what: p.manifest.what,
        on: on.includes(p.manifest.id),
      })),
    };
  },
  "system:sections": async (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const on = folder ? pluginsOn(folder.path) : [];
    if (!folder || !on.includes("engineering")) return { kind: "off" };
    try {
      const key = on.join(",");
      const cached = systemReads.get(folder.path);
      let updating = false;
      let read: FolderRead;
      if (cached?.plugins !== key) {
        const fresh = indexProcess.sections(folder.path, on);
        systemReads.set(folder.path, { plugins: key, read: fresh });
        const where = folder.path;
        fresh.then(
          (r) => {
            void saveRead(where, key, r);
          },
          // A failed read is read again next time, not kept.
          () => systemReads.delete(where),
        );
        // On launch, the last saved read draws at once; the fresh one follows.
        const saved = await loadRead(folder.path, key);
        if (saved) {
          updating = true;
          read = saved;
          void fresh.then(
            () => {
              systemNotify(where);
            },
            () => undefined,
          );
        } else read = await fresh;
      } else read = await cached.read;
      const sections = read.sources.flatMap((s) => s.sections);
      const shape = shapeOf(sections, read.edges);
      systemShapes.set(folder.path, shape);
      // What each box shows on the map: its decisions, and any that disagree (29.9).
      const counts = device
        ? boxCounts(
            teamEntries(
              await committedFor(folder.path, device)
                .collected()
                .catch(() => []),
            ),
            shape,
            sections.map((x) => x.id),
          )
        : {};
      lastParts.set(
        folder.path,
        new Set(sections.flatMap((x) => (x.id.startsWith("part:") ? [x.id.slice(5)] : []))),
      );
      const edgeState = reviewState(readReview(folder.path));
      const onEdges = await edgeDecisions(folder.path);
      // Once a run: teammates' decisions on calls arrive by git pull, not through Anur.
      if (!sidesRead.has(folder.path)) {
        sidesRead.add(folder.path);
        edgeSidesSoon(folder.path);
      }
      return {
        kind: "ok",
        folder: folder.path,
        updating,
        sections,
        edges: read.edges.map(({ aliases, ...e }) => {
          // A line's choices and decisions, saved under its ID or an earlier one.
          const ids = [e.id, ...(aliases ?? [])];
          return {
            ...e,
            state: ids.some((x) => edgeState.hiddenEdges.has(x))
              ? ("hidden" as const)
              : ids.some((x) => edgeState.confirmedEdges.has(x))
                ? ("confirmed" as const)
                : ("shown" as const),
            decisions: ids.flatMap((x) => onEdges.get(x) ?? []),
          };
        }),
        misses: read.misses,
        hooks: hookTroubles(folder.path),
        counts,
        repos: (() => {
          const out = excludedRepos(folder.path);
          const copyOf = new Map(findRepos(folder.path).copies.map((c) => [c.dir, c.of]));
          return findRepoDirs(folder.path).map((dir) => ({
            dir,
            included: !out.has(dir),
            copyOf: copyOf.get(dir) ?? null,
          }));
        })(),
        review: systemReview.view(folder.path, sections, (prompt) => {
          const t = threadsFor(folder);
          return t ? t.askOnce(prompt) : null;
        }),
      };
    } catch (e) {
      return { kind: "failed", reason: e instanceof Error ? e.message : String(e) };
    }
  },
  "system:repo": ({ repo, include }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !pluginsOn(folder.path).includes("engineering")) return { ok: false };
    appendReview(folder.path, [
      { kind: include ? "repo-included" : "repo-excluded", repo, at: new Date().toISOString() },
    ]);
    systemChanged(folder.path);
    return { ok: true };
  },
  "system:edge": ({ edge, action }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !pluginsOn(folder.path).includes("engineering")) return { ok: false };
    const kind =
      action === "hide" ? "edge-hidden" : action === "show" ? "edge-shown" : "edge-confirmed";
    // Shown again under every ID the line had, so one hidden by its earlier ID comes back.
    const ids = [
      edge,
      ...(systemShapes.get(folder.path)?.edges.find((e) => e.id === edge)?.aliases ?? []),
    ];
    const at = new Date().toISOString();
    appendReview(
      folder.path,
      ids.map((id) => ({ kind, edge: id, at })),
    );
    systemChanged(folder.path);
    return { ok: true };
  },
  "system:hook": ({ repo }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !pluginsOn(folder.path).includes("engineering")) return { ok: false };
    const dir = path.resolve(folder.path, repo);
    if (!dir.startsWith(path.resolve(folder.path))) return { ok: false };
    try {
      installPreCommit(dir);
      const { file, kind } = hookFileFor(dir);
      // A plain git hook runs only when executable; husky runs its own with sh.
      if (kind !== "husky") chmodSync(file, 0o755);
    } catch {
      return { ok: false };
    }
    hookChecks.delete(folder.path);
    systemNotify(folder.path);
    return { ok: true };
  },
  "system:propose": (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { ok: false };
    systemReview.retry(folder.path);
    return { ok: true };
  },
  "system:decide": (d, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !pluginsOn(folder.path).includes("engineering")) return { ok: false };
    systemReview.decide(folder.path, d);
    return { ok: true };
  },
  "system:reviewed": ({ parts }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !pluginsOn(folder.path).includes("engineering")) return { ok: false };
    systemReview.reviewed(folder.path, parts);
    return { ok: true };
  },
  "thread:page-back": async ({ thread, id }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { kind: "refused", reason: "No folder is open." };
    const r = await t.pageBack(thread, id);
    if (r.kind === "back")
      await folders.refresh(webContentsId).then((now) => {
        const win = windows.get(webContentsId);
        if (win && now) send(win, "folder:changed", now);
      });
    return r;
  },
  "thread:undo-created": async ({ thread, id }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { kind: "refused", reason: "No folder is open." };
    const r = await t.undoCreated(thread, id);
    if (r.kind === "undone")
      await folders.refresh(webContentsId).then((now) => {
        const win = windows.get(webContentsId);
        if (win && now) send(win, "folder:changed", now);
      });
    return r;
  },
  "thread:use-all": async ({ thread, open }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { used: 0, kept: [] };
    return t.useAll(thread, open);
  },
  "thread:undo-all": async ({ thread, id, open }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!folder || !t) return { kind: "refused", reason: "No folder is open." };
    const r = await t.undoAll(thread, id, open);
    if (r.kind === "refused") return r;
    // The open doc is written by its page, so ⌘Z covers the Undo too.
    if (r.page) {
      const w = windows.get(webContentsId);
      if (w) send(w, "doc:replace", r.page);
    }
    return { kind: "undone", left: r.left };
  },
  "thread:auto-undo": async ({ thread, id }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return t ? t.autoUndoFor(thread, id) : { kind: "refused", reason: "No folder is open." };
  },
  "thread:auto-taken-back": async ({ thread, doc, sections }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    await (folder ? threadsFor(folder) : null)?.noteTakenBack(thread, doc, sections);
    return {};
  },
  "thread:auto-used": async ({ thread, path: rel, text, section }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    await t?.noteAutoUsed(rel, text, thread, section);
    return {};
  },
  "market:list": async ({ fresh }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const shown = (p: FeedPlugin) => ({
      id: p.id,
      name: p.name,
      what: p.what,
      version: p.version,
      settings: p.settings.map((x) => ({
        type: x.type,
        key: x.key,
        label: x.label,
        ...(x.detail ? { detail: x.detail } : {}),
        ...(x.type === "choice" ? { choices: x.choices } : {}),
      })),
      actions: p.actions,
      openFrom: p.openFrom,
      tracker: p.tracker ? { name: p.tracker.name, place: p.tracker.place } : null,
    });
    const installed = Object.values(await plugins.installed()).map(shown);
    let feed: ReturnType<typeof shown>[] = [];
    let error: string | null = null;
    try {
      feed = (await plugins.feed(fresh === true)).map(shown);
    } catch (e) {
      error = e instanceof Error ? e.message : "Anur couldn't reach its plugin feed.";
    }
    return {
      feed,
      installed,
      on: folder ? await plugins.onIn(folder.path) : [],
      error,
      inICloud: folder ? await inICloud(folder.path) : false,
    };
  },
  "market:install": async ({ id }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    try {
      await plugins.install(id, folder?.mode === "writable" ? folder.path : null);
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  },
  "market:uninstall": async ({ id }) => {
    try {
      await plugins.uninstall(id);
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  },
  "market:set": async ({ id, on }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (id && on !== undefined) {
      if (!folder) return { error: "Open a folder first: plugins are switched on per folder." };
      try {
        await plugins.setOn(folder.path, id, on);
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) };
      }
    }
    return { error: null };
  },
  "plugin:settings": async ({ id }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const p = (await plugins.installed())[id];
    if (!folder || !p) return { values: {}, onMac: false };
    return {
      values: Object.fromEntries(
        p.settings.map((x) => [x.key, plugins.value(folder.path, p, x.key)]),
      ),
      onMac: await plugins.keptOnMac(folder.path, id),
    };
  },
  "plugin:keep-on-mac": async ({ id, onMac }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (folder?.mode === "writable") await plugins.setKeptOnMac(folder.path, id, onMac);
    return {};
  },
  "plugin:set-setting": async ({ id, key, value }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (folder) await plugins.setValue(folder.path, id, key, value);
    return {};
  },
  "plugin:action": async ({ id, action }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { message: "Open a folder first." };
    return { message: await plugins.action(folder.path, id, action) };
  },
  "plugin:statuses": (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const now = folder ? pluginStatuses.get(folder.path) : undefined;
    return { items: [...(now?.entries() ?? [])].map(([plugin, status]) => ({ plugin, status })) };
  },
  "open-from:list": async () => {
    try {
      return { sources: await plugins.openFromList(), error: null };
    } catch (e) {
      return { sources: [], error: e instanceof Error ? e.message : String(e) };
    }
  },
  "open-from:open": async ({ plugin, id }, { webContentsId }) => {
    // Where it goes is the person's choice, starting at ~/Anur, as Obsidian asks.
    const owner = windows.get(webContentsId);
    const name = id.split("/").pop() ?? id;
    const options: Electron.OpenDialogOptions = {
      title: `Choose where to put ${name}`,
      buttonLabel: "Clone here",
      message: `${name} goes in a new folder inside the one you choose.`,
      defaultPath: path.join(homedir(), "Anur"),
      properties: ["openDirectory", "createDirectory"],
    };
    const picked = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    const base = picked.canceled ? undefined : picked.filePaths[0];
    if (!base) return { error: null };
    const r = await plugins.openFrom(plugin, id, base);
    if ("error" in r) return { error: r.error };
    const win = windows.get(webContentsId);
    if (!win) return { error: "The window closed." };
    const outcome = await openFolderIn(win, r.folder);
    const opened = outcome.kind === "opened" ? outcome.folder.path : null;
    // The plugin it came from is on for it at once, so it syncs from the start.
    if (opened) await plugins.setOn(opened, plugin, true).catch(() => undefined);
    return { error: outcome.kind === "opened" ? null : "Anur couldn't open the cloned folder." };
  },
  "spaces:list": async () => {
    const roots = await spacesIn(await readRecent(app.getPath("userData")).catch(() => []));
    return {
      spaces: await Promise.all(
        roots.map(async (p) => ({
          path: p,
          name: path.basename(p),
          github: await onGitHub(p),
          open: await openInWindow(p),
        })),
      ),
    };
  },
  "spaces:forget": async ({ path: at }) => {
    // The space you're in can't go from under its window: close the window first.
    if (await openInWindow(at)) return { error: "It's open in a window. Close it first." };
    await forgetFolder(app.getPath("userData"), at);
    await refreshAppMenu();
    await refreshDockMenu();
    return { error: null };
  },
  "spaces:open": async ({ path: at }, { webContentsId }) => {
    const win = windows.get(webContentsId);
    if (!win) return { error: "The window closed." };
    const outcome = await openFolderIn(win, at);
    if (outcome.kind === "refused") return { error: outcome.reason };
    if (outcome.kind === "elsewhere") windows.get(outcome.windowId)?.focus();
    return { error: null };
  },
  "people:list": async (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    return {
      people: folder
        ? (await peopleIn(folder.path)).map(({ handle, key, name, icon, devices }) => ({
            handle,
            key,
            name,
            icon,
            ...(device && devices.includes(device) ? { me: true } : {}),
          }))
        : [],
    };
  },
  "thread:note": async ({ thread, path: doc, text, said, did }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return { thread: t ? await t.note(doc, text, thread, said, did).catch(() => null) : null };
  },
  "actions:done": ({ id, ok, says }) => {
    actionsAsked.get(id)?.({ ok, says });
    actionsAsked.delete(id);
    return Promise.resolve({});
  },
  "voice:status": async () => {
    const now = await voiceOf.status();
    // Switched on in Settings counts as on from launch, though its files are only looked for a
    // few seconds in: told "off" meanwhile, the page's voice buttons stayed faint until Settings
    // was opened again. Told "on and not ready", it asks again until it is.
    const switchedOn = isCheck ? process.env.ANUR_VOICE === "1" : appSettings.get().voice;
    return switchedOn && !now.on ? { ...now, on: true } : now;
  },
  "voice:warm": ({ agent, thread, options }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (folder && runsThreads(agent)) threadsFor(folder)?.warm(agent);
    // Started in a chat: it is on voice's agent from now, before the first line is said.
    if (folder && thread && runsThreads(agent))
      threadsFor(folder)?.voiceTakes(thread, agent, options ?? []);
    endStartupProfile();
    void voiceOf.warm();
    return Promise.resolve({});
  },
  "voice:set": async ({ on }) => {
    await appSettings.set({ voice: on });
    return voiceOf.set({ on });
  },
  "voice:hear": (r) => {
    endStartupProfile();
    return voiceOf.hear(r);
  },
  "voice:listen": (r) => {
    endStartupProfile();
    return voiceOf.listen(r);
  },
  "voice:speak": (r) => voiceOf.speak(r),
  "intent:ask": async ({ system, text, warm }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { answer: null };
    const model = INTENT_MODEL[t.agentNow()];
    if (warm) {
      t.warmKept(system, model);
      return { answer: null };
    }
    return { answer: await t.askKept(system, text, model).catch(() => null) };
  },
  "people:set": async ({ key, icon, name }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || folder.mode !== "writable" || !device) return { ok: false };
    await setPerson(folder.path, device, key.trim(), icon, new Date(), name ?? null);
    const win = windows.get(webContentsId);
    if (win) send(win, "people:changed", {});
    return { ok: true };
  },
  "folder:search": async ({ query }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { matches: [], truncated: false, skipped: 0 };
    return searchFolder(folder, query);
  },
  "templates:read": async (_request, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { docs: [] };
    const paths = folder.docs
      .filter((d) => d.startsWith(TEMPLATE_FOLDER) && d.toLowerCase().endsWith(".md"))
      .slice(0, TEMPLATES_MAX);
    const docs = await Promise.all(
      paths.map(async (p) => {
        const text = await readFile(path.join(folder.path, p), "utf8").catch(() => null);
        return text === null ? null : { path: p, text: text.slice(0, 20_000) };
      }),
    );
    return { docs: docs.filter((d) => d !== null) };
  },
  "doc:create": async ({ path: requested, body }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    const made = await createDoc(folder, requested, await createdBy(folder.path), body);
    if (made.kind === "failed") return made;
    const madeText = await readFile(path.join(folder.path, made.path), "utf8").catch(() => null);
    if (madeText !== null) threadsFor(folder)?.ownWrite(made.path, madeText);
    const now = await folders.refresh(webContentsId);
    return now
      ? { kind: "created", path: made.path, folder: now }
      : { kind: "failed", reason: "The folder closed." };
  },
  "folder:create": async ({ path: requested }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    const made = await createFolder(folder, requested);
    if (made.kind === "failed") return made;
    const now = await folders.refresh(webContentsId);
    return now ? { ...made, folder: now } : { kind: "failed", reason: "The folder closed." };
  },
  "file:move": async ({ from, to }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    const moved = await moveEntry(folder, from, to);
    if (moved.kind === "failed") return moved;
    letGoOf(
      webContentsId,
      moved.docs.map((d) => d.from),
    );
    // A renamed doc's title follows its new name, where it matched the old one.
    await retitleMoved(folder.path, moved.docs);
    await versionsFor(folder)?.moved(moved.docs.filter((d) => /\.md$/i.test(d.to)));
    await followMoves(folder, moved.docs);
    const now = await folders.refresh(webContentsId);
    return now ? { ...moved, folder: now } : { kind: "failed", reason: "The folder closed." };
  },
  "file:duplicate": async ({ path: requested }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    const made = await duplicateDoc(folder, requested);
    if (made.kind === "failed") return made;
    const now = await folders.refresh(webContentsId);
    return now ? { ...made, folder: now } : { kind: "failed", reason: "The folder closed." };
  },
  "file:trash": async ({ path: requested }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    const gone = await trashEntry(folder, requested, async (full) => {
      const place = await trashTelling(full);
      if (place) return place;
      await shell.trashItem(full);
      return null;
    });
    if (gone.kind === "failed") return gone;
    letGoOf(webContentsId, gone.docs);
    const now = await folders.refresh(webContentsId);
    return now ? { ...gone, folder: now } : { kind: "failed", reason: "The folder closed." };
  },
  "file:restore": async ({ path: requested, trashed }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    const back = await restoreEntry(folder, requested, trashed, isInTrash);
    if (back.kind === "failed") return back;
    const now = await folders.refresh(webContentsId);
    return now ? { ...back, folder: now } : { kind: "failed", reason: "The folder closed." };
  },
  "links:plan": async ({ moves }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { docs: 0, links: 0 };
    const changes = await planLinkUpdates(folder, moves);
    return { docs: changes.length, links: changes.reduce((n, c) => n + c.links, 0) };
  },
  "links:update": async ({ moves }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || folder.mode !== "writable") return { docs: 0, links: 0, skipped: 0 };
    const changes = await planLinkUpdates(folder, moves);
    let docs = 0;
    let links = 0;
    let skipped = 0;
    const all = [...folder.docs, ...folder.files];
    const before = docsBefore(all, moves);
    for (const c of changes) {
      // An open doc is written by its page, so typing not yet saved stays and ⌘Z undoes it.
      const pages = [...shownDoc].filter(
        ([win, rel]) => rel === c.rel && folders.current(win)?.path === folder.path,
      );
      if (pages.length > 0) {
        for (const [win] of pages) {
          const w = windows.get(win);
          if (w)
            send(w, "links:rewrite", {
              path: c.rel,
              was: c.was,
              moves: [...moves],
              before,
              after: all,
            });
        }
      } else {
        const full = path.join(folder.path, c.rel);
        // Changed since it was read: leave it rather than write over someone's edit.
        if ((await readFile(full, "utf8").catch(() => null)) !== c.text) {
          skipped++;
          continue;
        }
        await writeFileAtomic(full, c.next);
        void versionsFor(folder)?.wroteClosed(c.rel, c.next);
        threadsFor(folder)?.ownWrite(c.rel, c.next);
      }
      docs++;
      links += c.links;
    }
    return { docs, links, skipped };
  },
  "tracker:view": async ({ urls }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { trackers: [], links: [] };
    // The first map to ask starts the folder's read; later ones stand on it.
    if (trackers.has(folder.path)) void trackers.sync(folder.path);
    return trackers.view(folder.path, urls);
  },
  "tracker:connect": async ({ plugin }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { connected: false, error: "Open a folder first." };
    try {
      const by = await personName(folder.path, appSettings.get().name);
      return {
        connected: (await trackers.connect(folder.path, plugin, by)).connected,
        error: null,
      };
    } catch (e) {
      return { connected: false, error: e instanceof Error ? e.message : String(e) };
    }
  },
  "tracker:disconnect": async ({ plugin }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { ok: false };
    return {
      ok: await trackers.disconnect(folder.path, plugin).then(
        () => true,
        () => false,
      ),
    };
  },
  "tracker:create": async ({ plugin, title, place, from }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { issue: null, error: "Open a folder first." };
    try {
      return {
        issue: await trackers.create(
          folder.path,
          plugin,
          title,
          place,
          from ? await newIssueFrom(folder.path, from) : undefined,
        ),
        error: null,
      };
    } catch (e) {
      return { issue: null, error: e instanceof Error ? e.message : String(e) };
    }
  },
  "tracker:set-status": async ({ url, status }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { ok: false, error: "Open a folder first." };
    try {
      await trackers.setStatus(folder.path, url, status);
      return { ok: true, error: null };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  },
  "tracker:search": async ({ plugin, query }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { issues: [], error: "Open a folder first." };
    try {
      return { issues: await trackers.search(folder.path, plugin, query), error: null };
    } catch (e) {
      return { issues: [], error: e instanceof Error ? e.message : String(e) };
    }
  },
  "tracker:set-home": async ({ plugin, place }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || folder.mode !== "writable")
      return { error: "This space can't be changed here." };
    try {
      const by = await personName(folder.path, appSettings.get().name);
      await trackers.setHome(folder.path, plugin, place, by);
      const win = windows.get(webContentsId);
      if (win) send(win, "people:changed", {});
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  },
  "tracker:sync": async (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !trackers.has(folder.path)) return { ok: false };
    await trackers.sync(folder.path, true);
    return { ok: true };
  },
  "link:open-external": async ({ url }) => {
    // The web, mail, Claude and Obsidian: a link in a doc never runs anything on this Mac.
    if (!opensOutside(url)) return { ok: false };
    await shell.openExternal(url);
    return { ok: true };
  },
  "link:open": async ({ url }) => {
    if (!opensOutside(url)) return { tab: false };
    if (appSettings.get().openLinksIn === "anur" && /^https?:\/\//i.test(url.trim()))
      return { tab: true };
    await shell.openExternal(url);
    return { tab: false };
  },
  "web:sites": async () => ({ sites: await webTabs.sites() }),
  "web:sign-out": async ({ site }) => ({ sites: await webTabs.signOut(site) }),
  "web:chrome-profiles": () => webTabs.chromeProfiles(),
  "web:chrome-folder": (_r, { webContentsId }) =>
    webTabs.chooseChromeFolder(windows.get(webContentsId) ?? null),
  "web:chrome-sites": async ({ profile }) => ({ sites: await webTabs.chromeSites(profile) }),
  "web:bring-in": ({ profile, sites }) => webTabs.bringIn(profile, sites),
  "web:pages": ({ pages }, { webContentsId }) => {
    const host = windows.get(webContentsId)?.webContents;
    // Only websites this window hosts: a contents ID the page names is never trusted alone.
    keptPages.set(
      webContentsId,
      host ? pages.filter((p) => pageContents(host, p.contents) !== null) : [],
    );
    return {};
  },
  "web:history": async ({ words }) => ({ pages: await webTabs.history.search(words) }),
  "web:history-clear": async () => {
    await webTabs.history.clear();
    return {};
  },
  "web:browser": async () => {
    try {
      const info = await app.getApplicationInfoForProtocol("https://");
      return { name: info.name.replace(/\.app$/, ""), icon: info.icon.toDataURL() };
    } catch {
      return { name: "your browser", icon: null };
    }
  },
  "clipboard:read-text": async () => {
    for (const item of await systemClipboard.read())
      if (item.types.includes("text/plain"))
        return { text: await (await item.getType("text/plain")).text() };
    return { text: "" };
  },
  "clipboard:read-image": async () => {
    const items = await systemClipboard.read();
    // Text or Finder's files on the clipboard win: a file's icon is no picture to paste.
    if (items.some((i) => i.types.some((t) => t === "text/plain" || t === "text/uri-list")))
      return { kind: "none" };
    for (const item of items) {
      const type = item.types.find((t) => t.startsWith("image/"));
      if (!type) continue;
      const blob = await item.getType(type);
      if (!(blob instanceof Blob)) continue;
      return {
        kind: "image",
        type,
        data: Buffer.from(await blob.arrayBuffer()).toString("base64"),
      };
    }
    return { kind: "none" };
  },
  "clipboard:read-files": async () => {
    // Finder puts each copied file on the clipboard as an item of its own.
    const paths = new Set<string>();
    for (const item of await systemClipboard.read()) {
      const text = async (type: string) =>
        item.types.includes(type) ? ((await item.getType(type)) as Blob).text() : "";
      for (const p of readFilePaths(await text(FILES_TYPE), await text("text/uri-list")))
        paths.add(p);
    }
    return { paths: [...paths] };
  },
  "clipboard:write-files": async ({ paths }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { ok: false };
    const known = new Set([...folder.docs, ...folder.files, ...folder.folders]);
    const full = paths.filter((p) => known.has(p)).map((p) => path.join(folder.path, p));
    if (full.length === 0) return { ok: false };
    await systemClipboard.write([
      new ClipboardItem({ [FILES_TYPE]: filePathsPlist(full), "text/plain": full.join("\n") }),
    ]);
    return { ok: true };
  },
  "file:incoming": async ({ into, uriList, text, obsidianFiles }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    if (folder.mode !== "writable") return { kind: "failed", reason: "This folder is read-only." };
    if (into !== "" && !folder.folders.includes(into))
      return { kind: "failed", reason: `There's no folder ${into}.` };
    const found = await resolveIncoming(
      { uriList, text, obsidianFiles },
      await obsidianVaults(app.getPath("appData")),
    );
    if (found.paths.length) {
      const copied = await copyInto(folder, found.paths, into);
      if (copied.kind === "failed") return copied;
      await carryCopied(folder, copied.pairs);
      const now = await folders.refresh(webContentsId);
      return now
        ? { kind: "copied", paths: copied.paths, folder: now }
        : { kind: "failed", reason: "The folder closed." };
    }
    if (found.reason) return { kind: "failed", reason: found.reason };
    if (!found.text) return { kind: "failed", reason: "There was nothing Anur could use in that." };
    const file = await docFromText(path.join(folder.path, into), found.text);
    const now = await folders.refresh(webContentsId);
    return now
      ? { kind: "made", path: into ? `${into}/${file}` : file, folder: now }
      : { kind: "failed", reason: "The folder closed." };
  },
  "edit:paste": (_req, { webContentsId }) => {
    const win = windows.get(webContentsId);
    win?.webContents.paste();
    return { ok: !!win };
  },
  "file:import": async ({ sources, into }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { kind: "failed", reason: "No folder is open." };
    const copied = await copyInto(folder, sources, into);
    if (copied.kind === "failed") return copied;
    await carryCopied(folder, copied.pairs);
    const now = await folders.refresh(webContentsId);
    return now
      ? { kind: "copied", paths: copied.paths, folder: now }
      : { kind: "failed", reason: "The folder closed." };
  },
  "clipboard:write-image": async ({ dataUrl }) => {
    const png = nativeImage.createFromDataURL(dataUrl).toPNG();
    if (!png.length) return { ok: false };
    await systemClipboard.write([
      new ClipboardItem({ "image/png": new Blob([new Uint8Array(png)], { type: "image/png" }) }),
    ]);
    return { ok: true };
  },
  "doc:export-pdf": async ({ name, html }, { webContentsId }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.id === webContentsId);
    const safe = name.replace(/[\\/:*?"<>|]/g, " ").trim() || "Map";
    const picked = win
      ? await dialog.showSaveDialog(win, {
          title: "Export as PDF",
          defaultPath: path.join(app.getPath("documents"), `${safe}.pdf`),
          filters: [{ name: "PDF", extensions: ["pdf"] }],
        })
      : { canceled: true, filePath: undefined };
    if (picked.canceled || !picked.filePath) return { kind: "cancelled" };
    // A window nobody sees, with no access to Anur, only to print the page it's given.
    const page = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, javascript: false, contextIsolation: true },
    });
    try {
      const file = path.join(app.getPath("temp"), `anur-export-${String(Date.now())}.html`);
      await writeFile(file, html, "utf8");
      await page.loadFile(file);
      // The page's own sizes: the map's page landscape, the text's portrait.
      const pdf = await page.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
      });
      await writeFile(picked.filePath, pdf);
      await rm(file, { force: true });
      return { kind: "saved", path: picked.filePath };
    } catch (e) {
      return { kind: "failed", reason: (e as Error).message };
    } finally {
      page.destroy();
    }
  },
  "clipboard:write": async ({ text, html }) => {
    if (html === undefined) await systemClipboard.writeText(text);
    else
      await systemClipboard.write([new ClipboardItem({ "text/plain": text, "text/html": html })]);
    return { ok: true };
  },
  "link:copy": async ({ path: rel, heading, form }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { ok: false };
    await systemClipboard.writeText(await linkTo(folder.path, rel, heading, form));
    return { ok: true };
  },
  "doc:reveal": async ({ path: doc, how }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || ![...folder.docs, ...folder.files, ...folder.folders].includes(doc))
      return { ok: false };
    const file = path.join(folder.path, doc);
    if (how === "finder") {
      shell.showItemInFolder(file);
      return { ok: true };
    }
    return { ok: (await shell.openPath(file)) === "" };
  },
  "map:read": async ({ path: doc, text }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const ids = folder ? versionsFor(folder) : null;
    if (!folder || !ids || !device || !folder.docs.includes(doc)) return { ids: [], positions: {} };
    const me = device;
    return mapInOrder(`${folder.path}\u0000${doc}`, async () => {
      const at = await ids.locate(doc, text);
      if (!at) return { ids: [], positions: {} };
      const home = homeDir(folder.path, ids, doc);
      const marks = marksById(at.tree, at.ids);
      // Marks kept in .anur before they moved to the end of each heading (2026-12-02):
      // written into the file once, where its heading has none yet, then gone from .anur.
      const legacy = new MapMarks(home, me);
      const old = folder.mode === "writable" ? await legacy.read(at.doc) : {};
      if (Object.keys(old).length) {
        const changes = Object.entries(old).flatMap(([id, patch]) =>
          marks[id] ? [] : [{ id, patch }],
        );
        const r = await writeHeadingMarks(
          folder.path,
          doc,
          (rel, t) => ids.locate(rel, t),
          changes,
        );
        if (r.text !== null) {
          void ids.saved(doc, r.text);
          threadsFor(folder)?.ownWrite(doc, r.text);
        }
        changes.forEach((c, i) => {
          if (r.done[i]) marks[c.id] = { ...c.patch };
        });
        // Once the file is read: a mark whose heading is gone goes with it, and none comes back
        // over a sign someone takes out in Obsidian.
        if (r.before !== null) await legacy.clear(at.doc);
      }
      return {
        ids: at.ids,
        positions: await new MapLayouts(home, me).read(at.doc),
        marks,
      };
    });
  },
  "map:mark": async ({ path: doc, text, section, ...mark }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const ids = folder ? versionsFor(folder) : null;
    if (!folder || folder.mode !== "writable" || !ids || !device || !folder.docs.includes(doc))
      return { ok: false };
    return mapInOrder(`${folder.path}\u0000${doc}`, async () => {
      const at = await ids.locate(doc, text);
      if (!at?.ids.some((x) => x === section)) return { ok: false };
      // At the end of its heading in the file; the page, when it has the doc, writes its own.
      const r = await writeHeadingMarks(folder.path, doc, (rel, t) => ids.locate(rel, t), [
        { id: section, patch: mark },
      ]);
      if (r.text !== null) {
        void ids.saved(doc, r.text);
        threadsFor(folder)?.ownWrite(doc, r.text);
      }
      return { ok: r.done[0] ?? false };
    });
  },
  "map:ink": async ({ path: doc, text }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const ids = folder ? versionsFor(folder) : null;
    if (!folder || !ids || !device || !folder.docs.includes(doc)) return { strokes: [] };
    const at = await ids.locate(doc, text);
    if (!at) return { strokes: [] };
    return { strokes: await new MapInk(homeDir(folder.path, ids, doc), device).read(at.doc) };
  },
  "map:ink-change": async ({ path: doc, text, add, erase }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const ids = folder ? versionsFor(folder) : null;
    if (!folder || folder.mode !== "writable" || !ids || !device || !folder.docs.includes(doc))
      return { ok: false };
    const at = await ids.locate(doc, text);
    if (!at) return { ok: false };
    await new MapInk(homeDir(folder.path, ids, doc), device).change(at.doc, add, erase);
    return { ok: true };
  },
  "map:save": async ({ path: doc, text, positions, why }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const ids = folder ? versionsFor(folder) : null;
    if (!folder || !ids || !device || !folder.docs.includes(doc)) return { ok: false };
    const me = device;
    return mapInOrder(`${folder.path}\u0000${doc}`, async () => {
      const at = await ids.locate(doc, text);
      if (!at) return { ok: false };
      await new MapLayouts(homeDir(folder.path, ids, doc), me).write(at.doc, positions);
      const cleared = Object.values(positions).filter((p) => p === null).length;
      // Which step saved which places, to trace a map that comes back laid out differently.
      if (why)
        logLine(
          "info",
          "map",
          `${doc}: ${String(Object.keys(positions).length - cleared)} placed, ${String(cleared)} cleared (${why})`,
        );
      return { ok: true };
    });
  },
  "table:widths": async ({ path: doc, text }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const ids = folder ? versionsFor(folder) : null;
    if (!folder || !ids || !device || !folder.docs.includes(doc)) return { tables: {} };
    const me = device;
    return mapInOrder(`${folder.path}\u0000${doc}`, async () => {
      const at = await ids.locate(doc, text);
      if (!at) return { tables: {} };
      return { tables: await new TableWidths(homeDir(folder.path, ids, doc), me).read(at.doc) };
    });
  },
  "table:set-widths": async ({ path: doc, text, tables }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const ids = folder ? versionsFor(folder) : null;
    if (!folder || !ids || !device || !folder.docs.includes(doc)) return { ok: false };
    if (folder.mode !== "writable") return { ok: false };
    const me = device;
    return mapInOrder(`${folder.path}\u0000${doc}`, async () => {
      const at = await ids.locate(doc, text);
      if (!at) return { ok: false };
      await new TableWidths(homeDir(folder.path, ids, doc), me).write(at.doc, tables);
      return { ok: true };
    });
  },
  "agent:status": async ({ connect, agent }) => {
    const id = agent ?? appSettings.get().defaultAgent;
    return connect ? hub.connect(id) : hub.status(id);
  },
  "thread:list": async ({ path: doc, text }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return { threads: t ? await t.list(doc, text) : [] };
  },
  "thread:recent": async ({ all }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return {
      threads: t ? await (all ? t.recent(Number.POSITIVE_INFINITY, true) : t.recent()) : [],
    };
  },
  "tasks:mine": async (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { tasks: [], closed: [] };
    const me = (await peopleIn(folder.path)).find((p) => device && p.devices.includes(device));
    const found = me ? await myTasks(folder, [me.key, me.handle ?? "", me.name]) : [];
    // A closed task shows for 7 days after it closed; when, its doc's versions say.
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const history = versionsFor(folder);
    const closed = (
      await Promise.all(
        found
          .filter((t) => t.closed)
          .map(async (t) => {
            const text = history ? await textOf(path.join(folder.path, t.doc)) : null;
            const versions =
              history && text !== null
                ? await history.list(t.doc, text, t.path).catch(() => [])
                : [];
            const at = t.marks.status ? closedAt(versions, t.marks.status) : null;
            return at && at >= since && t.marks.status
              ? [{ doc: t.doc, path: t.path, index: t.index, status: t.marks.status, at }]
              : [];
          }),
      )
    )
      .flat()
      .sort((a, b) => b.at.localeCompare(a.at));
    return {
      closed,
      tasks: found
        .filter((t) => !t.closed)
        .map((t) => ({
          doc: t.doc,
          path: t.path,
          index: t.index,
          status: t.marks.status ?? "pending",
          ...(t.marks.priority ? { priority: t.marks.priority } : {}),
          ...(t.marks.due ? { due: t.marks.due } : {}),
          ...(t.marks.issue ? { issue: t.marks.issue } : {}),
        })),
    };
  },
  "task:execute": async ({ path: doc, section, agent }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!folder || !t || !folder.docs.includes(doc))
      return { kind: "refused", reason: "That doc isn't in this space." };
    const text = await textOf(path.join(folder.path, doc));
    if (text === null) return { kind: "refused", reason: "That doc couldn't be read." };
    // The list may be a moment old: find the box by its headings when its place moved.
    const tree = buildSectionTree(text, { fileName: path.basename(doc) });
    const same = (p: readonly string[]) =>
      p.length === section.path.length && p.every((x, i) => x === section.path[i]);
    const s = same(tree.sections[section.index]?.path ?? [])
      ? tree.sections[section.index]
      : tree.sections.find((x) => same(x.path));
    if (!s) return { kind: "refused", reason: "That task isn't in the doc any more." };
    const r = await t.start(
      doc,
      text,
      { index: s.index, path: s.path },
      "-",
      agent,
      undefined,
      "build",
    );
    return r.kind === "started" ? { kind: "started", thread: r.thread.id } : r;
  },
  "task:reopen": async ({ path: doc, section }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!folder || !t || !folder.docs.includes(doc)) return { ok: false };
    const text = await textOf(path.join(folder.path, doc));
    return { ok: text !== null && (await t.reopen(doc, text, section)) };
  },
  "decision:edit": async ({ home, id, decision }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !device || folder.mode !== "writable") return { ok: false };
    const text = decision.replace(/\s+/g, " ").trim();
    if (!text) return { ok: false };
    const store = committedFor(folder.path, device);
    const was = (await store.collected()).find((e) => e.id === id && e.home === home);
    if (was?.kind !== "decision") return { ok: false };
    const who = await personName(folder.path, appSettings.get().name).catch(() => null);
    await store.revise(home, id, { decision: text, who });
    return { ok: true };
  },
  "decisions:all": async (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !device) return { decisions: [] };
    return { decisions: spaceDecisions(await committedFor(folder.path, device).collected()) };
  },
  "agent:auth": ({ agent }) => {
    if (runsThreads(agent)) hub.send({ type: "auth", agent });
    return { agent, auth: hub.auth(agent), signIn: hub.signIn(agent) };
  },
  "agent:sign-in": ({ agent, method }) => {
    hub.clearSignIn(agent);
    hub.send({ type: "sign-in", agent, method });
    return {};
  },
  "agent:sign-in-cancel": ({ agent }) => {
    hub.send({ type: "sign-in-cancel", agent });
    return {};
  },
  "agent:options": ({ agent }, { webContentsId }) => {
    // Read once a launch; and again while only a lone model is known, as the "Auto" kept
    // from a Kiro session that opened before its models were listed, at most every 20 s.
    const stale =
      lone(choices.get(agent)) &&
      choices.get(agent).length > 0 &&
      Date.now() - (probedAt.get(agent) ?? 0) > 20_000;
    if ((!probed.has(agent) || stale) && runsThreads(agent)) {
      probedAt.set(agent, Date.now());
      probed.add(agent);
      hub.send({
        type: "probe",
        agent,
        // No folder open: an empty folder of Anur's own. Home would have the
        // agent look around it, and macOS ask about Downloads and Documents.
        cwd: folders.current(webContentsId)?.path ?? probeFolder(),
      });
    }
    const folder = folders.current(webContentsId);
    if (folder && runsThreads(agent)) threadsFor(folder)?.warm(agent);
    return { options: choices.get(agent) };
  },
  "agent:options-with": async ({ agent, picks }, { webContentsId }) => {
    if (!runsThreads(agent)) return { options: [] };
    const cwd = folders.current(webContentsId)?.path ?? probeFolder();
    return { options: await hub.choicesWith(agent, cwd, picks) };
  },
  "thread:start": async (
    {
      path: doc,
      text,
      section,
      message,
      agent,
      options,
      purpose,
      branch,
      files,
      fromAction,
      asked,
      plan,
      earlier,
      voice: byVoice,
      page: onPage,
      seen,
      style,
      private: privately,
      privateLocked,
      about,
    },
    { webContentsId },
  ) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!folder || !t || !threadable(folder, doc))
      return { kind: "refused", reason: "Chats need a doc in a folder Anur can write to." };
    const r = await t.start(
      doc,
      text,
      section,
      message,
      agent,
      options,
      purpose,
      branch,
      files ?? [],
      undefined,
      asked ?? false,
      plan ?? false,
      earlier ?? [],
      byVoice ? { seen: seen ?? "", style, page: onPage ?? false } : false,
      privateLocked ? "locked" : (privately ?? false),
      about,
    );
    if (byVoice && r.kind === "started") told.started(r.thread.id, seen ?? "");
    // A proposed action run from the map: its box points at the Build now.
    if (fromAction && r.kind === "started")
      await t.actionRun(doc, text, fromAction.thread, fromAction.action, r.thread.id);
    return r;
  },
  "thread:send": async (
    {
      thread,
      path: doc,
      text,
      message,
      files,
      voice: byVoice,
      page: onPage,
      agent,
      options,
      seen,
      runs,
      style,
    },
    { webContentsId },
  ) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!folder || !t || !threadable(folder, doc))
      return { kind: "refused", reason: "Chats need a doc in a folder Anur can write to." };
    // Sent with no page in front (a queued message): the doc as saved, which the page saved first.
    const saved = text === undefined ? await openDoc(folder, doc) : null;
    if (saved && saved.kind !== "doc") return { kind: "refused", reason: saved.reason };
    const docNow = saved?.text ?? text ?? "";
    if (files?.length) await t.attach(doc, docNow, thread, files);
    if (byVoice && agent) t.voiceTakes(thread, agent, options ?? []);
    // Said aloud: the agent is reminded its answer is heard, and the chat shows only the words said.
    return byVoice
      ? t.send(
          thread,
          doc,
          docNow,
          voiceMessage(
            message,
            newly(thread, "seen", seen),
            newly(thread, "runs", runs),
            style,
            onPage ?? false,
          ),
          undefined,
          undefined,
          message,
        )
      : t.send(thread, doc, docNow, message);
  },
  "preview:list": async ({ path: doc, text }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return { previews: t ? await t.listPreviews(doc, text) : [] };
  },
  "preview:update": async ({ path: doc, text, thread, parts }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (t && folder?.docs.includes(doc))
      await t.updatePreview(doc, text, thread, PreviewPart.array().parse(parts));
    return {};
  },
  "preview:unsaved": async ({ path: doc, text, proposed }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!folder || !t || !folder.docs.includes(doc)) return { ok: false };
    return { ok: await t.keepUnsaved(doc, text, proposed) };
  },
  "preview:apply": async ({ path: doc, text, thread, section, applied }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const ids = folder ? versionsFor(folder) : null;
    if (!folder || !ids || !folder.docs.includes(doc))
      return { kind: "refused", reason: "This folder is read-only." };
    const at = await ids.locate(doc, text);
    const i = at ? at.ids.indexOf(section as never) : -1;
    if (!at || i < 0) return { kind: "refused", reason: "That section is gone." };
    await ids.applied(
      doc,
      at.ids[i] as never,
      applied,
      at.tree.sections[i]?.path ?? [],
      `p${thread}`,
      thread,
    );
    return { kind: "ok" };
  },
  "thread:agent": ({ thread, agent }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (folder) threadsFor(folder)?.setAgent(thread, agent);
    return {};
  },
  "thread:option": ({ thread, id, value }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (folder) threadsFor(folder)?.setOption(thread, id, value);
    return {};
  },
  "history:list": async ({ path: rel, text, section }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const v = folder ? versionsFor(folder) : null;
    if (!folder || !v) return { versions: [], commits: [] };
    const [versions, commits] = await Promise.all([
      v.list(rel, text, section.path),
      sectionCommits(folder.path, rel, section.path),
    ]);
    return { versions, commits };
  },
  "history:restored": async ({ path: rel, text, section, from }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (folder) await versionsFor(folder)?.restored(rel, text, section, from);
    return {};
  },
  "finding:decide": async ({ thread, id, status, claim, scope, add }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { kind: "refused", reason: "No folder is open." };
    if (add) return t.decideFinding(thread, { add });
    if (!id || !status) return { kind: "refused", reason: "Say which finding, and keep or drop." };
    const done = await t.decideFinding(thread, {
      id,
      status,
      claim: claim ?? null,
      ...(scope ? { scope } : {}),
    });
    // The map's counts follow a decision kept or dropped (29.9).
    if (folder && pluginsOn(folder.path).includes("engineering")) systemNotify(folder.path);
    return done;
  },
  "findings:list": async ({ path: rel, text, section }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { findings: [] };
    const list = await t.listFindings(rel, text, section.index, section.path);
    return {
      // A person's own rules for their agent aren't the doc's decisions (2026-12-11): the chat they
      // were said in shows them, and they still reach that person's chats.
      findings: list
        .filter((f) => f.concerns !== "work")
        .map((f) => ({
          id: f.id,
          thread: f.thread,
          claim: f.claim,
          source: f.source,
          section: f.section,
          by: f.by,
          quote: f.quote,
          // Names show only on someone else's decisions.
          who: f.mine ? null : f.who,
          instead: f.instead,
          until: f.until,
          at: f.at,
          lapsed: f.lapsed,
          ...(f.thread === "" && f.home !== undefined ? { home: f.home } : {}),
          ...(f.private ? { private: true } : {}),
          disputed: f.disputed ?? null,
        })),
    };
  },
  "decision:revise": async ({ thread, home, id, action }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { kind: "refused", reason: "No folder is open." };
    const done = await t.reviseFinding(thread ? { thread } : { home: home ?? "" }, id, action);
    // The map's counts follow, such as a disagreement settled (29.9).
    if (folder && pluginsOn(folder.path).includes("engineering")) systemNotify(folder.path);
    return done;
  },
  "links:of": async ({ path: rel, text, section }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { out: [], into: [] };
    const { out, into } = await t.linksAround(rel, text, section.path);
    const seen = new Set<string>();
    return {
      out: out
        .filter((l) => l.doc !== rel)
        .filter((l) => {
          const key = `${l.doc ?? l.written}#${l.heading ?? ""}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((l) => ({ doc: l.doc, heading: l.heading, written: l.written })),
      into: into.map((l) => ({ doc: l.from.doc, path: l.from.path })),
    };
  },
  "inputs:list": async ({ path: rel, text, section }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { inputs: [] };
    const list = await t.listInputs(rel, text, section.index, section.path);
    return {
      inputs: list.map((c) => ({
        id: c.id,
        thread: c.thread,
        source: c.source,
        label: c.label,
        trust: c.trust,
        local: c.local,
      })),
    };
  },
  "inputs:add": async ({ path: rel, text, section, thread, files, links }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder?.mode === "writable" ? threadsFor(folder) : null;
    if (!t) return { error: "Inputs need a folder Anur can write to." };
    const r = await t.addInputs(rel, text, section.index, section.path, thread, files, links);
    const win = windows.get(webContentsId);
    // An attachment copied into the folder shows in the files panel.
    if ("added" in r && files.length && win) {
      const now = await folders.refresh(webContentsId);
      if (now) send(win, "folder:changed", now);
    }
    return r;
  },
  "inputs:pick-files": async (_req, { webContentsId }) => {
    const win = windows.get(webContentsId);
    if (!win) return { files: [] };
    const picked = await dialog.showOpenDialog(win, {
      title: "Attach files or folders",
      buttonLabel: "Attach",
      // Files and folders both, as in Claude: a folder goes as a whole.
      properties: ["openFile", "openDirectory", "multiSelections"],
    });
    return { files: picked.canceled ? [] : picked.filePaths };
  },
  "pastchats:list": async () => {
    const on = appSettings.get().agents;
    const homes = chatHomes();
    const lists = await Promise.all([
      on.includes("claude-code") ? listClaudeCode(homes["claude-code"]) : [],
      on.includes("kiro") ? listKiro(homes.kiro) : [],
    ]);
    return { chats: lists.flat().sort((a, b) => b.at.localeCompare(a.at)) };
  },
  "pastchats:take": async ({ agent, id }) => {
    // Only an agent's own chats are read, never another file the page names.
    if (!isInside(chatHomes()[agent], id))
      return { kind: "failed", reason: "That chat isn't there." };
    try {
      const chat = await chatAt(agent, id);
      const turns = await turnsOf(agent, id);
      if (!chat || !turns.length) return { kind: "failed", reason: "That chat has nothing in it." };
      const md = transcript({
        title: chat.title,
        source: AGENT_NAME[agent],
        agentName: AGENT_NAME[agent],
        at: chat.at,
        folder: chat.folder,
        turns,
      });
      return { kind: "saved", path: await keepTranscript(pastedChats, chat.title, md) };
    } catch (e) {
      return { kind: "failed", reason: (e as Error).message };
    }
  },
  "pastchats:paste": async ({ text }) => {
    const title = titleFrom(text) || "Chat from Claude";
    const md = `# ${title}\n\nA chat from Claude, pasted into Anur.\n\n${text.trim()}\n`;
    return { kind: "saved", path: await keepTranscript(pastedChats, title, md) };
  },
  "pastchats:open-export": async (_req, { webContentsId }) => {
    const win = windows.get(webContentsId);
    if (!win) return { kind: "none" };
    const picked = await dialog.showOpenDialog(win, {
      title: "Open Claude's export",
      buttonLabel: "Open",
      filters: [{ name: "Claude export", extensions: ["zip"] }],
      properties: ["openFile"],
    });
    const zip = picked.filePaths[0];
    if (picked.canceled || !zip) return { kind: "none" };
    const chats = await readExport(zip);
    if (!chats)
      return {
        kind: "failed",
        reason: "That isn't Claude's export: it has no conversations.json.",
      };
    openExport = { zip, chats };
    return { kind: "chats", zip, chats: chats.map(({ id, title, at }) => ({ id, title, at })) };
  },
  "pastchats:take-export": async ({ zip, id }) => {
    const chat = openExport?.zip === zip ? openExport.chats.find((c) => c.id === id) : undefined;
    if (!chat) return { kind: "failed", reason: "Open the export again." };
    const title = titleFrom(chat.title);
    const md = transcript({
      title,
      source: "Claude",
      agentName: "Claude",
      at: chat.at || null,
      folder: null,
      turns: chat.turns,
    });
    return { kind: "saved", path: await keepTranscript(pastedChats, title, md) };
  },
  "inputs:paste-image": ({ type, data }) =>
    savePasted(pastedImages, type, Buffer.from(data, "base64")),
  "inputs:picture": async ({ path: file }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const full = path.isAbsolute(file) ? file : folder ? path.resolve(folder.path, file) : null;
    const type = full ? IMAGE_TYPES[path.extname(full).toLowerCase()] : undefined;
    if (!full || !type) return { kind: "none" };
    // A PNG or JPEG is made small, in its own shape: a card needs no more.
    const whole = nativeImage.createFromPath(full);
    if (!whole.isEmpty()) {
      const small = whole.getSize().height > 256 ? whole.resize({ height: 256 }) : whole;
      return { kind: "picture", dataUrl: small.toDataURL() };
    }
    // Any other kind goes whole, as the page draws it.
    try {
      if ((await stat(full)).size > MAX_IMAGE_BYTES) return { kind: "none" };
      const bytes = await readFile(full);
      return { kind: "picture", dataUrl: `data:${type};base64,${bytes.toString("base64")}` };
    } catch {
      return { kind: "none" };
    }
  },
  "inputs:remove": async ({ path: rel, text, thread, input }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return { ok: t ? await t.removeInput(rel, text, thread, input) : false };
  },
  "agent:sessions": async () => ({
    live: hub.liveSessions(),
    limit: appSettings.get().sessionLimit,
    memoryMb: hub.liveSessions() > 0 ? await agentMemoryMb(hub.hostPid()) : null,
  }),
  "agent:set-session-limit": async ({ limit }) => {
    await appSettings.set({ sessionLimit: limit });
    hub.setLimit(limit);
    return {
      live: hub.liveSessions(),
      limit,
      memoryMb: hub.liveSessions() > 0 ? await agentMemoryMb(hub.hostPid()) : null,
    };
  },
  "features:get": () => appSettings.get().features,
  // Nothing can be turned off (2026-12-12): what is saved is always every feature on.
  "features:set": async () => {
    const features = { ...DEFAULT_FLAGS };
    await appSettings.set({ features });
    for (const win of windows.values()) send(win, "features:changed", features);
    return features;
  },
  "update:status": () => ({
    state: updateState(),
    version: app.getVersion(),
  }),
  "update:check": () => {
    checkNow();
    return { ok: updateState().kind !== "off" };
  },
  "update:download": () => {
    download();
    return { ok: updateState().kind === "downloading" };
  },
  "app:whats-new": async ({ seen }) => {
    const file = whatsNewFile();
    const saved = await readFile(file, "utf8")
      .then((t) => JSON.parse(t) as { version?: string; notes?: string[] })
      .catch(() => null);
    // Only on the version it was saved for: an update that didn't install shows nothing.
    if (!saved?.version || saved.version !== app.getVersion() || !saved.notes?.length) return null;
    if (seen) await rm(file, { force: true });
    return { version: saved.version, notes: saved.notes };
  },
  "app:dev-version": () => (isRelease ? null : devVersion()),
  "app:print-preview": async ({ title }, { webContentsId }) => {
    const win = windows.get(webContentsId);
    if (!win) return { kind: "failed", reason: "The window closed." };
    try {
      // The print styles decide what's in it and the sheet: the doc upright, the map landscape.
      const pdf = await win.webContents.printToPDF({
        preferCSSPageSize: true,
        printBackground: true,
      });
      const file = path.join(app.getPath("temp"), `Anur print ${String(Date.now())}.pdf`);
      await writeFile(file, pdf);
      const preview = new BrowserWindow({
        width: 900,
        height: 1000,
        title: `Print preview: ${title}`,
        parent: win,
        webPreferences: { plugins: true, sandbox: true, contextIsolation: true },
      });
      preview.setMenuBarVisibility(false);
      preview.on("closed", () => {
        void rm(file, { force: true });
      });
      await preview.loadURL(pathToFileURL(file).href);
      return { kind: "shown" };
    } catch (e) {
      logLine("warn", "print", `no preview: ${String(e)}`);
      return { kind: "failed", reason: "Couldn't make the print preview." };
    }
  },
  "app:slow": ({ text }, { webContentsId }) => {
    logLine("warn", "slow", `${text} (window ${String(webContentsId)}, ${app.getVersion()})`);
    const win = windows.get(webContentsId);
    if (win && /hasn't drawn|drew again| took \d/.test(text))
      logLine("warn", "slow", windowState(win));
    logMemory();
    return {};
  },
  "app:startup-mark": ({ name }, { webContentsId }) => {
    startupMark(name, app.getVersion(), `window ${String(webContentsId)}`);
    return {};
  },
  "update:restart": () => {
    const { kind } = updateState();
    if (kind !== "ready" && kind !== "available") return { ok: false };
    restartToUpdate();
    return { ok: true };
  },
  "tour:status": async () => {
    // Checks don't see it unless they ask, so other checks' screenshots stay clean.
    if (isCheck && !process.env.ANUR_CHECK_TOUR) return { show: false };
    const seen = await readFile(path.join(app.getPath("userData"), "tour.json"), "utf8").then(
      () => true,
      () => false,
    );
    return { show: !seen };
  },
  "tour:done": async () => {
    await writeFile(
      path.join(app.getPath("userData"), "tour.json"),
      JSON.stringify({ seen: true }),
    );
    return { ok: true };
  },
  "opener:status": async () => {
    const current = await markdownOpener();
    return {
      // Only the installed app can be the opener; a dev build would hand .md files to Electron.
      can: process.platform === "darwin" && (app.isPackaged || !!process.env.ANUR_CHECK_OPENER),
      isAnur: current?.id === (isRelease ? BUNDLE_ID : DEV_BUNDLE_ID),
      current: current?.name ?? null,
      dismissed: await openerOffer().dismissed(),
    };
  },
  "opener:act": async ({ action }) => {
    if (action === "dismiss") {
      await openerOffer().dismiss();
      return { ok: true };
    }
    if (!app.isPackaged) return { ok: false };
    return { ok: await makeMarkdownOpener(isRelease ? BUNDLE_ID : DEV_BUNDLE_ID) };
  },
  "skill:status": async () =>
    claudeSkill
      ? claudeSkill.status()
      : { added: false, dismissed: false, claude: false, current: false },
  "skill:act": async ({ action }) => {
    if (!claudeSkill) return { kind: "failed", reason: "Anur is still starting." };
    try {
      if (action === "add" || action === "update") await claudeSkill.add();
      else if (action === "remove") await claudeSkill.remove();
      else await claudeSkill.dismiss();
      return { kind: "done" };
    } catch (e) {
      return { kind: "failed", reason: e instanceof Error ? e.message : String(e) };
    }
  },
  "system:repoDirs": (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || !pluginsOn(folder.path).includes("engineering")) return { repos: [] };
    // Code repos only: a notes or docs repo stays in the tree with the other folders.
    const copyOf = new Map(findRepos(folder.path).copies.map((c) => [c.dir, c.of]));
    return {
      repos: includedRepoDirs(folder.path)
        .filter((d) => d !== "." && looksLikeCode(path.join(folder.path, d)))
        .map((dir) => ({ dir, copyOf: copyOf.get(dir) ?? null })),
    };
  },
  "anur:publicRepo": async (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder || folder.mode !== "writable") return { folder: null, repo: null };
    return { folder: folder.path, repo: await publicRepoFor(folder.path) };
  },
  "engineering:offer": (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { folder: null, repos: 0, on: false };
    return {
      folder: folder.path,
      repos: codeRepos(folder.path),
      on: pluginsOn(folder.path).includes("engineering"),
    };
  },
  "tasks:list": (_, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (!folder) return { reports: [] };
    reportWatch.ensure(folder.path);
    return { reports: listReports(folder.path) };
  },
  "tasks:against": async ({ id, target, answer }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const r = folder ? readReport(folder.path, id) : null;
    const f = r?.against?.find((x) => x.target === target);
    if (!folder || !r || !f || !device) return { ok: false };
    const status = answer === "does" ? ("confirmed" as const) : ("dismissed" as const);
    writeReport(folder.path, {
      ...r,
      against: (r.against ?? []).map((x) => (x.target === target ? { ...x, status } : x)),
    });
    // The person's word, after the agent's, in their own file: the PR check reads the last.
    const repo = r.lines.find((l) => l.file === f.file)?.repo ?? r.lines[0]?.repo ?? "";
    await committedFor(folder.path, device).noteAgainst(repo, {
      target,
      task: id,
      file: f.file,
      line: f.line,
      why: f.why,
      confidence: f.confidence,
      status,
    });
    return { ok: true };
  },
  "tasks:get": ({ id }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    return { report: folder ? readReport(folder.path, id) : null };
  },
  "taskHooks:status": async () =>
    taskHooks ? taskHooks.status() : { claude: false, added: false, current: false },
  "taskHooks:act": async ({ action }) => {
    if (!taskHooks) return { kind: "failed", reason: "Anur is still starting." };
    try {
      if (action === "add") await taskHooks.add();
      else await taskHooks.remove();
      return { kind: "done" };
    } catch (e) {
      return { kind: "failed", reason: e instanceof Error ? e.message : String(e) };
    }
  },
  "thread:skip-option": async ({ thread, path: rel, text, option, skip }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!folder || !t || !threadable(folder, rel)) return { ok: false };
    return { ok: await t.skipOption(rel, text, thread, option, skip) };
  },
  "thread:explore-option": async (
    { thread, path: rel, text, option, ask, agent, options, files },
    { webContentsId },
  ) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!folder || !t || !threadable(folder, rel))
      return { kind: "refused", reason: "Chats need a doc in a folder Anur can write to." };
    return t.exploreOption(rel, text, thread, option, ask, { agent, options, files });
  },
  "thread:unuse-option": async ({ thread, path: rel, text, option }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    return { ok: t ? await t.unuseOption(rel, text, thread, option) : false };
  },
  "thread:use-option": async ({ thread, path: rel, text, option, how }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    const t = folder ? threadsFor(folder) : null;
    if (!t) return { ok: false };
    return { ok: await t.useOption(rel, text, thread, option, how) };
  },
  "thread:lands": ({ threads }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    return { lands: folder ? (threadsFor(folder)?.landing(threads) ?? []) : [] };
  },
  "thread:stop": ({ thread }, { webContentsId }) => {
    const folder = folders.current(webContentsId);
    if (folder) threadsFor(folder)?.stop(thread);
    return {};
  },
  "thread:permission": ({ request, option }, { webContentsId }) => {
    hub.send({ type: "permission", request, option });
    const folder = folders.current(webContentsId);
    if (folder) threadsFor(folder)?.answered(request);
    return {};
  },
};

/** What's slow after launch, all session, as `[slow]` lines (session-watch.ts). */
const logMemory = memoryLogger(
  async () => {
    const metrics = app.getAppMetrics();
    const mb = (kb: number) => Math.round(kb / 1024);
    const anurKb = metrics.reduce((n, p) => n + p.memory.workingSetSize, 0);
    const gpuKb = metrics
      .filter((p) => p.type === "GPU")
      .reduce((n, p) => n + p.memory.workingSetSize, 0);
    const live = hub.liveSessions();
    return {
      totalGb: totalGb(),
      swap: await swapNow(),
      anurMb: mb(anurKb),
      gpuMb: mb(gpuKb),
      agentsMb: live > 0 ? await agentMemoryMb(hub.hostPid()) : null,
      liveSessions: live,
    };
  },
  (text) => {
    logLine("warn", "slow", text);
  },
);

const sessionWatch = new SessionWatch(
  (text) => {
    logLine("warn", "slow", `${text} (${app.getVersion()})`);
    logMemory();
  },
  () => process.uptime() * 1000 > LAUNCH_MS,
);

function registerIpc() {
  for (const channel of CHANNELS) {
    const run = guarded(channel, handlers[channel] as Handler<typeof channel>, (s) =>
      senders.isTrusted(s),
    );
    ipcMain.handle(channel, (event, raw) => {
      const start = performance.now();
      const id = event.sender.id;
      const call = sessionWatch.begin(channel, `window ${String(id)}`);
      return Promise.resolve(
        run({ webContentsId: id, frameUrl: event.senderFrame?.url ?? null }, raw),
      )
        .then((response) => {
          usage?.fromIpc(channel, raw, response);
          return response;
        })
        .finally(() => {
          slowCall(channel, performance.now() - start, app.getVersion(), `window ${String(id)}`);
          sessionWatch.end(call);
        });
    });
  }
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: "Anur",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 14, y: 14 },
    // A click on a window that isn't in front also does what it lands on,
    // so clicking a row in another Anur window then ⌘V pastes there.
    acceptFirstMouse: true,
    webPreferences: {
      preload: path.join(here, "..", "preload", "index.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      // Websites in Anur's tabs; main gives each only the web session (web/web-tabs.ts).
      webviewTag: true,
      spellcheck: true,
      // Chromium missed macOS showing a window again: its page stayed hidden, drew
      // nothing and clicks waited for a focus change. Always drawn, it never goes hidden.
      backgroundThrottling: false,
    },
  });
  const id = win.webContents.id;
  windows.set(id, win);
  senders.add(id);
  // The title is the space's name, set by main: the page's own <title> loading
  // later turned reopened windows back into "Anur".
  win.on("page-title-updated", (e) => {
    e.preventDefault();
  });
  // A two-finger swipe goes back and forward, as in Chrome (when the Mac's trackpad allows it).
  win.on("swipe", (_e, direction) => {
    if (direction === "right") send(win, "app:command", { command: "back" });
    else if (direction === "left") send(win, "app:command", { command: "forward" });
  });
  // A window that stops answering, its page crashing, and what it reports going wrong.
  const where = `window ${String(id)}`;
  const spaceOf = () => folders.current(id)?.path ?? "no space";
  win.on("unresponsive", () => {
    logLine("warn", where, `stopped responding (${spaceOf()})`);
  });
  win.on("responsive", () => {
    logLine("info", where, "responding again");
  });
  win.webContents.on("render-process-gone", (_e, d) => {
    logLine("error", where, `page process gone: ${d.reason}, exit code ${String(d.exitCode)}`);
  });
  win.webContents.on("console-message", (e) => {
    if (e.level === "warning" || e.level === "error")
      logLine(
        e.level === "error" ? "error" : "warn",
        `${where} page`,
        `${e.message} (${e.sourceId.split("/").pop() ?? ""}:${String(e.lineNumber)})`,
      );
  });
  win.on("closed", () => {
    const folder = folders.current(id);
    const shown = shownDoc.get(id);
    if (folder && shown) void versionsFor(folder)?.endSession(shown);
    shownDoc.delete(id);
    windows.delete(id);
    docWatcher.stop(id);
    folderWatch.stop(id);
    senders.remove(id);
    if (folder && device && folder.mode === "writable")
      quitNotes.add(noteQuit(folder.path, device).catch(() => undefined));
    // Its plugins' quit work, such as Git's push, once no other window shows the folder.
    if (
      folder &&
      ![...windows.keys()].some((other) => folders.current(other)?.path === folder.path)
    ) {
      quitNotes.add(plugins.closeFolder(folder.path).catch(() => undefined));
      trackers.forget(folder.path);
    }
    void folders.close(id);
  });

  // The window only ever shows Anur's own page; links open nowhere until
  // there is a rule for them.
  win.webContents.on("will-navigate", (event) => {
    event.preventDefault();
  });
  // A folder's page in its frame goes only to the folder's other pages (web-page.ts).
  win.webContents.on("will-frame-navigate", (event) => {
    if (!event.isMainFrame && !event.url.startsWith(`${PAGE_SCHEME}:`)) event.preventDefault();
  });
  // A link the page followed by itself gets as far as the policy, which stops it and
  // leaves the frame empty: the page is shown again.
  win.webContents.on("did-fail-load", (_e, _code, _why, url, isMainFrame) => {
    if (!isMainFrame && !url.startsWith(`${PAGE_SCHEME}:`)) send(win, "page:left", {});
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  // A website in a tab is a <webview> in its own session, with none of Anur (web/web-tabs.ts).
  webTabs.guard(win);
  // Anur uses no WebRTC; a folder's page in its frame gets none over UDP either (web-page.ts).
  win.webContents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
  // Right-click on text: Electron shows no menu of its own. Places with their own
  // menu (the map, the file list, tables) stop the event, so this never doubles them.
  win.webContents.on("context-menu", (_e, params) => {
    const wc = win.webContents;
    const items = textMenuItems(params, {
      replaceMisspelling: (word) => {
        wc.replaceMisspelling(word);
      },
      learnSpelling: (word) => wc.session.addWordToSpellCheckerDictionary(word),
      lookUp: () => {
        wc.showDefinitionForSelection();
      },
      search: (text) =>
        void shell.openExternal(`https://www.google.com/search?q=${encodeURIComponent(text)}`),
      openLink: (url) => void shell.openExternal(url),
      copyLink: (url) => void systemClipboard.writeText(url),
    });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  win.once("ready-to-show", () => {
    win.show();
  });

  // Check runs mark the page with #check, which lets a probe reach the editor.
  const hash = isCheck ? "#check" : "";
  if (devUrl) void win.loadURL(devUrl + hash);
  else void win.loadFile(path.join(here, "..", "renderer", "index.html"), { hash: hash.slice(1) });
  return win;
}

/** A window at a stall: whether macOS has it in front, where, and how busy the GPU process is. */
function windowState(win: BrowserWindow): string {
  const shown = screen.getDisplayMatching(win.getBounds());
  const all = screen.getAllDisplays();
  const gpu = app.getAppMetrics().find((m) => m.type === "GPU");
  const yes = (b: boolean) => (b ? "yes" : "no");
  return [
    `window ${String(win.webContents.id)} (${win.getTitle()})`,
    // Electron's shown: not hidden or minimised. Whether macOS had it visible is in its own log.
    `focused ${yes(win.isFocused())}, shown ${yes(win.isVisible())}, minimised ${yes(win.isMinimized())}`,
    `display ${String(all.findIndex((d) => d.id === shown.id) + 1)} of ${String(all.length)} at ${String(shown.displayFrequency)} Hz`,
    `front window ${String(BrowserWindow.getFocusedWindow()?.webContents.id ?? "none")}`,
    `GPU process ${gpu ? `${String(Math.round(gpu.cpu.percentCPUUsage))}% CPU` : "not found"}`,
  ].join("; ");
}

function focusedOrNew(): BrowserWindow {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? createWindow();
}

/** Once the window's page is up and listening; a new window gets a moment to mount. */
const whenLoaded = (win: BrowserWindow) =>
  win.webContents.isLoading()
    ? new Promise<void>((resolve) => {
        win.webContents.once("did-finish-load", () => {
          setTimeout(resolve, 400);
        });
      })
    : Promise.resolve();

/** A Markdown file opened from Finder: open the folder it belongs to, then the doc. */
/** Null once the doc is shown; else why it couldn't be, as when another app holds its folder. */
async function openMarkdownFile(
  chosen: string,
  section: string | null = null,
): Promise<string | null> {
  const file = await realpath(chosen).catch(() => chosen);
  // A folder handed over by macOS opens as the folder, in a window of its own
  // unless one already has it.
  if (
    await stat(file).then(
      (s) => s.isDirectory(),
      () => false,
    )
  ) {
    const id = folders.windowFor(file);
    const open = id === null ? undefined : windows.get(id);
    if (open) {
      if (open.isMinimized()) open.restore();
      open.focus();
      return null;
    }
    const win = focusedOrNew();
    await whenLoaded(win);
    const outcome = await openFolderIn(win, file);
    return outcome.kind === "refused" ? outcome.reason : null;
  }
  const open = [...windows.keys()].flatMap((id) => folders.current(id)?.path ?? []);
  const recent = await readRecent(app.getPath("userData")).catch(() => []);
  const folder = await folderFor(file, open, recent, homedir());
  const id = folders.windowFor(folder);
  let target = id === null ? undefined : windows.get(id);
  /** The folder was opened just now: its page needs a moment before it can open a doc. */
  let fresh = false;
  let why: string | null = null;
  if (!target) {
    fresh = true;
    const win = focusedOrNew();
    await whenLoaded(win);
    const outcome = await openFolderIn(win, folder);
    const at =
      outcome.kind === "opened"
        ? folders.windowFor(outcome.folder.path)
        : outcome.kind === "elsewhere"
          ? outcome.windowId
          : null;
    target = at === null ? undefined : windows.get(at);
    if (outcome.kind === "refused") why = outcome.reason;
    if (outcome.kind === "cancelled") why = "The person cancelled opening its folder.";
  }
  const root = target ? folders.current(target.webContents.id)?.path : undefined;
  if (!target || !root) return why ?? `Anur couldn't open ${folder}.`;
  await whenLoaded(target);
  // A file made a moment ago, as one saved and opened at once, isn't in the
  // folder's list until it's read again: read it now, so the doc opens.
  const now = await folders.refresh(target.webContents.id);
  if (now) send(target, "folder:changed", now);
  if (fresh)
    await new Promise((resolve) => {
      setTimeout(resolve, 800);
    });
  if (target.isMinimized()) target.restore();
  target.focus();
  const rel = path.relative(root, file).split(path.sep).join("/");
  await openDocIn(target, rel, section, undefined, true);
  return null;
}

/**
 * An Anur link clicked anywhere: the doc opens in the copy of its space on
 * this Mac, wherever that is. With none open or recent, the person can clone
 * it from GitHub or point at the folder.
 */
async function openAnurLink(url: string): Promise<void> {
  const link = readAnurLink(url);
  if (!link) return;
  const open = [...windows.keys()].flatMap((id) => folders.current(id)?.path ?? []);
  const recent = await readRecent(app.getPath("userData")).catch(() => []);
  const go = async (at: { home: string; file: string | null }) => {
    await openMarkdownFile(at.file ?? at.home, at.file ? link.heading : null);
  };
  const here = await findLinked(link, [...open, ...recent]);
  if (here) return go(here);
  const win = focusedOrNew();
  await whenLoaded(win);
  const doc = (link.file.split("/").pop() ?? link.file).replace(/\.md$/i, "");
  const repoName = link.repo?.split("/").pop() ?? null;
  const buttons = [...(link.repo ? ["Open from GitHub"] : []), "Choose Folder…", "Cancel"];
  const { response } = await dialog.showMessageBox(win, {
    message: `${repoName ?? "The folder this link is in"} isn't open on this Mac`,
    detail: `The link is to ${doc} in it.`,
    buttons,
    defaultId: 0,
    cancelId: buttons.length - 1,
  });
  const picked = buttons[response];
  let folder: string | null = null;
  if (picked === "Open from GitHub" && link.repo) {
    const base = await dialog.showOpenDialog(win, {
      title: `Choose where to put ${repoName ?? link.repo}`,
      buttonLabel: "Clone here",
      defaultPath: path.join(homedir(), "Anur"),
      properties: ["openDirectory", "createDirectory"],
    });
    const at = base.canceled ? undefined : base.filePaths[0];
    if (!at) return;
    const r = await plugins.openFrom("git", link.repo, at);
    if ("error" in r) {
      await dialog.showMessageBox(win, { message: "Anur couldn't clone it", detail: r.error });
      return;
    }
    folder = r.folder;
    await plugins.setOn(folder, "git", true).catch(() => undefined);
  } else if (picked === "Choose Folder…") {
    const chosen = await dialog.showOpenDialog(win, {
      title: `Choose the folder ${doc} is in`,
      properties: ["openDirectory"],
    });
    folder = chosen.canceled ? null : (chosen.filePaths[0] ?? null);
  }
  if (!folder) return;
  const there = await findLinked(link, [folder]);
  if (there) return go(there);
  await dialog.showMessageBox(win, {
    message: `${doc} isn't in that folder`,
    detail: "Choose the copy of the folder the link was made in.",
  });
}

/** Open `rel` on the window's page; a file made a moment ago is listed first, so it opens. */
async function openDocIn(
  win: BrowserWindow,
  rel: string,
  section: string | null,
  view?: "map",
  outside = false,
) {
  const id = win.webContents.id;
  if (!folders.current(id)?.docs.includes(rel)) {
    const now = await folders.refresh(id);
    if (now) send(win, "folder:changed", now);
  }
  send(win, "app:open-doc", {
    path: rel,
    section,
    ...(view ? { view } : {}),
    ...(outside ? { outside } : {}),
  });
}

/** Whether a window has this space open: a folder is known to windows by its real path. */
async function openInWindow(folder: string): Promise<boolean> {
  const real = await realpath(folder).catch(() => folder);
  return folders.windowFor(real) !== null;
}

/** A saved window spot still on a screen: one left on an unplugged display opens where new ones do. */
function onSomeScreen(b: WindowBounds): boolean {
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return w >= 100 && h >= 50;
  });
}

/** The menu bar, built again as spaces open, so Open Recent is current. */
async function refreshAppMenu(): Promise<void> {
  const spaces = await spacesIn(await readRecent(app.getPath("userData")).catch(() => []));
  Menu.setApplicationMenu(
    buildMenu({
      recent: recentRows(spaces),
      openRecent: (at) => {
        void openRecentSpace(at);
      },
      openFolder: () => {
        void chooseFolder(focusedOrNew());
      },
      newFolder: () => {
        void newFolder(focusedOrNew());
      },
      checkUpdates: () => {
        checkNow();
        send(focusedOrNew(), "app:command", { command: "updates" });
      },
      newWindow: () => {
        createWindow();
      },
      insert: (id) => {
        const win = BrowserWindow.getFocusedWindow();
        if (win) send(win, "editor:insert", { id });
      },
      command: (command) => {
        // Report a Bug works from the menu with no window focused, as on another Space.
        const win =
          BrowserWindow.getFocusedWindow() ??
          (command === "report-bug"
            ? (BrowserWindow.getAllWindows().find((w) => w.isVisible()) ?? null)
            : null);
        if (!win) return;
        if (command === "report-bug") {
          openReport(win);
          return;
        }
        send(win, "app:command", { command });
      },
      isDev: Boolean(devUrl),
    }),
  );
}

/** A space picked in Open Recent: its window comes forward, else it opens as Open Folder would. */
async function openRecentSpace(at: string): Promise<void> {
  const win = focusedOrNew();
  await whenLoaded(win);
  const outcome = await openFolderIn(win, at);
  if (outcome.kind === "refused")
    await dialog.showMessageBox(win, {
      type: "warning",
      message: "Anur can't open this space",
      detail: outcome.reason,
    });
}

/** The Dock's menu, as VS Code's: New Window, then the last five spaces; macOS adds the open windows. */
async function refreshDockMenu(): Promise<void> {
  if (process.platform !== "darwin" || isCheck) return;
  const spaces = (await spacesIn(await readRecent(app.getPath("userData")).catch(() => []))).slice(
    0,
    5,
  );
  const openSpace = async (at: string) => {
    const id = folders.windowFor(at);
    const open = id === null ? undefined : windows.get(id);
    if (open) {
      if (open.isMinimized()) open.restore();
      open.focus();
      return;
    }
    const win = createWindow();
    await whenLoaded(win);
    await openFolderIn(win, at);
  };
  app.dock?.setMenu(
    Menu.buildFromTemplate([
      {
        label: "New Window",
        click: () => {
          createWindow();
        },
      },
      ...(spaces.length ? [{ type: "separator" as const }] : []),
      ...spaces.map((at) => ({
        label: path.basename(at),
        click: () => {
          void openSpace(at);
        },
      })),
    ]),
  );
}

/** Files macOS asked Anur to open before it was ready, as when a double-click launched it. */
const filesToOpen: string[] = [];
let readyForFiles = false;
/** Anur links clicked before Anur was ready, as when one launched it. */
const linksToOpen: string[] = [];
app.on("open-url", (event, url) => {
  event.preventDefault();
  if (readyForFiles) void openAnurLink(url);
  else linksToOpen.push(url);
});
app.on("open-file", (event, file) => {
  event.preventDefault();
  if (readyForFiles) void openMarkdownFile(file);
  else filesToOpen.push(file);
});

/** For checks: ANUR_SCREENSHOT=<file.png> saves the first window once drawn, then quits. */
function screenshotThenQuit(win: BrowserWindow, file: string) {
  win.webContents.once("did-finish-load", () => {
    setTimeout(() => {
      void (async () => {
        if (process.env.ANUR_SCREENSHOT_DRAG) {
          // Drag the left divider 120px right and the right divider 100px left,
          // or, with ANUR_SCREENSHOT_DRAG=narrow, both panels to their narrowest.
          const [w] = win.getContentSize();
          const drag = async (from: number, to: number) => {
            const y = 400;
            win.webContents.sendInputEvent({
              type: "mouseDown",
              x: from,
              y,
              button: "left",
              clickCount: 1,
            });
            for (let x = from; from < to ? x <= to : x >= to; x += from < to ? 20 : -20) {
              win.webContents.sendInputEvent({
                type: "mouseMove",
                x,
                y,
                modifiers: ["leftbuttondown"],
              });
              await new Promise((r) => setTimeout(r, 16));
            }
            win.webContents.sendInputEvent({
              type: "mouseUp",
              x: to,
              y,
              button: "left",
              clickCount: 1,
            });
          };
          const width = w ?? 1440;
          if (process.env.ANUR_SCREENSHOT_DRAG === "narrow") {
            await drag(48 + 260, 40);
            await drag(width - 300, width - 20);
          } else {
            await drag(48 + 260, 48 + 380);
            await drag(width - 300, width - 400);
          }
          await new Promise((r) => setTimeout(r, 200));
        }
        const clicks = process.env.ANUR_SCREENSHOT_CLICK;
        if (clicks) {
          // Click buttons by the start of their visible text (or, for an icon, its label), in order, such as "Engineering,Archive,Old".
          for (const entry of clicks.split(",")) {
            // "right:Label" right-clicks it instead, for its menu (answered by ANUR_SCREENSHOT_POPUP).
            const right = entry.startsWith("right:");
            const label = right ? entry.slice(6) : entry;
            const act = right
              ? `dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, button: 2 }))`
              : "click()";
            await win.webContents.executeJavaScript(
              `[...document.querySelectorAll("button, input[type=checkbox]")].find((b) => (b.textContent.trim() || b.getAttribute("aria-label") || "").startsWith(${JSON.stringify(label)}))?.${act}`,
            );
            await new Promise((r) => setTimeout(r, 150));
          }
        }
        // ANUR_SCREENSHOT_TYPE types text into the page, at the start of the
        // line ANUR_SCREENSHOT_LINE names; ANUR_SCREENSHOT_KEYS then presses
        // keys such as "meta+alt+2,Tab". The quit that follows the screenshot
        // also checks that pending typing is saved before the window closes.
        const typed = process.env.ANUR_SCREENSHOT_TYPE;
        const keys = process.env.ANUR_SCREENSHOT_KEYS;
        if (typed !== undefined || keys) {
          // The line drawn on the page, or the table cell, whose text starts with
          // ANUR_SCREENSHOT_LINE; a cell gets focus with the caret at its end. With no
          // line, a field already focused (opened by a click) keeps it.
          const line = JSON.stringify(process.env.ANUR_SCREENSHOT_LINE ?? "");
          await win.webContents.executeJavaScript(
            `new Promise((done) => { if (!${line} && document.activeElement?.matches("input, textarea")) { done(); return; } (document.querySelector(".doc-tab.front .cm-content") ?? document.querySelector(".cm-content"))?.focus(); setTimeout(() => { const el = [...document.querySelectorAll(".cm-line, [data-row]")].find((l) => l.checkVisibility() && l.textContent.startsWith(${line})); if (el && el.dataset.row) el.focus(); else if (el) { const r = document.createRange(); r.setStart(el, 0); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } setTimeout(done, 50); }, 100); })`,
          );
          await new Promise((r) => setTimeout(r, 100));
          // One keystroke per character, as typing is, so typing-only features react.
          for (const ch of typed ?? "") {
            win.webContents.sendInputEvent({ type: "char", keyCode: ch });
            await new Promise((r) => setTimeout(r, 15));
          }
          // Let anything typing opened, such as the insert menu, appear first.
          if (typed && keys) await new Promise((r) => setTimeout(r, 300));
          for (const combo of keys ? keys.split(",") : []) {
            const parts = combo.split("+");
            const keyCode = parts.pop() ?? "";
            const modifiers = parts as ("meta" | "alt" | "shift" | "control")[];
            win.webContents.sendInputEvent({ type: "keyDown", keyCode, modifiers });
            win.webContents.sendInputEvent({ type: "keyUp", keyCode, modifiers });
            await new Promise((r) => setTimeout(r, 80));
          }
          await new Promise((r) => setTimeout(r, 200));
        }
        // ANUR_SCREENSHOT_MENU clicks a menu-bar item by its id, such as "insert-table".
        const menuItem = process.env.ANUR_SCREENSHOT_MENU;
        if (menuItem) {
          Menu.getApplicationMenu()?.getMenuItemById(menuItem)?.click();
          await new Promise((r) => setTimeout(r, 400));
        }
        // ANUR_SCREENSHOT_SAY sends a message in the chat, waits for the reply to
        // finish (ANUR_SCREENSHOT_SAY_MS at most) and prints it: `said: <json>`.
        const say = process.env.ANUR_SCREENSHOT_SAY;
        if (say) {
          const ms = Number(process.env.ANUR_SCREENSHOT_SAY_MS) || SAY_TIMEOUT_MS;
          const said = (await win.webContents.executeJavaScript(sayScript(say, ms))) as Said;
          console.log(`said: ${JSON.stringify(said)}`);
        }
        // ANUR_SCREENSHOT_PROBE evaluates an expression in the page and prints it.
        const probe = process.env.ANUR_SCREENSHOT_PROBE;
        if (probe) {
          const result: unknown = await win.webContents.executeJavaScript(probe);
          console.log(`probe: ${JSON.stringify(result)}`);
        }
        // ANUR_SCREENSHOT_COPY copies the page's selection, as Edit → Copy does.
        if (process.env.ANUR_SCREENSHOT_COPY) {
          win.webContents.copy();
          await new Promise((r) => setTimeout(r, 300));
        }
        // ANUR_SCREENSHOT_PASTE pastes where the page's focus is, as Edit → Paste does.
        if (process.env.ANUR_SCREENSHOT_PASTE) {
          win.webContents.paste();
          await new Promise((r) => setTimeout(r, 1200));
        }
        if (process.env.ANUR_SCREENSHOT_PALETTE) {
          win.webContents.sendInputEvent({ type: "keyDown", keyCode: "K", modifiers: ["meta"] });
          await new Promise((r) => setTimeout(r, 300));
        }
        const image = await win.webContents.capturePage();
        await writeFile(file, image.toPNG());
        app.quit();
      })();
    }, 1200);
  });
}

// One copy of Anur at a time; a second launch brings the first forward.
if (!isCheck && !app.requestSingleInstanceLock()) app.quit();

app.enableSandbox();
app.on("child-process-gone", (_e, d) => {
  logLine("error", "app", `${d.type} process gone: ${d.reason}, exit code ${String(d.exitCode)}`);
});

// Anur sets its own menu once ready: Electron needn't build its default first.
Menu.setApplicationMenu(null);
if (!isCheck) endStartupProfile = profileStartup(app.getVersion());
// Before the app is ready: the address folders' pages are shown from, an origin of its own.
protocol.registerSchemesAsPrivileged([
  { scheme: PAGE_SCHEME, privileges: { standard: true, secure: true } },
]);
const webPages = new WebPages();

void app.whenReady().then(async () => {
  startupMark("ready", app.getVersion());
  // A folder's HTML page, served to its frame with its own policy (web-page.ts).
  protocol.handle(PAGE_SCHEME, async (request) => {
    const found = await webPages.fileFor(request.url);
    if (!found) return new Response("Not found", { status: 404 });
    return new Response(await readFile(found.file), {
      headers: {
        "content-type": found.type,
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
        ...(found.page ? { "content-security-policy": PAGE_POLICY } : {}),
      },
    });
  });
  // Checks can set ANUR_CHECK_HOME, so a sample folder can stand in for one in iCloud.
  journal = new Journal(app.getPath("userData"));
  appSettings = new AppSettingsStore(app.getPath("userData"), !isRelease);
  webTabs = new WebTabs(
    new VisitStore(app.getPath("userData")),
    new HistoryStore(app.getPath("userData")),
    (win, url) => {
      send(win, "web:open", { url });
    },
  );
  choices = new AgentChoices(app.getPath("userData"));
  await choices.load();
  await appSettings.load();
  hub.setLimit(appSettings.get().sessionLimit);
  // Check runs send none, unless ANUR_CHECK_USAGE=1 asks, to try usage events themselves.
  if (!isCheck || process.env.ANUR_CHECK_USAGE === "1")
    usage = startUsage({
      appSupport: app.getPath("userData"),
      version: app.getVersion(),
      release: isRelease,
      enabled: () => appSettings.get().shareUsage,
      personName: () => personName(front()?.folder.path ?? homedir(), appSettings.get().name),
      log: (message) => {
        logLine("warn", "usage", message);
      },
    });
  const signer = usage;
  live = signer
    ? new LiveEvents({
        realtimeHost: AWS_CONFIG.eventsRealtimeHost,
        sign: (body) => signer.signEvents(body),
        log: (message) => {
          logLine("warn", "live", message);
        },
      })
    : null;
  device = await loadDeviceId(app.getPath("userData")).catch((e: unknown) => {
    console.error("Anur couldn't read this install's device ID:", e);
    return null;
  });
  recovery = new RecoveryStore(app.getPath("userData"));
  folders = new FolderService(
    app.getPath("userData"),
    isCheck ? (process.env.ANUR_CHECK_HOME ?? undefined) : undefined,
    // Anur and Anur Dev share locks, so they never both write one folder.
    isCheck ? app.getPath("userData") : sharedProfile,
  );
  // Anur's own windows may hear the microphone, for voice mode; nothing else is granted.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const own = [...windows.values()].some((w) => w.webContents === wc);
    const mic =
      permission === "media" &&
      (details as { mediaTypes?: string[] }).mediaTypes?.every((t) => t === "audio") === true;
    callback(own && mic);
  });
  // Which model hears and which speaks is said here, and nowhere else (main/voice/parts.ts).
  voice = new Voice(
    // One folder for Anur, Anur Dev and Anur Connect, so voice's files are fetched once; a check run's own.
    isCheck ? path.join(app.getPath("userData"), "voice") : sharedVoiceDir(app.getPath("appData")),
    // macOS 26 and later hear the captions with their own model; Moonshine elsewhere (Windows).
    preferApple(appleHear, moonshine(meaningAt.onnx), MOONSHINE_DIR),
    whisperSmall(meaningAt.onnx),
    phonon(),
    silero(meaningAt.onnx),
    isRelease ? "anur" : "anur-dev",
  );
  // Switched on in Settings → Voice; its files come a little after launch if any are missing.
  const voiceOn = isCheck ? process.env.ANUR_VOICE === "1" : appSettings.get().voice;
  if (voiceOn) setTimeout(() => void voice?.setOn(true), isCheck ? 0 : 8000);
  // A plugin's sign-in, locked with the Mac's Keychain. Linear's, from when it was built in
  // (`linear.bin`), moves to where its plugin reads it, so nobody has to connect again.
  const secretsDir = path.join(app.getPath("userData"), "plugin-secrets");
  const oldLinear = path.join(app.getPath("userData"), "linear.bin");
  if (existsSync(oldLinear) && !existsSync(path.join(secretsDir, "linear.bin"))) {
    await mkdir(secretsDir, { recursive: true });
    await rename(oldLinear, path.join(secretsDir, "linear.bin")).catch(() => undefined);
  }
  const secrets = new PluginSecrets(secretsDir, {
    encrypt: (text) => safeStorage.encryptStringAsync(text),
    decrypt: async (bytes) => (await safeStorage.decryptStringAsync(bytes)).result,
  });
  const folderAt = (f: string) => {
    for (const id of windows.keys()) {
      const at = folders.current(id);
      if (at?.path === f) return at;
    }
    return null;
  };
  const sendToFolder = (f: string, event: "tracker:changed", payload: Record<string, never>) => {
    for (const [id, win] of windows) if (folders.current(id)?.path === f) send(win, event, payload);
  };
  trackers = new Trackers({
    running: (f) => plugins.trackers(f),
    docs: (f) => {
      const at = folderAt(f);
      return at?.mode === "writable" ? at.docs : [];
    },
    read: readLinked,
    write: (f, rel, statuses) =>
      mapInOrder(`${f}\u0000${rel}`, async () => {
        const at = folderAt(f);
        if (at?.mode !== "writable" || !at.docs.includes(rel)) return false;
        const r = await writeIssueMarks(f, rel, statuses);
        if (r.text === null) return false;
        // A page that has the doc open takes it as a change made outside it.
        void versionsFor(at)?.saved(rel, r.text);
        threadsFor(at)?.ownWrite(rel, r.text);
        return true;
      }),
    changed: (f) => {
      sendToFolder(f, "tracker:changed", {});
    },
    home: (f, plugin) => {
      const id = plugins.kept(f, plugin, "home");
      const name = plugins.kept(f, plugin, "homeName");
      const by = plugins.kept(f, plugin, "homeBy");
      return typeof id === "string" && id
        ? { id, name: typeof name === "string" ? name : id, by: typeof by === "string" ? by : "" }
        : null;
    },
    setHome: async (f, plugin, home) => {
      await plugins.setValue(f, plugin, "home", home.id);
      await plugins.setValue(f, plugin, "homeName", home.name);
      await plugins.setValue(f, plugin, "homeBy", home.by);
    },
    ownerKey: async (f, person) => {
      const name = person.name.trim().toLowerCase();
      const hit = (await peopleIn(f)).find(
        (p) => p.name.toLowerCase() === name || p.key.toLowerCase() === name,
      );
      if (hit) return hit.key;
      // Someone not in the space yet comes in, as the team's people do.
      if (!device || folderAt(f)?.mode !== "writable" || !ownerWritable(person.name)) return null;
      await setPerson(f, device, person.name.trim(), null);
      return person.name.trim();
    },
    ownerPerson: async (f, key) => {
      const hit = (await peopleIn(f)).find((p) => p.key === key);
      return { name: hit?.name ?? key, email: null };
    },
    loadAgreed: async (f) => {
      const file = trackerAgreedFile(f);
      return JSON.parse(await readFile(file, "utf8")) as Record<string, never>;
    },
    saveAgreed: async (f, agreed) => {
      const file = trackerAgreedFile(f);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify(agreed));
    },
    told: (f, text) => {
      for (const [id, win] of windows)
        if (folders.current(id)?.path === f)
          send(win, "plugin:notify", { plugin: "", text, tone: "info" });
    },
    addPeople: async (f, names) => {
      if (!device || folderAt(f)?.mode !== "writable") return;
      const known = new Set(
        (await peopleIn(f)).flatMap((p) => [p.name.toLowerCase(), p.key.toLowerCase()]),
      );
      // A name that can't be an owner mark (an email) isn't brought in: tasks couldn't be theirs.
      for (const name of names)
        if (!known.has(name.toLowerCase()) && ownerWritable(name))
          await setPerson(f, device, name, null);
    },
  });
  // A folder's linked issues are read again every five minutes and when its window comes forward.
  const syncTrackers = (only?: string) => {
    const open = new Set(
      [...windows.keys()].flatMap((id) => {
        const f = folders.current(id)?.path;
        return f ? [f] : [];
      }),
    );
    for (const f of open) {
      if ((only && f !== only) || !trackers.has(f)) continue;
      // Hearing every linked team live, the timer is only a backstop: every half hour, not five minutes.
      const heard = !only && live?.live && trackers.heardLive(f);
      if (heard && Date.now() - trackers.syncedAt(f) < LIVE_BACKSTOP_MS) continue;
      void trackers.sync(f);
    }
  };
  setInterval(syncTrackers, TRACKER_EVERY_MS);
  app.on("browser-window-focus", (_e, win) => {
    const f = folders.current(win.webContents.id)?.path;
    if (f) syncTrackers(f);
  });
  plugins = new Plugins({
    dir: path.join(app.getPath("userData"), "plugins"),
    openFolders: () =>
      [...windows.keys()].flatMap((id) => {
        const f = folders.current(id);
        return f ? [f.path] : [];
      }),
    person: async (f) => ({
      name: await personName(f, appSettings.get().name),
      handle: await personIn(f).catch(() => null),
    }),
    path: loginPath,
    status: (f, plugin, status) => {
      const now = pluginStatuses.get(f) ?? new Map<string, PluginStatusView>();
      if (status) now.set(plugin, status);
      else now.delete(plugin);
      pluginStatuses.set(f, now);
      for (const [id, win] of windows)
        if (folders.current(id)?.path === f) send(win, "plugin:status", { plugin, status });
    },
    notify: (f, text, tone) => {
      for (const [id, win] of windows)
        if (folders.current(id)?.path === f) send(win, "plugin:notify", { plugin: "", text, tone });
    },
    secret: (plugin) => secrets.of(plugin),
    subscribe: (channel, onNotice) => live?.subscribe(channel, onNotice) ?? (() => undefined),
    openExternal: async (url) => {
      // A sign-in page on the web, never anything on this Mac.
      if (/^https:\/\//.test(url)) await shell.openExternal(url);
    },
    trackersChanged: (f) => {
      void trackers.sync(f, true);
      sendToFolder(f, "tracker:changed", {});
    },
    filesChanged: (f) => {
      // A pull may bring a teammate's plugin settings too.
      void plugins.reloadFolder(f);
      for (const [id, win] of windows) {
        if (folders.current(id)?.path !== f) continue;
        void folders.refresh(id).then((now) => {
          if (now) send(win, "folder:changed", now);
        });
      }
    },
  });
  registerIpc();
  heartbeat(sessionWatch);
  poolProbe(sessionWatch.note);
  watchDns(sessionWatch.note);
  // Plugins update themselves, a little after launch and every six hours.
  const updatePlugins = () => {
    void plugins.update().catch(() => undefined);
  };
  setTimeout(updatePlugins, 30_000);
  setInterval(updatePlugins, 6 * 60 * 60 * 1000);
  void startClaudeSkill();
  if (isRelease) await offerMoveToApplications();
  if (isRelease)
    startUpdates({
      tell: (state) => {
        for (const win of windows.values()) send(win, "app:update-state", state);
      },
      prepared: (update) =>
        writeFile(whatsNewFile(), JSON.stringify(update)).catch(() => undefined),
      // The updater closes every window before quitting: remember them first.
      beforeInstall: () => remembered.beforeRestart(openWindowsNow()),
    });
  else if (isCheck && process.env.ANUR_CHECK_UPDATE)
    showForCheck(process.env.ANUR_CHECK_UPDATE, (state) => {
      for (const win of windows.values()) send(win, "app:update-state", state);
    });
  if (isRelease || (isCheck && process.env.ANUR_CHECK_UPDATE)) watchForQuietRestart();
  // A built app takes its icon from its bundle; in dev, show the diamond in the Dock too.
  if (!app.isPackaged && process.platform === "darwin") {
    app.dock?.setIcon(path.join(here, "..", "..", "build", "icon.png"));
  }
  await refreshAppMenu();

  const win = createWindow();
  startupMark("first window", app.getVersion());
  const shot = process.env.ANUR_SCREENSHOT;
  if (shot) screenshotThenQuit(win, shot);

  // Reopen what was open: ANUR_OPEN_FOLDER for checks, otherwise every window's
  // space at the last quit, else the last one opened; a file double-clicked in
  // Finder opens its own folder instead.
  const userData = app.getPath("userData");
  const stillThere = (restoresWindows ? await readOpenWindows(userData) : []).filter((w) =>
    existsSync(w.folder),
  );
  const reopenAll: OpenWindow[] = process.env.ANUR_OPEN_FOLDER
    ? [{ folder: process.env.ANUR_OPEN_FOLDER, bounds: null }]
    : (isCheck && !restoresWindows) || filesToOpen.length > 0
      ? []
      : stillThere.length > 0
        ? stillThere
        : (await readRecent(userData)).slice(0, 1).map((folder) => ({ folder, bounds: null }));
  const reopen = reopenAll[0];
  readyForFiles = true;
  for (const file of filesToOpen.splice(0)) await openMarkdownFile(file);
  for (const url of linksToOpen.splice(0)) void openAnurLink(url);
  // ANUR_CHECK_OPEN_FILE stands in for a double-click in Finder.
  if (process.env.ANUR_CHECK_OPEN_FILE) void openMarkdownFile(process.env.ANUR_CHECK_OPEN_FILE);
  if (reopen) {
    win.webContents.once("did-finish-load", () => {
      void (async () => {
        // The first in this window; each next in a window of its own, the front one focused last.
        for (const w of reopenAll) {
          // A check's ANUR_OPEN_FOLDER opens as a person's open would when it asks.
          const ask = checkAsks && w.folder === process.env.ANUR_OPEN_FOLDER;
          const outcome = await openFolderIn(win, w.folder, { ask }).catch(() => null);
          const id = outcome?.kind === "opened" ? folders.windowFor(outcome.folder.path) : null;
          const at = id === null ? undefined : windows.get(id);
          if (at && w.bounds && onSomeScreen(w.bounds))
            at.setBounds(fitted(w.bounds, screen.getDisplayMatching(w.bounds).workArea));
          // One that filled its screen does again, with its smaller size to go back to.
          if (at && w.filling === "maximized") at.maximize();
          if (at && w.filling === "fullscreen") at.setFullScreen(true);
        }
        if (reopenAll.length > 1 && !win.isDestroyed()) win.focus();
        startupMark(`${String(reopenAll.length)} folders reopened`, app.getVersion());
      })();
    });
  }
  void refreshDockMenu();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("second-instance", () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

// Quitting ends every typing session first, so its versions are written (2.24).
app.on("will-quit", (event) => {
  if (cleanedUp) return;
  // Clean up once, then exit: a second app.quit() from inside will-quit
  // isn't always honoured, which left the app running after a quit.
  event.preventDefault();
  cleanedUp = true;
  const cleanup = async () => {
    await Promise.all([...versions.values()].map((v) => v.endAll()));
    docWatcher.stopAll();
    hub.stop();
    indexProcess.stop();
    meaning.stop();
    reportWatch.stop();
    anurSocket.close();
    await Promise.all([...threads.values()].map((t) => t.close()));
    await rm(pastedImages, { recursive: true, force: true });
    await rm(pastedChats, { recursive: true, force: true });
    // Windows close before will-quit: their notes are written by now or soon (11.4).
    await Promise.all(quitNotes);
    await Promise.all(
      [...windows.keys()].map(async (id) => {
        const f = folders.current(id);
        if (f && device && f.mode === "writable")
          await noteQuit(f.path, device).catch(() => undefined);
      }),
    );
    await folders.closeAll();
    await usage?.flush();
  };
  // Never more than a few seconds: a stuck write mustn't keep the app open.
  void Promise.race([cleanup(), new Promise((r) => setTimeout(r, 4000))])
    .catch((e: unknown) => {
      console.error("Anur couldn't finish cleaning up before quitting:", e);
    })
    .finally(() => {
      // Windows won't remove a folder this process still holds open; the exit comes either way.
      try {
        if (throwawayProfile) rmSync(throwawayProfile, { recursive: true, force: true });
        if (checkHome?.throwaway) rmSync(checkHome.home, { recursive: true, force: true });
      } catch {
        // Left in the temp folder, which the system clears.
      }
      app.exit(0);
    });
});
let cleanedUp = false;
/** Each closed window's "quit cleanly" note, awaited before the app exits (11.4). */
const quitNotes = new Set<Promise<void>>();

// A window with unsaved typing holds its close until the save lands
// (the page's beforeunload), then closes itself; a quit carries on after it.
let quitting = false;
/** Every window's space, the front one first, so the next launch opens them all again. */
const openWindowsNow = () => {
  const front = BrowserWindow.getFocusedWindow();
  const order = [...windows.values()].sort((a, b) => Number(b === front) - Number(a === front));
  return order.flatMap((w) => {
    const folder = folders.current(w.webContents.id)?.path;
    // Where it sits when not full screen or maximized, and which of those it was.
    const filling: WindowFilling | null = w.isFullScreen()
      ? "fullscreen"
      : w.isMaximized()
        ? "maximized"
        : null;
    return folder ? [{ folder, bounds: w.getNormalBounds(), ...(filling ? { filling } : {}) }] : [];
  });
};
const remembered = windowMemory((open) =>
  restoresWindows ? saveOpenWindows(app.getPath("userData"), open) : Promise.resolve(),
);
/**
 * An update downloaded and nobody could notice a restart (quiet-restart.ts):
 * restart into it, its windows remembered first, as Restart to update does.
 */
function watchForQuietRestart() {
  // Away is counted from a window losing focus, never from launch, as a login item opens unseen.
  let awaySince: number | null = null;
  app.on("browser-window-focus", () => {
    awaySince = null;
  });
  app.on("browser-window-blur", () => {
    // Moving between Anur's own windows blurs one and focuses the next.
    setTimeout(() => {
      if (!BrowserWindow.getFocusedWindow()) awaySince ??= Date.now();
    }, 0);
  });
  const away = (isCheck && Number(process.env.ANUR_CHECK_QUIET_MS)) || AWAY_MS;
  const isQuietNow = async () => {
    const quiet = await Promise.all(
      [...windows.values()].map((w) =>
        w.webContents
          .executeJavaScript("window.anurQuiet ? window.anurQuiet() : false")
          .then(Boolean, () => false),
      ),
    );
    const now = {
      ready: updateState().kind === "ready",
      awayMs: awaySince === null ? null : Date.now() - awaySince,
      threadsBusy: [...threads.values()].some((t) => t.busy()),
      windowsQuiet: quiet.every(Boolean),
    };
    return quietToRestart(now, away);
  };
  let trying = false;
  setInterval(
    () => {
      if (trying || updateState().kind !== "ready") return;
      trying = true;
      void (async () => {
        if (!(await isQuietNow())) return;
        // A newer one is fetched first, so quiet is asked again at the end.
        await restartQuietly(async () => {
          const quiet = await isQuietNow();
          if (quiet) console.log("Anur: restarting quietly into the update");
          return quiet;
        });
      })().finally(() => {
        trying = false;
      });
    },
    isCheck ? 2000 : 60_000,
  );
}

app.on("before-quit", () => {
  live?.stop();
  if (!quitting) {
    const saving = remembered.atQuit(openWindowsNow());
    if (saving) quitNotes.add(saving.catch(() => undefined));
  }
  quitting = true;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" || quitting) app.quit();
});
