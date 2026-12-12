/**
 * The list of a section's threads in Think, grouped by what each needs, with each thread's name.
 */
import { createContext, useContext, type ReactNode } from "react";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { replyPreview } from "../layout/reply-preview.ts";
import { replyCardPlace } from "../layout/reply-card-place.ts";
import { ago } from "./thread-time.ts";
import { withBranches } from "./thread-steps.ts";
import { countOf } from "./think-parts.tsx";
import { useKeptOpen } from "./kept-open.ts";
import { AGENT_SHORT, AgentMark } from "./AgentMark.tsx";
import type { AgentId } from "../../../shared/agents.ts";
import { LockIcon } from "./Icons.tsx";
import { modHeld } from "../keys.ts";

/** A chat row clicked: `behind` when ⌘-clicked, for a tab behind the one in front. */
export type OpenChat = (id: string, behind?: boolean) => void;

/** Opens a chat row's menu where it was right-clicked: the same as its ⋯ inside. */
export const ThreadMenuContext = createContext<
  ((t: ThreadView, at: { x: number; y: number }) => void) | null
>(null);

export type ThreadState = "needs-you" | "running" | "done";

/**
 * A section's threads by what they need from the person: those that need
 * them first, then those running, then those done, folded away.
 */
export function GroupedThreads({
  threads,
  stateOf,
  onOpen,
}: {
  threads: ThreadView[];
  stateOf: (t: ThreadView) => ThreadState;
  onOpen: OpenChat;
}) {
  const needs = threads.filter((t) => stateOf(t) === "needs-you");
  const rest = threads.filter((t) => stateOf(t) !== "needs-you");
  return (
    <div className="think-groups">
      {needs.length > 0 ? (
        <ThreadFold
          name="needs"
          label={
            <>
              <span className="think-needs-dot" aria-hidden="true" />
              Needs you ({String(needs.length)})
            </>
          }
        >
          <ThreadList threads={needs} onOpen={onOpen} needs />
        </ThreadFold>
      ) : null}
      {/* The rest under their own heading, so they never read as needing you too. */}
      {needs.length > 0 && rest.length > 0 ? (
        <ThreadFold name="others" label={`Others (${String(rest.length)})`}>
          <ThreadList threads={withBranches(rest)} onOpen={onOpen} />
        </ThreadFold>
      ) : (
        <ThreadList threads={withBranches(rest)} onOpen={onOpen} />
      )}
    </div>
  );
}

/** A heading over chats that folds them away; folded or open, it stays so on every box. */
export function ThreadFold({
  name,
  label,
  children,
  className,
}: {
  name: string;
  label: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useKeptOpen(`anur.think.fold:${name}`);
  return (
    <details
      className={`think-fold${className ? ` ${className}` : ""}`}
      open={open}
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
      }}
    >
      <summary className="think-subhead">{label}</summary>
      {children}
    </details>
  );
}

export const PURPOSE = { build: "Execute", check: "Fact-check" } as const;
/** What each does, as their tooltips say. */
export const EXECUTE_TIP = "Do what it says";
export const FACT_TIP = "Check it against its sources";

/** A thread's title, tagged Build or Check when it's an action (15.7). */
export function ThreadName({ thread }: { thread: ThreadView }) {
  if (!thread.purpose) return <>{thread.title}</>;
  const tag = PURPOSE[thread.purpose];
  const title = thread.title.startsWith(`${tag}: `)
    ? thread.title.slice(tag.length + 2)
    : thread.title;
  const state = thread.action?.state ?? "running";
  return (
    <>
      <span className={`thread-state ${state}`} title={`${tag} · ${STATE_WORD[state]}`}>
        {STATE_MARK[state]}
      </span>
      {title}
    </>
  );
}

export const STATE_MARK = {
  running: "⟳",
  needs: "!",
  done: "✓",
  failed: "×",
  stopped: "■",
} as const;

export const STATE_WORD = {
  running: "Running",
  needs: "Needs you",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
} as const;

/**
 * Where a row's reply card goes, set as the pointer or the keys reach the row: beside
 * it, left of the panel (layout/reply-card-place.ts). The card shows by CSS alone.
 */
export function placeCard(row: HTMLElement) {
  const card = row.querySelector<HTMLElement>(".think-thread-more");
  const panel = row.closest("aside");
  if (!card || !panel) return;
  const at = replyCardPlace({
    row: row.getBoundingClientRect(),
    panel: panel.getBoundingClientRect(),
    window: { width: window.innerWidth, height: window.innerHeight },
    height: card.offsetHeight,
  });
  card.style.top = `${String(at.top)}px`;
  card.style.right = `${String(at.right)}px`;
}

/**
 * Chats as one line each: the box (where it's another) or the chat's name, then its
 * time. The last reply, who started it and how long it is open beside a row, left of
 * the panel, on hover or keyboard focus: never over the rows below.
 */
export function ThreadList({
  threads,
  onOpen,
  showSection = false,
  needs = false,
}: {
  threads: ThreadView[];
  onOpen: OpenChat;
  showSection?: boolean;
  /** Chats waiting on the person: their names stand out. */
  needs?: boolean;
}) {
  const menu = useContext(ThreadMenuContext);
  if (threads.length === 0) return null;
  return (
    <ul className="think-threads">
      {threads.map((t) => (
        <li key={t.id}>
          <button
            type="button"
            className={`think-thread${needs ? " needs" : ""}${t.branchedFrom && threads.some((x) => x.id === t.branchedFrom?.thread) ? " branch" : ""}`}
            onClick={(e) => {
              onOpen(t.id, modHeld(e));
            }}
            onContextMenu={(e) => {
              if (!menu) return;
              e.preventDefault();
              menu(t, { x: e.clientX, y: e.clientY });
            }}
            onPointerEnter={(e) => {
              placeCard(e.currentTarget);
            }}
            onFocus={(e) => {
              placeCard(e.currentTarget);
            }}
          >
            <span className="think-thread-top">
              <span className="think-thread-agent" title={AGENT_SHORT[startedOn(t)]}>
                <AgentMark agent={startedOn(t)} />
              </span>
              {t.private ? (
                <span className="think-thread-lock" title="Private: only you see it">
                  <LockIcon label="Private" />
                </span>
              ) : null}
              <span className="think-thread-title">
                {showSection ? (
                  <>
                    {t.path ? t.path.at(-1) : "A box that's gone"}
                    <span className="think-thread-cmd">
                      {" "}
                      <ThreadName thread={t} />
                    </span>
                  </>
                ) : (
                  <ThreadName thread={t} />
                )}
              </span>
              {t.busy ? (
                <span className="think-thread-when">
                  <span className="think-running-dot" aria-hidden="true" />
                  Running
                </span>
              ) : t.lastAt ? (
                <span className="think-thread-when">
                  {t.owner ? `${t.owner} · ` : ""}
                  {ago(t.lastAt)}
                </span>
              ) : null}
            </span>
            <span className="think-thread-more">
              <span className="think-thread-last">
                {t.busy ? "Running…" : t.lastReply ? replyPreview(t.lastReply) : "No reply yet"}
              </span>
              <span className="think-thread-meta">
                {t.by ? <span className="think-thread-by">{t.by}</span> : null}
                {t.by ? " · " : ""}
                {countOf(t.items.filter((i) => i.kind === "message").length, "message")}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The agent a chat started on: its first turn's, else the one it runs on. */
export function startedOn(t: Pick<ThreadView, "agent" | "turnAgents">): AgentId {
  // In the order the turns started, as the thread's lines list them.
  return Object.values(t.turnAgents ?? {})[0] ?? t.agent;
}
