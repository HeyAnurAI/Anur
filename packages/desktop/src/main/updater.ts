import { autoUpdater as installer } from "electron";
import electronUpdater from "electron-updater";
import type { UpdateState } from "../shared/ipc-contract.ts";
import { notesFrom } from "../shared/release-notes.ts";
import { keepOneFeed } from "./squirrel-feed.ts";
import { createUpdateFlow, SetupError, type Found, type UpdateDeps } from "./update-flow.ts";

/**
 * Updates for the released app. The feed is checked half a minute after launch,
 * every few hours, and every half hour while a version waits to be restarted
 * into, so that one restart lands on the newest (update-flow.ts). With
 * automatic installs on (the default) a new version downloads quietly; off,
 * Anur only says one is available. Anur Dev never updates.
 */
export const FEED_URL = "https://spaces.hianur.com/";
/** Windows' own feed, beside the installer heyanur.ai offers: `latest.yml` and each version's file. */
export const WINDOWS_FEED_URL = "https://apps.heyanur.ai/windows/";
/** Where a system's updates are published. */
export const feedFor = (platform: NodeJS.Platform = process.platform) =>
  platform === "win32" ? WINDOWS_FEED_URL : FEED_URL;
const EVERY_MS = 4 * 60 * 60 * 1000;
const WAITING_EVERY_MS = 30 * 60 * 1000;
const FIRST_CHECK_MS = 30_000;
const SETUP_MS = 5 * 60 * 1000;

const { autoUpdater } = electronUpdater;
/**
 * macOS installs through its own installer, which takes a downloaded update a
 * while longer to hold. On Windows the download is the installer, ready as it lands.
 */
const HAS_INSTALLER = process.platform === "darwin";
let flow: ReturnType<typeof createUpdateFlow> | null = null;

/** What went wrong, in words: no connection, or the server. */
export function reasonOf(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  return /ENOTFOUND|ENETUNREACH|ECONNREFUSED|ETIMEDOUT|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK/i.test(
    text,
  )
    ? "no connection"
    : "the update server didn't answer";
}

/** Downloads, then waits for the installer: the library says "downloaded" before it has it. */
function prepare(on: { progress: (percent: number) => void; settingUp: () => void }) {
  return new Promise<Found>((resolve, reject) => {
    let got: Found | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const progress = (p: { percent: number }) => {
      if (!got) on.progress(Math.round(p.percent));
    };
    const done = () => {
      clearTimeout(timer);
      autoUpdater.off("download-progress", progress);
      autoUpdater.off("update-downloaded", downloaded);
      installer.off("update-downloaded", held);
      installer.off("error", refused);
    };
    const fail = (e: unknown) => {
      done();
      const error = e instanceof Error ? e : new Error(String(e));
      // Past the download, it's the installer that failed.
      reject(got ? new SetupError(error.message) : error);
    };
    const refused = (e: Error) => {
      fail(e);
    };
    const held = () => {
      if (!got) return;
      done();
      resolve(got);
    };
    const downloaded = (info: { version: string; releaseNotes?: unknown }) => {
      got = { version: info.version, notes: notesFrom(info.releaseNotes) };
      if (!HAS_INSTALLER) {
        done();
        resolve(got);
        return;
      }
      on.settingUp();
      installer.on("update-downloaded", held);
      installer.on("error", refused);
      timer = setTimeout(() => {
        fail(new Error("the installer didn't finish"));
      }, SETUP_MS);
    };
    autoUpdater.on("download-progress", progress);
    autoUpdater.on("update-downloaded", downloaded);
    autoUpdater.downloadUpdate().catch(fail);
  });
}

