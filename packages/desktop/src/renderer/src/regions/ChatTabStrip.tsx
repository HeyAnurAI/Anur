/**
 * The right panel's tabs (Mock - Right Panel Tabs): each open chat's agent, short name
 * and state, the one in front marked. Those that don't fit go in the list behind the
 * chevron, the ones that need the person first. Hovering a tab shows what it last said,
 * or what it asks, floating over the chat so nothing moves.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { replyPreview } from "../layout/reply-preview.ts";
import { keyLabel } from "../keys.ts";
import { AgentMark } from "./AgentMark.tsx";
import { AnurIcon, ChevronDownIcon, CloseIcon, PlusIcon } from "./Icons.tsx";
import { PanelMenu } from "./PanelMenu.tsx";
import { TAB_MIN, fitTabs, type ChatTabs } from "./chat-tabs.ts";
import { startedOn, type ThreadState } from "./ThreadList.tsx";

/** What a tab shows of its chat's state. */
export type TabState = "running" | "needs-you" | "finished" | null;

const STATE_WORD = {
  running: "working",
  "needs-you": "needs you",
  finished: "finished",
} as const;

/**
 * A tab that isn't one of this panel's own (Mock - Space Chat Across Tabs): a space chat
 * beside a file's chats, or the file's chats beside a space chat. A click goes to it.
 */
export type SideTab = {
  key: string;
  name: string;
  /** The space's mark, or its chat's agent; none draws the + of a new chat. */
  mark: "space" | ThreadView | null;
  state: TabState;
  onOpen: () => void;
  onClose?: () => void;
};

/** The chevron's room in the strip, with its count and the space before it. */
const MORE = 46;
/** The space between two tabs, as chat.css has it. */
const GAP = 2;

