import { session, type BrowserWindow, type WebContents } from "electron";
import { dialog, type BaseWindow } from "electron";
import {
  CHROME_ROOT,
  chromeAccess,
  chromeRootIn,
  chromeCookies,
  chromePassword,
  chromeProfiles,
  chromeSites,
  keyFrom,
} from "./chrome.ts";
import { cookieUnder, signedIn, type VisitStore } from "./sites.ts";
import type { HistoryStore } from "./history.ts";

/** Websites in Anur's tabs share one session of their own, kept on this Mac; Anur's page never sees it. */
export const WEB_PARTITION = "persist:web";

const isWeb = (url: string) => /^https?:\/\//i.test(url);
const webSession = () => session.fromPartition(WEB_PARTITION);

/** What a website may ask for: nothing that reaches the Mac (camera, location, notifications). */
const ALLOWED = new Set(["clipboard-sanitized-write", "fullscreen"]);

export class WebTabs {
  constructor(
    private readonly visits: VisitStore,
    /** Pages opened in the tabs, for New URL (history.ts). */
    readonly history: HistoryStore,
    /** A website asked for a link in a new tab: the window opens it in one. */
    private readonly openInTab: (win: BrowserWindow, url: string) => void,
  ) {
    webSession().setPermissionRequestHandler((_wc, permission, done) => {
      done(ALLOWED.has(permission));
    });
    webSession().setPermissionCheckHandler((_wc, permission) => ALLOWED.has(permission));
  }

  /** A window's `<webview>` gets only a website, in the web session, with none of Anur. */
  guard(win: BrowserWindow) {
    win.webContents.on("will-attach-webview", (event, prefs, params) => {
      delete prefs.preload;
      prefs.nodeIntegration = false;
      prefs.nodeIntegrationInSubFrames = false;
      prefs.contextIsolation = true;
      prefs.sandbox = true;
      prefs.webSecurity = true;
      prefs.partition = WEB_PARTITION;
      if (!isWeb(params.src ?? "") || params.partition !== WEB_PARTITION) event.preventDefault();
    });
    win.webContents.on("did-attach-webview", (_e, wc) => {
      this.watch(win, wc);
    });
  }

  private watch(win: BrowserWindow, wc: WebContents) {
    wc.setWindowOpenHandler(({ url, disposition }) => {
      if (!isWeb(url)) return { action: "deny" };
      // A sign-in popup (Google, Slack) needs a window of its own that can answer its opener.
      if (disposition === "new-window")
        return {
          action: "allow",
          overrideBrowserWindowOptions: {
            width: 520,
            height: 700,
            webPreferences: {
              partition: WEB_PARTITION,
              sandbox: true,
              contextIsolation: true,
              nodeIntegration: false,
            },
          },
        };
      if (!win.isDestroyed()) this.openInTab(win, url);
      return { action: "deny" };
    });
    wc.on("will-navigate", (event) => {
      if (!isWeb(event.url)) event.preventDefault();
    });
    // Only pages that open go in the history: a link in a doc never does on its own.
    wc.on("did-navigate-in-page", (_e, url, isMainFrame) => {
      if (isMainFrame) void this.history.note(url, wc.getTitle());
    });
    wc.on("page-title-updated", (_e, title) => {
      void this.history.retitle(wc.getURL(), title);
    });
    wc.on("did-navigate", (_e, url) => {
      void this.history.note(url, wc.getTitle());
      void this.visits.note(url);
    });
  }

  async sites() {
    const cookies = await webSession().cookies.get({});
    return signedIn(
      await this.visits.all(),
      cookies.map((c) => c.domain ?? ""),
    );
  }

  /** Chrome's folder, as the person last opened it in the picker. */
  private chromeRoot = CHROME_ROOT;

  /** Chrome's profiles, or why they can't be read: not installed, or blocked by macOS. */
  async chromeProfiles() {
    const access = await chromeAccess(this.chromeRoot);
    return { access, profiles: access === "ok" ? await chromeProfiles(this.chromeRoot) : [] };
  }

  /**
   * The Mac's own file picker, open in Chrome's folder: choosing it there is
   * what lets Anur read it on macOS 27 and later (until Anur quits).
   */
  async chooseChromeFolder(win: BaseWindow | null) {
    const options = {
      defaultPath: CHROME_ROOT,
      properties: ["openDirectory" as const],
      buttonLabel: "Open",
      message: "Choose Open to let Anur read Chrome's sign-ins.",
    };
    const r = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    const picked = r.canceled ? null : (r.filePaths[0] ?? null);
    if (!picked) return this.chromeProfiles();
    this.chromeRoot = chromeRootIn(picked) ?? this.chromeRoot;
    return this.chromeProfiles();
  }

  /** A Chrome profile's sites, by name only: nothing is decrypted, so macOS asks nothing. */
  async chromeSites(profile: string) {
    if (!(await chromeProfiles(this.chromeRoot)).some((p) => p.dir === profile)) return [];
    return chromeSites(this.chromeRoot, profile);
  }

  /**
   * Bring the sign-ins of `sites` in from a Chrome profile. macOS asks for the
   * person's password here, once; a no brings nothing in.
   */
  async bringIn(
    profile: string,
    sites: readonly string[],
  ): Promise<
    { kind: "done"; sites: number } | { kind: "denied" } | { kind: "failed"; reason: string }
  > {
    if (!(await chromeProfiles(this.chromeRoot)).some((p) => p.dir === profile))
      return { kind: "failed", reason: "That Chrome profile isn't on this Mac." };
    const password = await chromePassword();
    if (!password) return { kind: "denied" };
    const cookies = await chromeCookies(this.chromeRoot, profile, sites, keyFrom(password));
    const ses = webSession();
    const landed = new Set<string>();
    for (const c of cookies) {
      try {
        await ses.cookies.set(c);
        const site = sites.find((s) => cookieUnder(c.domain ?? new URL(c.url).hostname, s));
        if (site) landed.add(site);
      } catch {
        // One Chromium refuses (an odd prefix or flag) doesn't stop the rest.
      }
    }
    for (const site of landed) await this.visits.note(`https://${site}/`);
    return { kind: "done", sites: landed.size };
  }

  /** Sign out of `site`: its cookies and its pages' storage go; with none, everything goes. */
  async signOut(site?: string) {
    const ses = webSession();
    if (!site) {
      await ses.clearStorageData();
      await this.visits.clear();
      return this.sites();
    }
    for (const c of await ses.cookies.get({}))
      if (c.domain && cookieUnder(c.domain, site)) {
        const host = c.domain.replace(/^\./, "");
        await ses.cookies.remove(`http${c.secure ? "s" : ""}://${host}${c.path ?? "/"}`, c.name);
      }
    const was = await this.visits.remove(site);
    for (const origin of was?.origins ?? []) await ses.clearStorageData({ origin });
    return this.sites();
  }
}
