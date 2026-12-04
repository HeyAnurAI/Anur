import { redoStep, undoStep } from "../../desktop/src/renderer/src/editor/map-history.ts";
import appIcon from "../../../brand/app-icon-1024.png";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FILE } from "./agent-changes.ts";
import { openLink } from "./bridge.ts";
import { Panel } from "./Panel.tsx";
import { ConnectScreen, useConnect } from "./Connect.tsx";
import { readyAgent, type Link } from "./connection.ts";
import type { Act, Session, Shown } from "./session.ts";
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
  usePeek,
} from "./shared-ui.ts";
import { track } from "../../desktop/src/renderer/src/usage.ts";
import { setShareUsage, shareUsage } from "./usage.ts";

function status(link: Link): string {
  switch (link.kind) {
    case "on":
      return link.agent.state === "ready"
        ? `${link.agent.name} connected`
        : link.agent.state === "missing"
          ? "No agent"
          : "Not signed in";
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
    case "unsupported":
    case "none":
      return "Not connected";
  }
}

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
  if (!tree) return null;
  const step = (run: typeof undoStep) => () => {
    const v = session.view();
    if (v) run(v);
  };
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
        onSelect={(i) => {
          session.select(i);
        }}
        onAddSection={(parent, name, by) => {
          const f = fresh();
          return f && edits.addBox(f, parent, name, by);
        }}
        onDelete={(i) => {
          const f = fresh();
          return f ? edits.deleteBox(f, i) : "failed";
        }}
        onRename={(i, name) => {
          const f = fresh();
          if (f) edits.renameBox(f, i, name);
        }}
        onMoveSection={(i, place) => {
          const f = fresh();
          if (f) edits.moveBox(f, i, place);
        }}
        onMoveUnder={(i, parent, place) => {
          const f = fresh();
          return f ? edits.moveBoxUnder(f, i, parent, place) : edits.GONE;
        }}
        onCopyBranch={(i) => {
          const f = fresh();
          return f ? edits.copyBox(f, i) : "";
        }}
        onPasteBranch={(parent, md) => {
          const f = fresh();
          return f ? edits.pasteBox(f, parent, md) : edits.GONE;
        }}
        page={page}
        onOpenLink={(link) => {
          if (link.kind !== "href" || !openLink(link.href))
            notify("Only web links open in the web map.");
        }}
        notify={notify}
        onUndo={step(undoStep)}
        onRedo={step(redoStep)}
        writable
        docs={[]}
        find={mapFind}
        show={showAt}
        copyLinks={false}
        onMenu={() => {
          // The canvas's right-click: the ⋯ menu's tools.
          void window.anur
            .call("menu:popup", {
              items: [
                { id: "legend", label: "Show Legend", checked: edits.mapLegend() },
                { id: "pen", label: "Draw on the Map" },
              ],
            })
            .then(({ id }) => {
              if (id === "legend" || id === "pen")
                window.dispatchEvent(new CustomEvent("anur:map-tool", { detail: { tool: id } }));
            });
        }}
      />
    </>
  );
}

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