export function ChatTabStrip({
  tabs,
  chatOf,
  stateOf,
  finished,
  askOf,
  stepOf,
  whereOf,
  closed,
  onFront,
  onClose,
  onNew,
  onReopen,
  lead = [],
  trail = [],
  space = false,
}: {
  /** Tabs ahead of this panel's own, and after them: never in front here. */
  lead?: readonly SideTab[];
  trail?: readonly SideTab[];
  /** These are the space's chats: each tab carries the space's mark, as Ask the space does. */
  space?: boolean;
  tabs: ChatTabs;
  chatOf: (id: string) => ThreadView | null;
  stateOf: (t: ThreadView) => ThreadState;
  /** Chats that finished while their tab was behind, until it's opened. */
  finished: ReadonlySet<string>;
  /** What a chat waits on the person for, as its agent asked it. */
  askOf: (id: string) => string | null;
  /** A Run all's place, on the tab its steps run in: "2 of 6". */
  stepOf: (id: string) => string | null;
  /** The box a chat is on, for its card. */
  whereOf: (t: ThreadView) => string | null;
  /** Tabs closed lately, newest first: their chats still run, in Chats on the rail. */
  closed: readonly string[];
  onFront: (i: number) => void;
  onClose: (i: number) => void;
  onNew: () => void;
  onReopen: (id: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<number[]>(() => tabs.tabs.map((_, i) => i));
  /** Each tab's own width, as measured: it shrinks no further than TAB_MIN, or that if less. */
  const [widths, setWidths] = useState<number[]>([]);
  const [card, setCard] = useState<{ i: number; left: number } | null>(null);

  const state = (id: string | null): TabState => {
    if (id === null) return null;
    const t = chatOf(id);
    if (!t) return id.startsWith("starting:") ? "running" : null;
    const s = stateOf(t);
    if (s === "running" || s === "needs-you") return s;
    return finished.has(id) ? "finished" : null;
  };
  const titleOf = (id: string | null) => {
    if (id === null) return "New chat";
    const t = chatOf(id);
    return t ? t.title.trim() || "New chat" : "…";
  };
  /** Its name; one shared with another open tab ("Proposed from another chat") leads with its box. */
  const name = (id: string | null) => {
    const title = titleOf(id);
    const t = id ? chatOf(id) : null;
    const box = t ? whereOf(t) : null;
    const twin = tabs.tabs.some((x) => x !== id && x !== null && titleOf(x) === title);
    return twin && box ? `${box} · ${title}` : title;
  };

  const sideKey = [...lead, ...trail].map((t) => `${t.key}:${t.name}:${t.state ?? ""}`).join("|");
  // Which fit: each tab measured at its own width, in a row no one sees.
  const key = tabs.tabs.map((id) => `${id ?? ""}:${name(id)}:${state(id) ?? ""}`).join("|");
  useLayoutEffect(() => {
    const el = strip.current;
    const row = measure.current;
    if (!el || !row) return;
    const fit = () => {
      const widths = [...row.children].map((c) => (c as HTMLElement).offsetWidth);
      // The strip's width, less its padding and its + button with the space before it.
      const pad = getComputedStyle(el);
      const plus = el.querySelector<HTMLElement>(".chat-tabs-new")?.offsetWidth ?? 26;
      // The tabs beside its own shrink as its own do: each takes TAB_MIN at least.
      const side = [...el.querySelectorAll<HTMLElement>(".chat-tab.side")].reduce(
        (w, c) => w + Math.min(c.scrollWidth, TAB_MIN) + GAP,
        0,
      );
      const room =
        el.clientWidth -
        parseFloat(pad.paddingLeft) -
        parseFloat(pad.paddingRight) -
        plus -
        GAP -
        side;
      setWidths(widths);
      setShown(fitTabs(widths, room, tabs.front, MORE, TAB_MIN, GAP));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [key, tabs.front, sideKey]);

  const tab = (id: string | null, i: number, measuring: boolean): ReactNode => {
    const t = id ? chatOf(id) : null;
    const s = state(id);
    const step = id ? stepOf(id) : null;
    const front = i === tabs.front;
    return (
      <div
        key={`${id ?? "new"}:${String(i)}`}
        className={`chat-tab${front ? " front" : ""}${s ? ` ${s}` : ""}`}
        style={measuring ? undefined : { minWidth: Math.min(widths[i] ?? TAB_MIN, TAB_MIN) }}
        role={measuring ? undefined : "tab"}
        aria-selected={measuring ? undefined : front}
        tabIndex={measuring ? -1 : front ? 0 : -1}
        onClick={
          measuring
            ? undefined
            : () => {
                setCard(null);
                onFront(i);
              }
        }
        onAuxClick={
          measuring
            ? undefined
            : (e) => {
                // A middle click closes it, as a browser's tab.
                if (e.button === 1) onClose(i);
              }
        }
        onPointerEnter={
          measuring || front
            ? undefined
            : (e) => {
                const host = strip.current?.getBoundingClientRect();
                const at = e.currentTarget.getBoundingClientRect();
                setCard({ i, left: host ? at.left - host.left : 0 });
              }
        }
        onPointerLeave={
          measuring
            ? undefined
            : () => {
                setCard(null);
              }
        }
      >
        {t ? (
          <span className="chat-tab-agent">
            {space ? <AnurIcon /> : <AgentMark agent={startedOn(t)} />}
          </span>
        ) : id === null ? (
          <span className="chat-tab-agent chat-tab-plus">
            <PlusIcon />
          </span>
        ) : null}
        <span className="chat-tab-name">{name(id)}</span>
        {step ? <span className="chat-tab-step">{step}</span> : null}
        {s ? (
          <span className={`chat-tab-state ${s}`} aria-label={STATE_WORD[s]} title={STATE_WORD[s]}>
            {s === "finished" ? "✓" : null}
          </span>
        ) : null}
        <button
          type="button"
          className="chat-tab-close"
          aria-label={`Close ${name(id)}`}
          title={t?.busy ? "Close the tab; the chat keeps running" : "Close the tab"}
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            setCard(null);
            onClose(i);
          }}
        >
          <CloseIcon />
        </button>
      </div>
    );
  };

  const sideTab = (t: SideTab): ReactNode => (
    <div
      key={`side:${t.key}`}
      className={`chat-tab side${t.state ? ` ${t.state}` : ""}`}
      style={{ minWidth: TAB_MIN }}
      role="tab"
      aria-selected={false}
      tabIndex={-1}
      title={t.mark === "space" ? `${t.name}: a chat about the whole space` : t.name}
      onClick={t.onOpen}
      onAuxClick={(e) => {
        if (e.button === 1) t.onClose?.();
      }}
    >
      <span className={`chat-tab-agent${t.mark === null ? " chat-tab-plus" : ""}`}>
        {t.mark === "space" ? (
          <AnurIcon />
        ) : t.mark ? (
          <AgentMark agent={startedOn(t.mark)} />
        ) : (
          <PlusIcon />
        )}
      </span>
      <span className="chat-tab-name">{t.name}</span>
      {t.state ? (
        <span
          className={`chat-tab-state ${t.state}`}
          aria-label={STATE_WORD[t.state]}
          title={STATE_WORD[t.state]}
        >
          {t.state === "finished" ? "✓" : null}
        </span>
      ) : null}
      {t.onClose ? (
        <button
          type="button"
          className="chat-tab-close"
          aria-label={`Close ${t.name}`}
          title={t.state === "running" ? "Close the tab; the chat keeps running" : "Close the tab"}
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            t.onClose?.();
          }}
        >
          <CloseIcon />
        </button>
      ) : null}
    </div>
  );
  const rest = tabs.tabs.map((_, i) => i).filter((i) => !shown.includes(i));
  // Those that need the person first, in the order they were opened.
  const listed = [...rest].sort(
    (a, b) =>
      Number(state(tabs.tabs[b] ?? null) === "needs-you") -
      Number(state(tabs.tabs[a] ?? null) === "needs-you"),
  );
  const closedChats = closed.flatMap((id) => {
    const t = chatOf(id);
    return t && !tabs.tabs.includes(id) ? [t] : [];
  });
  const cardId = card ? (tabs.tabs[card.i] ?? null) : null;
  const cardChat = cardId ? chatOf(cardId) : null;
  const cardState = state(cardId);
  const asks = cardId ? askOf(cardId) : null;
  const where = cardChat ? whereOf(cardChat) : null;

  return (
    <div className="chat-tabs" ref={strip}>
      <div className="chat-tabs-row" role="tablist" aria-label="Open chats">
        {lead.map(sideTab)}
        {shown.map((i) => tab(tabs.tabs[i] ?? null, i, false))}
        {trail.map(sideTab)}
      </div>
      {rest.length > 0 || closedChats.length > 0 ? (
        <PanelMenu
          label={rest.length > 0 ? `${String(rest.length)} more tabs` : "Recently closed"}
          title={rest.length > 0 ? `${String(rest.length)} more` : "Recently closed"}
          className="chat-tabs-more"
          button={
            <>
              <ChevronDownIcon />
              {rest.length > 0 ? <span className="chat-tabs-count">{rest.length}</span> : null}
            </>
          }
        >
          {(close) => (
            <>
              {listed.length > 0 ? (
                <div className="panel-menu-part">
                  <div className="panel-menu-head">Open tabs</div>
                  {listed.map((i) => {
                    const id = tabs.tabs[i] ?? null;
                    const s = state(id);
                    const t = id ? chatOf(id) : null;
                    return (
                      <button
                        key={`${id ?? "new"}:${String(i)}`}
                        type="button"
                        role="menuitem"
                        className="panel-menu-item chat-tabs-item"
                        onClick={() => {
                          close();
                          onFront(i);
                        }}
                      >
                        {t ? <AgentMark agent={startedOn(t)} /> : <PlusIcon />}
                        <span className="chat-tabs-item-name">{name(id)}</span>
                        {s ? (
                          <span className={`chat-tabs-item-state ${s}`}>{STATE_WORD[s]}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              {closedChats.length > 0 ? (
                <div className="panel-menu-part">
                  <div className="panel-menu-head">Recently closed</div>
                  {closedChats.map((t) => {
                    const s = state(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitem"
                        className="panel-menu-item chat-tabs-item"
                        onClick={() => {
                          close();
                          onReopen(t.id);
                        }}
                      >
                        <AgentMark agent={startedOn(t)} />
                        <span className="chat-tabs-item-name">{name(t.id)}</span>
                        {s ? (
                          <span className={`chat-tabs-item-state ${s}`}>
                            {s === "running" ? "still working" : STATE_WORD[s]}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </>
          )}
        </PanelMenu>
      ) : null}
      <button
        type="button"
        className="icon-button chat-tabs-new"
        aria-label="New chat"
        title={keyLabel("New chat · ⌘⇧] and ⌘⇧[ move between tabs")}
        onClick={onNew}
      >
        <PlusIcon />
      </button>
      {card && cardId !== null && cardChat ? (
        <div
          className="chat-tab-card"
          role="tooltip"
          style={{
            left: Math.max(0, Math.min(card.left, (strip.current?.clientWidth ?? 300) - 260)),
          }}
        >
          <div className="chat-tab-card-name">{cardChat.title || "New chat"}</div>
          <div className="chat-tab-card-where">
            {[where ? `on ${where}` : null, cardState ? STATE_WORD[cardState] : null]
              .filter(Boolean)
              .join(" · ")}
          </div>
          <div className={`chat-tab-card-last${asks ? " asks" : ""}`}>
            {asks ??
              (cardChat.busy
                ? "Working…"
                : cardChat.lastReply
                  ? replyPreview(cardChat.lastReply)
                  : "No reply yet")}
          </div>
        </div>
      ) : null}
      <div className="chat-tabs-measure" ref={measure} aria-hidden="true">
        {tabs.tabs.map((id, i) => tab(id, i, true))}
      </div>
    </div>
  );
}
