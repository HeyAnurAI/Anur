import { useEffect, useRef, useState } from "react";
import { anur } from "../bridge.ts";
import { addressOf, webTitle } from "../layout/web-link.ts";

type Page = { url: string; title: string; at: number };

/**
 * A web tab's address, as in Chrome: it shows where the page is, and a click
 * makes it a field. What's typed offers pages from this person's history under
 * it; Enter, or a pick, goes there. An empty tab opens with it focused.
 */
export function AddressBar({
  at,
  autoFocus = false,
  onGo,
}: {
  at: string;
  autoFocus?: boolean;
  onGo: (url: string) => void;
}) {
  const input = useRef<HTMLInputElement | null>(null);
  const [editing, setEditing] = useState(autoFocus);
  const [typed, setTyped] = useState("");
  const [pages, setPages] = useState<Page[]>([]);
  const [picked, setPicked] = useState(-1);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    if (!editing) return;
    let live = true;
    void anur.call("web:history", { words: typed }).then(({ pages: found }) => {
      if (live) {
        setPages(found);
        setPicked(-1);
      }
    });
    return () => {
      live = false;
    };
  }, [editing, typed]);
  const stop = () => {
    setEditing(false);
    setNote(null);
    setPages([]);
  };
  const go = (url: string) => {
    stop();
    input.current?.blur();
    onGo(url);
  };
  const enter = () => {
    const page = pages[picked];
    if (page) {
      go(page.url);
      return;
    }
    const url = addressOf(typed);
    if (url) go(url);
    else setNote("Type a URL, such as linear.app.");
  };
  return (
    <div
      className="browser-address-box"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) stop();
      }}
    >
      <input
        ref={input}
        className="browser-address"
        aria-label="URL"
        placeholder="URL"
        spellCheck={false}
        value={editing ? typed : at}
        onFocus={(e) => {
          if (!editing) {
            setEditing(true);
            setTyped(at);
          }
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setTyped(e.target.value);
          setNote(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            stop();
            e.currentTarget.blur();
          } else if (e.key === "Enter") enter();
          else if (e.key === "ArrowDown") setPicked((i) => Math.min(i + 1, pages.length - 1));
          else if (e.key === "ArrowUp") setPicked((i) => Math.max(i - 1, -1));
          else return;
          e.preventDefault();
        }}
      />
      {editing && (note || pages.length > 0) ? (
        <div className="address-drop">
          {note ? <p className="address-note">{note}</p> : null}
          {pages.length > 0 ? (
            <ul className="address-pages" role="listbox" aria-label="Pages you opened">
              {pages.map((p, i) => (
                <li key={p.url} role="option" aria-selected={i === picked}>
                  <button
                    type="button"
                    className={i === picked ? "address-page picked" : "address-page"}
                    onMouseDown={(e) => {
                      e.preventDefault();
                    }}
                    onClick={() => {
                      go(p.url);
                    }}
                  >
                    <span className="address-title truncate">{p.title || webTitle(p.url)}</span>
                    <span className="address-url truncate">{p.url}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
