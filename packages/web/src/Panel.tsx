/** Beside the map: a box's threads, or the thread that's open. */
import { useEffect, useRef, useState } from "react";
import { TITLE_ID, type Kept } from "./box-ids.ts";
import { ConnectPanel, useConnect } from "./Connect.tsx";
import { readyAgent } from "./connection.ts";
import type { Act, Session, Shown, Turn } from "./session.ts";
import type { Options as OptionSet, Thread } from "./saved.ts";
import { setBox, threadBox, threadsOn, viewOf } from "./threads.ts";
import { AgentMark, Composer, Markdown, OfferText, ThreadList } from "./shared-ui.ts";

function Working({ turn }: { turn: Turn }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const tick = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(tick);
    };
  }, []);
  return (
    <div className="think-working" role="status">
      <span className="think-working-mark">
        <AgentMark agent="claude-code" />
      </span>
      <span className="think-working-what">{turn.doing ?? "Thinking…"}</span>
      <span className="think-working-time">
        {`${String(Math.max(0, Math.round((now - turn.since) / 1000)))}s`}
      </span>
    </div>
  );
}

/** An options set's cards, as the desktop's: a name, then Add, Explore this and the × to skip. */
function Options({
  item,
  thread,
  threads,
  boxes,
  onAct,
}: {
  item: OptionSet;
  thread: Thread;
  threads: readonly Thread[];
  boxes: readonly Kept[];
  onAct: (option: string, act: Act) => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => {
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };
  const at = setBox(threads, boxes, item);
  const under =
    at === threadBox(threads, boxes, thread) ? null : boxes.find((b) => b.id === at)?.path.at(-1);
  return (
    <div className="think-offers" role="group" aria-label={item.choice || "Options"}>
      {item.choice || under ? (
        <p className="think-offers-within quiet">
          {item.choice}
          {item.choice && under ? ", under " : under ? "Under " : ""}
          {under ? <strong>{under}</strong> : null}
        </p>
      ) : null}
      {item.options.map((o) => {
        const added = item.added.includes(o.id);
        const explored = item.explored.includes(o.id);
        if (!added && item.skipped.includes(o.id))
          return (
            <p key={o.id} data-option={o.id} className="think-offer-skipped quiet">
              Skipped “{o.title}” ·{" "}
              <button
                type="button"
                className="think-more"
                onClick={() => {
                  onAct(o.id, "unskip");
                }}
              >
                Undo
              </button>
            </p>
          );
        return (
          <div
            key={o.id}
            data-option={o.id}
            className={`think-offer${added ? " used" : explored ? " explored" : ""}${open.has(o.id) ? "" : " compact"}`}
          >
            <div className="think-offer-head">
              <button
                type="button"
                className="think-offer-name"
                aria-expanded={open.has(o.id)}
                title={open.has(o.id) ? "Show less" : "Show all"}
                onClick={() => {
                  toggle(o.id);
                }}
              >
                {o.title}
              </button>
              {added ? (
                <span className="quiet">On the map</span>
              ) : explored ? (
                <span className="quiet">Explored</span>
              ) : null}
            </div>
            {open.has(o.id) ? (
              <OfferText
                open
                onToggle={() => {
                  toggle(o.id);
                }}
              >
                <Markdown text={o.text} />
              </OfferText>
            ) : null}
            {added ? null : (
              <div className="think-offer-actions">
                <button
                  type="button"
                  className="think-button primary"
                  onClick={() => {
                    onAct(o.id, "use");
                  }}
                >
                  Add
                </button>
                {explored ? null : (
                  <button
                    type="button"
                    className="think-more"
                    onClick={() => {
                      onAct(o.id, "explore");
                    }}
                  >
                    Explore this
                  </button>
                )}
                <button
                  type="button"
                  className="think-skip"
                  aria-label={`Skip ${o.title}`}
                  title="Skip"
                  onClick={() => {
                    onAct(o.id, "skip");
                  }}
                >
                  ×
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function OpenThread({
  session,
  shown,
  thread,
  notify,
  foot,
}: {
  session: Session;
  shown: Shown;
  thread: Thread;
  notify: (text: string) => void;
  foot: React.ReactNode;
}) {
  const { boxes, undoable, tree, selected, turns } = shown;
  const turn = turns.find((t) => t.thread === thread.id) ?? null;
  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    // Follows the answer, unless they scrolled up to read.
    if (atEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [thread.items, turn]);
  useEffect(() => {
    const showOption = (e: Event) => {
      const { option } = (e as CustomEvent<{ option?: string }>).detail;
      if (!option) return;
      const card = list.current?.querySelector<HTMLElement>(
        `[data-option="${CSS.escape(option)}"]`,
      );
      if (!card) return;
      atEnd.current = false;
      card.scrollIntoView({ block: "nearest" });
      card.classList.add("flash");
      window.setTimeout(() => {
        card.classList.remove("flash");
      }, 1600);
    };
    window.addEventListener("anur:show-option", showOption);
    return () => {
      window.removeEventListener("anur:show-option", showOption);
    };
  }, []);

  const backTo = tree?.sections[selected]?.path.at(-1) ?? "the map";
  const home = threadBox(shown.threads, boxes, thread);
  const on = boxes.find((b) => b.id === home)?.path.at(-1);
  return (
    <>
      <div className="web-thread-head">
        <button
          type="button"
          className="think-back"
          aria-label={`Threads on ${backTo}`}
          title={`Threads on ${backTo}`}
          onClick={() => {
            session.openThread(null);
          }}
        >
          ←
        </button>
        <div className="web-chat-title truncate" title={thread.title}>
          {thread.title}
        </div>
        <button
          type="button"
          className="think-more"
          onClick={() => {
            if (
              window.confirm(
                `Delete “${thread.title}”? Its chat and options go at once. This can't be undone.`,
              )
            )
              session.deleteThread(thread.id);
          }}
        >
          Delete
        </button>
      </div>
      <p className="web-thread-on quiet truncate">{on ?? "A box that's gone"}</p>
      <div
        ref={list}
        className="web-chat-list think-chat"
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {thread.items.map((item, i) =>
          item.kind === "person" ? (
            <div key={i} className="think-message-wrap person">
              <div className="think-message person">{item.text}</div>
            </div>
          ) : item.kind === "agent" ? (
            <div key={i} className="think-message agent">
              <Markdown text={item.text} />
            </div>
          ) : item.kind === "changed" ? (
            <div key={i} className="think-changed auto compact web-changed" role="status">
              <span className="truncate" title={item.boxes.join(", ")}>
                {item.boxes.join(", ")}
                {item.undone ? <span className="quiet"> · taken back</span> : null}
              </span>
              {undoable === item.id ? (
                <button
                  type="button"
                  className="think-more"
                  onClick={() => {
                    session.undoChange(item.id);
                  }}
                >
                  Undo
                </button>
              ) : null}
            </div>
          ) : item.kind === "options" ? (
            <Options
              key={i}
              item={item}
              thread={thread}
              threads={shown.threads}
              boxes={boxes}
              onAct={(option, act) => {
                const problem = session.choose(option, act);
                if (problem) notify(problem);
              }}
            />
          ) : (
            <p key={i} className={item.error ? "think-error" : "quiet"}>
              {item.text}
            </p>
          ),
        )}
        {turn ? <Working turn={turn} /> : null}
      </div>
      {foot}
    </>
  );
}

export function Panel({
  session,
  shown,
  notify,
}: {
  session: Session;
  shown: Shown;
  notify: (text: string) => void;
}) {
  const { threads, turns, link, tree, selected, selectedBox, boxes } = shown;
  const thread = threads.find((t) => t.id === shown.open) ?? null;
  const agent = readyAgent(link);
  const ready = agent !== null;
  const connect = useConnect(link, () => {
    session.signIn();
  });
  const turn = thread ? turns.find((t) => t.thread === thread.id) : undefined;
  const name = tree?.sections[selected]?.path.at(-1) ?? "the map";
  const picked = selected ? tree?.sections[selected]?.path.at(-1) : undefined;

  const foot =
    ready || turn ? (
      <div className="web-chat-foot">
        <Composer
          key={thread?.id ?? `new:${selectedBox}`}
          placeholder={thread ? "Reply…" : `Ask about ${name}…`}
          busy={Boolean(turn)}
          disabled={false}
          sendLabel="Send"
          draftKey={thread ? `web:${thread.id}` : `web:new:${selectedBox}`}
          chip={picked ? <span className="web-chip truncate">{picked}</span> : null}
          pickers={<span className="web-agent quiet">{agent?.name ?? "Your agent"}</span>}
          {...(thread
            ? {
                onStop: () => {
                  session.stop(thread.id);
                },
              }
            : {})}
          onSend={(text) => {
            const problem = thread ? session.reply(thread.id, text) : session.ask(text);
            if (problem) notify(problem);
            return Promise.resolve(problem === null);
          }}
        />
      </div>
    ) : (
      connect && <ConnectPanel step={connect} />
    );

  const whole = selectedBox === TITLE_ID;
  return (
    <aside className="web-chat think" aria-label="Threads">
      {thread ? (
        <OpenThread
          key={thread.id}
          session={session}
          shown={shown}
          thread={thread}
          notify={notify}
          foot={foot}
        />
      ) : (
        <>
          <div className="web-chat-title truncate">{name}</div>
          <div className="web-chat-list">
            <ThreadList
              showSection={whole}
              threads={threadsOn(threads, boxes, whole ? null : selectedBox).map((t) =>
                viewOf(
                  t,
                  boxes,
                  turns.some((x) => x.thread === t.id),
                  threadBox(threads, boxes, t),
                ),
              )}
              onOpen={(id) => {
                session.openThread(id);
              }}
            />
          </div>
          {foot}
        </>
      )}
    </aside>
  );
}
