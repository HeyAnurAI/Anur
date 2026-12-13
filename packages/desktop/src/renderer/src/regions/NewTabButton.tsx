import { useEffect, useRef, useState } from "react";
import { anur } from "../bridge.ts";
import { keyLabel } from "../keys.ts";
import { addressOf, webTitle } from "../layout/web-link.ts";
import { PlusIcon } from "./Icons.tsx";

/** How long a press on + is held before its menu opens. */
const HOLD_MS = 450;

type Page = { url: string; title: string; at: number };

/**
 * The tab bar's +: a click makes a new tab; held, or right-clicked, it offers
 * New tab and, when links open in Anur, New URL…, a field that opens an address
 * or a page from this person's history in a new tab.
 */
export function NewTabButton({
  onNewTab,
  onOpenUrl,
}: {
  onNewTab: () => void;
  onOpenUrl: (url: string) => void;
}) {
  const held = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opened = useRef(false);
  const [asking, setAsking] = useState(false);
  const menu = () => {
    opened.current = true;
    void anur.call("settings:get", {}).then(({ openLinksIn }) => {
      const items = [
        { id: "new-tab", label: "New tab" },
        ...(openLinksIn === "anur" ? [{ id: "new-url", label: "New URL…" }] : []),
      ];
      return anur.call("menu:popup", { items }).then(({ id }) => {
        if (id === "new-tab") onNewTab();
        if (id === "new-url") setAsking(true);
      });
    });
  };
  const letGo = () => {
    if (held.current) clearTimeout(held.current);
    held.current = null;
  };
  return (
    <span className="new-tab">
      <button
        className="icon-button"
        type="button"
        aria-label="New tab"
        aria-haspopup="menu"
        title={keyLabel("New tab (⌘T); hold for more")}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          opened.current = false;
          held.current = setTimeout(menu, HOLD_MS);
        }}
        onPointerUp={letGo}
        onPointerLeave={letGo}
        onPointerCancel={letGo}
        onContextMenu={(e) => {
          e.preventDefault();
          letGo();
          menu();
        }}
        onClick={() => {
          // A hold opened the menu: its release isn't also a click.
          if (opened.current) {
            opened.current = false;
            return;
          }
          onNewTab();
        }}
      >
        <PlusIcon />
      </button>
      {asking ? (
        <NewUrl
          onOpen={(url) => {
            setAsking(false);
            onOpenUrl(url);
          }}
          onClose={() => {
            setAsking(false);
          }}
        />
      ) : null}
    </span>
  );
}

/** An address field under +, with pages this person opened before that match what's typed. */
function NewUrl({ onOpen, onClose }: { onOpen: (url: string) => void; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [pages, setPages] = useState<Page[]>([]);
  const [at, setAt] = useState(-1);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void anur.call("web:history", { words: typed }).then(({ pages: found }) => {
      if (live) {
        setPages(found);
        setAt(-1);
      }
    });
    return () => {
      live = false;
    };
  }, [typed]);
  const go = () => {
    const picked = pages[at];
    if (picked) {
      onOpen(picked.url);
      return;
    }
    const url = addressOf(typed);
    if (url) onOpen(url);
    else setNote("Type a web address, such as linear.app, or pick a page below.");
  };
  return (
    <div
      className="new-url"
      role="dialog"
      aria-label="New URL"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onClose();
      }}
    >
      <input
        autoFocus
        className="new-url-input"
        placeholder="Address, or a page you opened"
        aria-label="Address"
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setNote(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          else if (e.key === "Enter") go();
          else if (e.key === "ArrowDown") setAt((i) => Math.min(i + 1, pages.length - 1));
          else if (e.key === "ArrowUp") setAt((i) => Math.max(i - 1, -1));
          else return;
          e.preventDefault();
        }}
      />
      {note ? <p className="new-url-note">{note}</p> : null}
      {pages.length > 0 ? (
        <ul className="new-url-pages" role="listbox" aria-label="Pages you opened">
          {pages.map((p, i) => (
            <li key={p.url} role="option" aria-selected={i === at}>
              <button
                type="button"
                className={i === at ? "new-url-page picked" : "new-url-page"}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={() => {
                  onOpen(p.url);
                }}
              >
                <span className="new-url-title truncate">{p.title || webTitle(p.url)}</span>
                <span className="new-url-address truncate">{p.url}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