/** The map's less used tools, as the Mac app's ⋯ has them, and whether usage data is shared. */
function MoreMenu({ onReport }: { onReport: () => void }) {
  const [open, setOpen] = useState(false);
  const [legend, setLegend] = useState(edits.mapLegend);
  const [sharing, setSharing] = useState(shareUsage);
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
  const tool = (name: "legend" | "pen") => {
    setOpen(false);
    window.dispatchEvent(new CustomEvent("anur:map-tool", { detail: { tool: name } }));
    if (name === "legend") setLegend((on) => !on);
  };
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
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={legend}
            onClick={() => {
              tool("legend");
            }}
          >
            <span className="web-more-check">{legend ? "✓" : ""}</span>
            Show Legend
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              tool("pen");
            }}
          >
            <span className="web-more-check" />
            Draw on the Map
          </button>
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
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={sharing}
            title="Sends Anur which features you use, never your map or what you type."
            onClick={() => {
              setShareUsage(!sharing);
              setSharing(!sharing);
              setOpen(false);
            }}
          >
            <span className="web-more-check">{sharing ? "✓" : ""}</span>
            Share Usage Data
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function App({ session }: { session: Session }) {
  const shown = useSyncExternalStore(session.subscribe, session.get);
  const [replacing, setReplacing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const reportText = useCallback(() => session.get().text ?? "", [session]);
  const { text, tree, link } = shown;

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

  useEffect(() => {
    const focusBox = () => {
      session.openThread(null);
      requestAnimationFrame(() => {
        document.querySelector<HTMLTextAreaElement>(".web-chat .think-input")?.focus();
      });
    };
    const act = (e: Event) => {
      const { index, purpose } = (e as CustomEvent<{ index: number; purpose: "build" | "check" }>)
        .detail;
      session.select(index);
      const name = session.get().tree?.sections[index]?.path.at(-1) ?? "";
      const problem =
        purpose === "build"
          ? session.askOn(
              index,
              `Execute: ${name}`,
              "Do what this box says, as far as you can on the map.",
              "build",
            )
          : session.askOn(
              index,
              `Fact-check: ${name}`,
              "Fact-check what this box says against the map and what you know, changing nothing.",
              "check",
            );
      if (problem) {
        // Not started, as with no agent: the chat shows the box pressed, not the last thread.
        session.openThread(null);
        setNotice(problem);
      }
    };
    // /deeper or /plan on a box (31.5, 31.7), from its / list or its menu, as on the Mac.
    const fromMap = (e: Event) => {
      const d = (e as CustomEvent<{ index: number; plan?: boolean }>).detail;
      session.select(d.index);
      const problem = session.askFromMap(d.index, d.plan ? "plan" : "deeper");
      if (problem) {
        session.openThread(null);
        setNotice(problem);
      }
    };
    const openThread = (e: Event) => {
      session.openThread((e as CustomEvent<{ thread: string }>).detail.thread);
    };
    const choice = (e: Event) => {
      const { option, act } = (e as CustomEvent<{ option: string; act: Act }>).detail;
      const problem = session.choose(option, act);
      if (problem) setNotice(problem);
    };
    const check = () => {
      session.checkAgent();
    };
    // The shared components ask by these events, as on the desktop.
    window.addEventListener("anur:map-new-thread", focusBox);
    window.addEventListener("anur:open-thread", openThread);
    window.addEventListener("anur:map-choice", choice);
    window.addEventListener("anur:map-section-action", act);
    window.addEventListener("anur:map-ask", fromMap);
    window.addEventListener("focus", check);
    return () => {
      window.removeEventListener("anur:map-new-thread", focusBox);
      window.removeEventListener("anur:open-thread", openThread);
      window.removeEventListener("anur:map-choice", choice);
      window.removeEventListener("anur:map-section-action", act);
      window.removeEventListener("anur:map-ask", fromMap);
      window.removeEventListener("focus", check);
    };
  }, [session]);

  const title = tree?.sections[0]?.path[0] ?? "";
  useEffect(() => {
    document.title = title ? `${title} · Anur` : "Anur map";
  }, [title]);
  const on = readyAgent(link) !== null;
  const [chatW, setChatW] = useState(() => chatWidth(Number(kept(CHAT.width) ?? CHAT_W) || CHAT_W));
  // As on the Mac: the rail's mark docks the chat or puts it away; hovering the rail floats it.
  const [docked, setDocked] = useState(() => kept(CHAT.shown) !== "0");
  // ⌘-click on a box: the panel opens on its chats.
  useEffect(() => {
    const onPanel = (e: Event) => {
      (e as CustomEvent<{ handled: boolean }>).detail.handled = true;
      // Its own chats, not a chat left open from another box.
      session.openThread(null);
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
  const connect = useConnect(link, () => {
    session.signIn();
  });
  // Execute or Fact-check on a box: the chat opens on the thread it starts, as on the Mac.
  useEffect(() => {
    const open = () => {
      peek.reset();
      setDocked(true);
      keep(CHAT.shown, "1");
    };
    window.addEventListener("anur:map-section-action", open);
    window.addEventListener("anur:map-ask", open);
    return () => {
      window.removeEventListener("anur:map-section-action", open);
      window.removeEventListener("anur:map-ask", open);
    };
  }, [peek]);

  return (
    <div className="web-shell">
      <header className="web-bar">
        <img className="web-mark" src={appIcon} alt="" width={24} height={24} />
        <span className="web-name truncate">{title || "Anur"}</span>
        <span className="web-status" role="status">
          <i className={on ? "on" : ""} />
          {status(link)}
        </span>
        {text === null ? null : (
          <>
            <button
              type="button"
              className="settings-button"
              onClick={() => {
                download(text, title);
              }}
            >
              Export
            </button>
            <button
              type="button"
              className="settings-button"
              onClick={() => {
                setReplacing(true);
              }}
            >
              New map
            </button>
            <MoreMenu
              onReport={() => {
                setReporting(true);
              }}
            />
          </>
        )}
      </header>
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
              byHand={() => {
                session.byHand();
              }}
            />
          ) : text === null ? (
            <FirstQuestion
              key={shown.map}
              first={false}
              draftKey="web-first"
              onByHand={() => {
                session.byHand();
              }}
              onAsk={({ question }) => Promise.resolve(session.ask(question))}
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
            {docked ? (
              <Panel session={session} shown={shown} notify={setNotice} />
            ) : floating ? (
              <div
                className={`web-chat-float${peek.state === "leaving" ? " leaving" : ""}`}
                onMouseEnter={() => {
                  peek.onHover(true);
                }}
                onMouseLeave={() => {
                  peek.onHover(false);
                }}
              >
                <Panel session={session} shown={shown} notify={setNotice} />
              </div>
            ) : null}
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
            />
          </>
        )}
      </main>
      {notice ? (
        <p className="web-notice" role="status">
          {notice}
        </p>
      ) : null}
      {replacing && text !== null ? (
        <dialog
          className="web-dialog"
          aria-label="Start a new map"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => {
            setReplacing(false);
          }}
        >
          <h2>Start a new map?</h2>
          <p>This browser keeps one map. “{title}” and its threads will be deleted.</p>
          <div className="web-dialog-foot">
            <button
              type="button"
              className="settings-button"
              onClick={() => {
                setReplacing(false);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="settings-button"
              onClick={() => {
                download(text, title);
              }}
            >
              Export first
            </button>
            <button
              type="button"
              className="settings-button primary"
              onClick={() => {
                setReplacing(false);
                session.clear();
              }}
            >
              Start new
            </button>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}
