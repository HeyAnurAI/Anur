import { session, type BrowserWindow, type WebContents } from "electron";
import { cookieUnder, signedIn, type VisitStore } from "./sites.ts";

/** Websites in Anur's tabs share one session of their own, kept on this Mac; Anur's page never sees it. */
export const WEB_PARTITION = "persist:web";

const isWeb = (url: string) => /^https?:\/\//i.test(url);
const webSession = () => session.fromPartition(WEB_PARTITION);

/** What a website may ask for: nothing that reaches the Mac (camera, location, notifications). */
const ALLOWED = new Set(["clipboard-sanitized-write", "fullscreen"]);

export class WebTabs {
  constructor(
    private readonly visits: VisitStore,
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
    wc.on("did-navigate", (_e, url) => {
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
