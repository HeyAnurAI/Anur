import { createElement, useEffect, useRef, useState } from "react";
import { anur } from "../bridge.ts";
import { BackIcon, ForwardIcon, ReloadIcon } from "./Icons.tsx";
import { AddressBar } from "./AddressBar.tsx";

/** What Anur uses of Electron's `<webview>`: the page lives in its own process. */
type WebviewElement = HTMLElement & {
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
  getURL(): string;
  getWebContentsId(): number;
  loadURL(url: string): Promise<void>;
};

let browserInfo: Promise<{ name: string; icon: string | null }> | null = null;

/**
 * A website in an Anur tab. It runs in its own session with none of Anur
 * (main's web/web-tabs.ts); sign-ins made here stay on this Mac.
 */
export function BrowserView({
  url,
  onContents,
  onGo,
}: {
  /** The page; null for an empty tab, whose address waits to be typed. */
  url: string | null;
  /** An empty tab's address, typed: the tab goes there. */
  onGo?: (url: string) => void;
  /** The page's contents, once it's attached: main reads it for an agent (web-read.ts). */
  onContents?: (id: number) => void;
}) {
  const told = useRef(onContents);
  told.current = onContents;
  const ref = useRef<WebviewElement | null>(null);
  const [at, setAt] = useState(url ?? "");
  const [nav, setNav] = useState({ back: false, forward: false });
  const [browser, setBrowser] = useState<{ name: string; icon: string | null }>({
    name: "your browser",
    icon: null,
  });
  useEffect(() => {
    browserInfo ??= anur.call("web:browser", {});
    void browserInfo.then(setBrowser);
  }, []);
  useEffect(() => {
    setAt(url ?? "");
    const view = ref.current;
    if (!view) return;
    const moved = () => {
      setAt(view.getURL());
      setNav({ back: view.canGoBack(), forward: view.canGoForward() });
    };
    view.addEventListener("did-navigate", moved);
    view.addEventListener("did-navigate-in-page", moved);
    const attached = () => {
      try {
        told.current?.(view.getWebContentsId());
      } catch {
        // Not attached yet: did-attach will say.
      }
    };
    view.addEventListener("did-attach", attached);
    view.addEventListener("dom-ready", attached);
    // It may have attached before this ran, and did-attach comes only once.
    attached();
    return () => {
      view.removeEventListener("did-attach", attached);
      view.removeEventListener("dom-ready", attached);
      view.removeEventListener("did-navigate", moved);
      view.removeEventListener("did-navigate-in-page", moved);
    };
  }, [url]);
  return (
    <div className="browser-view">
      <div className="path-row browser-bar">
        <button
          className="icon-button"
          type="button"
          aria-label="Back"
          disabled={!nav.back}
          onClick={() => {
            ref.current?.goBack();
          }}
        >
          <BackIcon />
        </button>
        <button
          className="icon-button"
          type="button"
          aria-label="Forward"
          disabled={!nav.forward}
          onClick={() => {
            ref.current?.goForward();
          }}
        >
          <ForwardIcon />
        </button>
        <button
          className="icon-button"
          type="button"
          aria-label="Reload"
          disabled={url === null}
          onClick={() => {
            ref.current?.reload();
          }}
        >
          <ReloadIcon />
        </button>
        <AddressBar
          at={at}
          autoFocus={url === null}
          onGo={(to) => {
            if (url === null) onGo?.(to);
            else void ref.current?.loadURL(to).catch(() => undefined);
          }}
        />
        <button
          type="button"
          className="icon-button browser-open"
          aria-label={`Open in ${browser.name}`}
          disabled={!at}
          title={`Open in ${browser.name}`}
          onClick={() => {
            void anur.call("link:open-external", { url: at });
          }}
        >
          {browser.icon ? <img src={browser.icon} alt="" /> : "↗"}
        </button>
      </div>
      {url === null ? (
        <div className="browser-page browser-blank" />
      ) : (
        createElement("webview", {
          key: url,
          ref,
          src: url,
          partition: "persist:web",
          allowpopups: "true",
          className: "browser-page",
        })
      )}
    </div>
  );
}
