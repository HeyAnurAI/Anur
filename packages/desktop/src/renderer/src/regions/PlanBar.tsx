import { useState } from "react";
import type { PlanLine } from "../layout/task-run.ts";
import type { ToolProblem } from "../layout/tool-check.ts";

/**
 * A plan's checklist at the top of its chats (38.10; AnurObsidian mock "Execute Plans",
 * frames 1 and 6): one line folded, "Launch week · 3 of 5 · Cover needs you"; open, one line
 * per step, indented under the step or section it follows. A line opens that step's chat.
 */
export function PlanBar({
  summary,
  lines,
  onOpen,
  onStop,
}: {
  summary: string;
  lines: readonly PlanLine[];
  /** The step's chat, when it has one. */
  onOpen: (path: string[]) => void;
  /** Absent once the plan has ended: nothing is left to stop. */
  onStop?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="plan-bar">
      <div className="plan-bar-row">
        <button
          type="button"
          className="plan-bar-fold"
          aria-expanded={open}
          onClick={() => {
            setOpen((o) => !o);
          }}
        >
          <span className="plan-bar-chevron" aria-hidden="true">
            {open ? "▾" : "▸"}
          </span>
          <span className="plan-bar-summary">{summary}</span>
        </button>
        {onStop ? (
          <button type="button" className="plan-bar-stop" onClick={onStop}>
            Stop plan
          </button>
        ) : null}
      </div>
      {open ? (
        <ol className="plan-bar-list">
          {lines.map((l) => (
            <li
              key={l.path.join("\u0000")}
              className={`plan-line plan-${l.state}${l.current ? " plan-current" : ""}`}
              style={{ paddingLeft: `${String(10 + l.depth * 16)}px` }}
            >
              {l.state === "section" ? (
                <span className="plan-line-section">{l.path.at(-1)}</span>
              ) : (
                <button
                  type="button"
                  disabled={l.state === "todo" && !l.current}
                  onClick={() => {
                    onOpen(l.path);
                  }}
                >
                  <span className="plan-line-mark" role="img" aria-label={WORD[l.state]}>
                    {MARK[l.state]}
                  </span>
                  <span className="plan-line-name">{l.path.at(-1)}</span>
                </button>
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

const MARK: Record<PlanLine["state"], string> = {
  todo: "◌",
  running: "◐",
  asks: "✋",
  needs: "●",
  failed: "!",
  limit: "⏸",
  queued: "⏸",
  done: "✓",
  skipped: "✕",
  section: "",
};
const WORD: Record<PlanLine["state"], string> = {
  todo: "Still to do",
  running: "Running",
  asks: "Asks you",
  needs: "Needs you",
  failed: "Failed",
  limit: "Waits for the usage limit",
  queued: "Waits for a free run",
  done: "Done",
  skipped: "Skipped",
  section: "",
};

/**
 * A held step's controls above the reply box (38.11; mock frame 4): Retry runs it again,
 * Skip marks it ❌ with why, I did it marks it ✅ with a note or link the next step gets.
 * A reply in the chat works it again too.
 */
export function StepControls({
  onRetry,
  onPass,
  tool,
  onConnect,
}: {
  onRetry: () => void;
  onPass: (how: "skipped" | "done", note: string) => void;
  /** Its task's tool, when the agent can't use it now (38.26): named, with Connect. */
  tool?: ToolProblem | null;
  onConnect?: (url: string) => void;
}) {
  const [asking, setAsking] = useState<"skipped" | "done" | null>(null);
  const [note, setNote] = useState("");
  if (asking)
    return (
      <form
        className="step-controls"
        onSubmit={(e) => {
          e.preventDefault();
          onPass(asking, note.trim());
          setAsking(null);
          setNote("");
        }}
      >
        <input
          className="step-note"
          aria-label={asking === "done" ? "A note or link for the next step" : "Why skip it"}
          autoFocus
          value={note}
          placeholder={asking === "done" ? "A note or link for the next step" : "Why skip it"}
          onChange={(e) => {
            setNote(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setAsking(null);
          }}
        />
        <button type="submit" className="step-control primary">
          {asking === "done" ? "I did it" : "Skip"}
        </button>
      </form>
    );
  return (
    <div className="step-controls">
      {tool ? (
        <p className="step-tool">
          {tool.tool} {tool.why === "sign-in" ? "needs sign-in" : "isn't working"}
          {tool.connect
            ? ""
            : tool.why === "sign-in"
              ? ": sign in with /mcp in your agent, then Retry"
              : ""}
        </p>
      ) : null}
      {tool?.connect ? (
        <button
          type="button"
          className="step-control primary"
          onClick={() => {
            if (tool.connect) onConnect?.(tool.connect);
          }}
        >
          Connect {tool.tool}
        </button>
      ) : null}
      <button type="button" className="step-control" onClick={onRetry}>
        Retry
      </button>
      <button
        type="button"
        className="step-control"
        onClick={() => {
          setAsking("skipped");
        }}
      >
        Skip
      </button>
      <button
        type="button"
        className="step-control"
        onClick={() => {
          setAsking("done");
        }}
      >
        I did it
      </button>
    </div>
  );
}

/**
 * An Ask me step, stopped before it runs (38.22, mock frame 7): the task, its text and what
 * earlier steps made, then Go or Skip; what the person types first goes to the run with Go.
 */
export function AskCard({
  task,
  text,
  earlier,
  onGo,
  onSkip,
}: {
  task: string;
  /** The task's own text, as the doc has it. */
  text: string;
  /** What steps before it made, newest last. */
  earlier: readonly string[];
  onGo: (note: string) => void;
  onSkip: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <section className="ask-card" aria-label={`${task} asks you first`}>
      <h3 className="ask-card-title">
        <span aria-hidden="true">✋</span> {task}
      </h3>
      {text.trim() ? <p className="ask-card-text">{text.trim()}</p> : null}
      {earlier.length ? (
        <ul className="ask-card-made" aria-label="From earlier steps">
          {earlier.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      ) : null}
      <form
        className="step-controls"
        onSubmit={(e) => {
          e.preventDefault();
          onGo(note.trim());
          setNote("");
        }}
      >
        <input
          className="step-note"
          aria-label="Anything to change first"
          value={note}
          placeholder="Anything to change first?"
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
        <button type="submit" className="step-control primary">
          Go
        </button>
        <button
          type="button"
          className="step-control"
          onClick={() => {
            onSkip(note.trim());
            setNote("");
          }}
        >
          Skip
        </button>
      </form>
    </section>
  );
}

/**
 * Check before start (38.26, mock "Check before start"): only for a task whose tool the
 * agent has but can't use now. Its rows, the rest folded as "4 ready"; Connect where Anur
 * knows the sign-in, Skip runs the rest, Cancel stops the plan. Once signed in, it starts.
 */
export function ToolCheckCard({
  name,
  problems,
  ready,
  onConnect,
  onSkip,
  onCancel,
}: {
  name: string;
  problems: readonly ToolProblem[];
  /** The plan's other tasks, ready to run. */
  ready: readonly string[];
  onConnect: (url: string) => void;
  onSkip: () => void;
  onCancel: () => void;
}) {
  const one = problems.length === 1;
  return (
    <section className="ask-card check-card" aria-label={`${name}: before it starts`}>
      <h3 className="ask-card-title">
        {name} · {String(problems.length + ready.length)} tasks
      </h3>
      <ul className="check-rows">
        {problems.map((p) => (
          <li key={p.path.join("\u0000")} className="check-row">
            <span className="check-task">{p.path.at(-1)}</span>
            <span className="check-why">
              {p.tool} {p.why === "sign-in" ? "needs sign-in" : "isn't working"}
              {p.connect ? null : p.why === "sign-in" ? ": sign in with /mcp in your agent" : ""}
            </span>
            {p.connect ? (
              <button
                type="button"
                className="step-control primary"
                onClick={() => {
                  if (p.connect) onConnect(p.connect);
                }}
              >
                Connect {p.tool}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {ready.length ? (
        <details className="check-ready">
          <summary>{String(ready.length)} ready</summary>
          <ul>
            {ready.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="check-note">It starts by itself once {one ? "it's" : "they're"} ready.</p>
      <div className="step-controls">
        <button type="button" className="step-control" onClick={onSkip}>
          {one ? `Skip ${problems[0]?.path.at(-1) ?? "it"}` : "Skip them"}
        </button>
        <button type="button" className="step-control" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}
