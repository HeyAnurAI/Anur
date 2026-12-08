/**
 * The list of a section's threads in Think, grouped by what each needs, with each thread's name.
 */
import type { ReactNode } from "react";
import type { ThreadView } from "../../../shared/ipc-contract.ts";
import { replyPreview } from "../layout/reply-preview.ts";
import { formatTokens } from "../layout/tokens.ts";
import { ago } from "./thread-time.ts";
import { withBranches } from "./thread-steps.ts";
import { countOf } from "./think-parts.tsx";
import { useKeptOpen } from "./kept-open.ts";
import { AGENT_SHORT, AgentMark } from "./AgentMark.tsx";
import type { AgentId } from "../../../shared/agents.ts";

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
  onOpen: (id: string) => void;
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
 * Chats as one line each: the box (where it's another) or the chat's name, then its
 * time. The last reply and the counts open under a row on hover or keyboard focus.
 */
export function ThreadList({
  threads,
  onOpen,
  showSection = false,
  needs = false,
}: {
  threads: ThreadView[];
  onOpen: (id: string) => void;
  showSection?: boolean;
  /** Chats waiting on the person: their names stand out. */
  needs?: boolean;
}) {
  if (threads.length === 0) return null;
  return (
    <ul className="think-threads">
      {threads.map((t) => (
        <li key={t.id}>
          <button
            type="button"
            className={`think-thread${needs ? " needs" : ""}${t.branchedFrom && threads.some((x) => x.id === t.branchedFrom?.thread) ? " branch" : ""}`}
            onClick={() => {
              onOpen(t.id);
            }}
          >
            <span className="think-thread-top">
              <span className="think-thread-agent" title={AGENT_SHORT[startedOn(t)]}>
                <AgentMark agent={startedOn(t)} />
              </span>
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
                <span className="think-thread-when">{ago(t.lastAt)}</span>
              ) : null}
            </span>
            <span className="think-thread-more">
              <span className="think-thread-last">
                {t.busy ? "Running…" : t.lastReply ? replyPreview(t.lastReply) : "No reply yet"}
              </span>
              <span className="think-thread-meta">
                {t.by ? <span className="think-thread-by">{t.by}</span> : null}
                {t.by ? " · " : ""}
                {`${countOf(t.items.filter((i) => i.kind === "message").length, "message")}${
                  t.tokens ? ` · ${formatTokens(t.tokens.used)} tokens` : ""
                }`}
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