export function startUpdates(opts: {
  auto: boolean;
  tell: (state: UpdateState) => void;
  prepared: (update: Found) => Promise<void>;
  beforeInstall: () => Promise<void>;
  url?: string;
}) {
  autoUpdater.setFeedURL({ provider: "generic", url: opts.url ?? feedFor() });
  // The flow decides when to download; whatever it downloads installs on quit.
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  const oneFeed = HAS_INSTALLER
    ? keepOneFeed(installer).then(
        () => true,
        (e: unknown) => {
          console.warn(`Anur: no local update feed: ${String(e)}`);
          return false;
        },
      )
    : Promise.resolve(true);
  let preparedOnce = false;

  const started = createUpdateFlow(
    {
      latest: async () => {
        const result = await autoUpdater.checkForUpdates();
        if (!result?.isUpdateAvailable) return null;
        const { version, releaseNotes } = result.updateInfo;
        return { version, notes: notesFrom(releaseNotes) };
      },
      prepare: async (on) => {
        // Without the one feed a second update would delete the first.
        if (!(await oneFeed) && preparedOnce) throw new SetupError("no local update feed");
        const got = await prepare(on);
        preparedOnce = true;
        return got;
      },
      prepared: opts.prepared,
      beforeInstall: opts.beforeInstall,
      install: () => {
        autoUpdater.quitAndInstall();
      },
      reason: reasonOf,
      tell: opts.tell,
    },
    opts.auto,
  );
  flow = started;
  autoUpdater.on("error", (e) => {
    console.warn(`Anur: update: ${e.message}`);
  });
  installer.on("error", () => {
    if (started.state().kind === "restarting") started.installFailed();
  });

  let checkedAt = 0;
  const look = () => {
    checkedAt = Date.now();
    void started.check();
  };
  // Not in launch's way: the first check waits until the app has settled.
  setTimeout(look, FIRST_CHECK_MS);
  setInterval(() => {
    if (started.state().kind === "ready" || Date.now() - checkedAt >= EVERY_MS - 60_000) look();
  }, WAITING_EVERY_MS);
}

export function checkNow() {
  void flow?.check();
}

/** Download the version found, when automatic installs are off. */
export function download() {
  void flow?.download();
}

export function setAuto(auto: boolean) {
  void flow?.setAuto(auto);
}

export const updateState = (): UpdateState => flow?.state() ?? { kind: "off" };

/** Update or Restart to update; the steps after it arrive as states. */
export function restartToUpdate() {
  void flow?.restart();
}

export async function restartQuietly(stillQuiet: () => Promise<boolean>) {
  await flow?.restartQuietly(stillQuiet);
}

/**
 * For checks: ANUR_CHECK_UPDATE shows a state ("available", "downloading" or "ready") as if
 * found, with a newer one out, and a click plays every step without installing.
 */
export function showForCheck(kind: string, tell: (state: UpdateState) => void) {
  const notes = [
    "Excalidraw drawings show on the page and open full size to edit.",
    "Mermaid diagrams draw on the page.",
    "Search finds docs by any words, in any order.",
    "The map can open as a drawing, look hand-drawn, and take pen notes.",
    "⌘[ and ⌘] go back and forward.",
  ];
  const at = { version: "9.9.9", notes };
  const start: UpdateState | null =
    kind === "available" || kind === "ready"
      ? { kind, ...at }
      : kind === "downloading"
        ? { kind, percent: 42, ...at }
        : null;
  if (!start) return;
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const newest = { version: "9.9.10", notes };
  const deps: UpdateDeps = {
    latest: async () => {
      await pause(1_200);
      return newest;
    },
    prepare: async (on) => {
      for (let percent = 0; percent <= 100; percent += 5) {
        on.progress(percent);
        await pause(200);
      }
      on.settingUp();
      await pause(2_500);
      return newest;
    },
    prepared: () => Promise.resolve(),
    beforeInstall: () => Promise.resolve(),
    install: () => {
      setTimeout(() => flow?.installFailed(), 3_000);
    },
    reason: reasonOf,
    tell,
  };
  flow = createUpdateFlow(deps, true, start);
  tell(start);
}
