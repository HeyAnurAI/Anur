/**
 * Cards a thread shows in Think: a check of the section, a finding, a decision, a plan.
 */
import { useState } from "react";
import { anur } from "../bridge.ts";
import { Markdown } from "./Markdown.tsx";
import { PrivateMark } from "./PrivateMark.tsx";
import { countOf, type Prompt } from "./think-parts.tsx";
import type { CheckState } from "../layout/check-state.ts";

export const VERDICT: Record<"holds" | "wrong" | "unsupported" | "missing", string> = {
  holds: "Holds",
  wrong: "Wrong",
  unsupported: "Unsupported",
  missing: "Missing",
};

/** A check's report: each claim with what it was tested against. */
export function CheckCard({
  claims,
  corrected,
  state,
  onKeep,
  section = null,
}: {
  /** The box it checked, by name, to say where its fix waits. */
  section?: string | null;
  /** Where it stands now (31.9): which problems are settled, and where its fix is. */
  state: CheckState | null;
  /** Keep what a wrong or missing claim's source says as a finding (16.2). */
  onKeep: ((claim: string, source: string | null) => void) | null;
  claims: {
    claim: string;
    verdict: keyof typeof VERDICT;
    source: string;
    note: string;
    about?: "fact" | "wording" | undefined;
  }[];
  corrected: boolean;
}) {
  const [kept, setKept] = useState<Set<number>>(new Set());
  // What needs a look first, in this order; what holds folds away.
  const order = ["wrong", "missing", "unsupported"] as const;
  const problems = order.flatMap((v) => claims.filter((c) => c.verdict === v));
  const fine = claims.filter((c) => c.verdict === "holds");
  const said = order
    .map((v) => [v, claims.filter((c) => c.verdict === v).length] as const)
    .filter(([, n]) => n > 0)
    .map(
      ([v, n]) =>
        `${String(n)} ${n === 1 ? "is" : "are"} ${v === "unsupported" ? "unsupported" : v}`,
    );
  const fixed = (c: (typeof claims)[number]) =>
    state?.problems.some((p) => p.fixed && p.claim.claim === c.claim) ?? false;
  const open = state ? state.open : problems.filter((c) => c.verdict !== "unsupported").length;
  const row = (c: (typeof claims)[number], i: number) => (
    <li key={i} className={`think-claim ${c.verdict}${fixed(c) ? " fixed" : ""}`}>
      <div className="think-claim-line">
        <span className="think-verdict">{fixed(c) ? "Fixed" : VERDICT[c.verdict]}</span>
        <span>{c.claim}</span>
      </div>
      <div className="quiet think-claim-note">
        {c.note}{" "}
        <span className="think-source" title={c.source}>
          source
        </span>
        {/* Only a fact is worth carrying to new threads, not a typo (17.3). */}
        {onKeep && (c.verdict === "wrong" || c.verdict === "missing") && c.about !== "wording" ? (
          kept.has(claims.indexOf(c)) ? (
            <span className="think-kept"> · kept as a finding</span>
          ) : (
            <>
              {" · "}
              <button
                type="button"
                className="think-link"
                title="New chats on this box will know it, with its source"
                onClick={() => {
                  onKeep(c.note, c.source || null);
                  setKept((k) => new Set(k).add(claims.indexOf(c)));
                }}
              >
                Keep as a finding
              </button>
            </>
          )
        ) : null}
      </div>
    </li>
  );
  return (
    <div className="think-check" role="group" aria-label="Check">
      <p className="think-check-head">
        <strong>
          {problems.length === 0
            ? `All ${countOf(claims.length, "claim")} hold`
            : `Of ${countOf(claims.length, "claim")}, ${said.join(", ")}${
                state && state.problems.length > 0 && open === 0 ? ": all fixed" : ""
              }`}
        </strong>
      </p>
      {problems.length > 0 ? <ul>{problems.map(row)}</ul> : null}
      {fine.length > 0 && problems.length > 0 ? (
        <details className="think-check-fine">
          <summary className="quiet">{countOf(fine.length, "claim")} hold</summary>
          <ul>{fine.map(row)}</ul>
        </details>
      ) : null}
      {/* Where its fix is, as it is now: in the doc, taken back, or waiting to be used. */}
      {corrected && state?.fix === "applied" ? (
        <p className="quiet think-check-fix">
          {open === 0 ? "Fixed in the doc. Undo below takes it back." : "The fix is in the doc."}
        </p>
      ) : state && state.problems.length > 0 && open === 0 ? (
        <p className="quiet think-check-fix">Fixed in the doc.</p>
      ) : corrected && state?.fix === "undone" ? (
        <p className="quiet think-check-fix">The fix was taken back.</p>
      ) : corrected && open > 0 ? (
        // Faint on the map, one line a change (31.9): kept or dropped there, or all at once below.
        <p className="quiet think-check-fix">
          The fix waits on the map{section ? `, under ${section}` : ""}: Keep or Drop each change
          there, or use it all below.
        </p>
      ) : null}
    </div>
  );
}

/**
 * A finding the agent proposed (16.1): keep it, reworded if needed, or drop
 * it. Kept, it reaches every new thread on this section, with its source.
 */
export function FindingCard({
  item: given,
  thread,
  writable,
}: {
  item: {
    id: string;
    claim: string;
    source: string | null;
    status: "proposed" | "kept" | "dropped";
    scope?: Scope | undefined;
    by?: "person" | undefined;
    quote?: string | null | undefined;
    instead?: string | null | undefined;
    until?: string | null | undefined;
    who?: string | null | undefined;
    auto?: boolean | undefined;
  };
  thread: string;
  writable: boolean;
}) {
  // Kept or dropped shows at once; the thread's own record follows.
  const [decided, setDecided] = useState<{
    /** What it was when decided: a later change from elsewhere wins over this. */
    from: "proposed" | "kept" | "dropped";
    status: "kept" | "dropped";
    claim: string | null;
  } | null>(null);
  const item =
    decided && given.status === decided.from
      ? { ...given, status: decided.status, claim: decided.claim ?? given.claim }
      : given;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.claim);
  const decide = (status: "kept" | "dropped", claim: string | null = null, scope?: Scope) => {
    setEditing(false);
    setDecided({ from: given.status, status, claim });
    void anur.call("finding:decide", {
      thread,
      id: item.id,
      status,
      claim,
      ...(scope ? { scope } : {}),
    });
  };
  if (item.by === "person") return <DecisionCard item={item} writable={writable} decide={decide} />;
  if (item.status !== "proposed")
    return (
      <div className={`think-finding quiet-finding ${item.status}`} role="status">
        {/* Kept says what keeping does, and can be taken back (feedback 2026-11-20 #21). */}
        <span className="think-finding-label">
          {item.status === "kept" ? "Kept · new chats follow it" : "Not kept"}
        </span>{" "}
        <span title={item.source ? `From ${item.source}` : undefined}>{item.claim}</span>
        {writable && item.status === "kept" ? (
          <div className="think-offer-actions quiet-finding-actions">
            <button
              type="button"
              className="think-more"
              title="New chats stop following it"
              onClick={() => {
                decide("dropped");
              }}
            >
              Undo
            </button>
          </div>
        ) : null}
      </div>
    );
  // One quiet line; Keep, Edit and Drop float above it on hover. Left alone, it isn't kept.
  return (
    <div
      className={`think-finding quiet-finding proposed${editing ? " editing" : ""}`}
      role="group"
      aria-label="Finding"
    >
      <span className="think-finding-label">Finding</span>
      {editing ? (
        <textarea
          autoComplete="off"
          className="think-input think-finding-edit"
          value={text}
          rows={2}
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
      ) : (
        <span title={item.source ? `From ${item.source}` : undefined}>{item.claim}</span>
      )}
      {writable ? (
        <div className="think-offer-actions quiet-finding-actions">
          <button
            type="button"
            className={editing ? "think-button primary" : "think-more"}
            title="New chats on this box will know it"
            onClick={() => {
              decide("kept", editing && text.trim() !== item.claim ? text : null);
            }}
          >
            Keep
          </button>
          {editing ? null : (
            <button
              type="button"
              className="think-more"
              onClick={() => {
                setEditing(true);
              }}
            >
              Edit
            </button>
          )}
          <button
            type="button"
            className="think-more"
            onClick={() => {
              decide("dropped");
            }}
          >
            Drop
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** How far a decision reaches (18.3): set from the person's words, never picked here. */
export type Scope = "section" | "doc" | "folder" | "everywhere";

/**
 * A decision a person made, in their words. Settled by itself, it's one
 * quiet line with Undo; when the agent was unsure, or the words were a
 * question, it asks once: keep it for later work, or just this once.
 */
export function DecisionCard({
  item,
  writable,
  decide,
}: {
  item: {
    claim: string;
    status: "proposed" | "kept" | "dropped";
    scope?: Scope | undefined;
    quote?: string | null | undefined;
    instead?: string | null | undefined;
    until?: string | null | undefined;
    who?: string | null | undefined;
    auto?: boolean | undefined;
    /** How its person's agent works: their own rule, not the team's decision. */
    personal?: boolean | undefined;
    /** Said in a private chat: kept where only this person sees it. */
    private?: boolean | undefined;
  };
  writable: boolean;
  decide: (status: "kept" | "dropped", claim?: string | null, scope?: Scope) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.claim);
  const said = item.who ? `${item.who}: ` : "";
  // Their words and what it replaces sit in the tooltip; "until" stays in the line, as it changes what holds.
  const tip =
    [
      item.quote ? `${said}“${item.quote}”` : null,
      item.instead ? `Instead of ${item.instead}` : null,
    ]
      .filter(Boolean)
      .join("\n") || undefined;
  const extra = [item.until ? `until ${item.until}` : null].filter(Boolean);
  if (item.status !== "proposed")
    return (
      <div
        className={`think-decided${item.status === "dropped" ? " undone" : ""}`}
        role="status"
        title={tip}
      >
        <span className="think-decided-mark" aria-hidden="true">
          {item.status === "dropped" ? "·" : "✓"}
        </span>
        <span>
          {/* Kept in `.anur/personal/`: a private chat's, or this person's own rule (a teammate's shows no lock). */}
          {item.status === "kept" && (item.private || (item.personal && !item.who)) ? (
            <PrivateMark />
          ) : null}
          {item.status === "dropped"
            ? "Not kept: "
            : item.personal
              ? `${item.who ? `${item.who}’s` : "Your"} rule for ${item.who ? "their" : "your"} agent: `
              : "Decided: "}
          {item.claim}
          {extra.length ? <span className="quiet"> ({extra.join(", ")})</span> : null}
          {item.who && !item.personal ? <span className="quiet"> · {item.who}</span> : null}
        </span>
        {writable && item.status === "kept" ? (
          <button
            type="button"
            className="think-more think-decided-undo"
            title="It won't reach new chats"
            onClick={() => {
              decide("dropped");
            }}
          >
            Undo
          </button>
        ) : null}
      </div>
    );
  // Asked (hedged words, or the agent unsure): one line, Keep and Just this once always there,
  // Edit on hover. Nothing reaches later chats until a click (Harshit, 2026-12-12; mock A).
  const keep = () => {
    setEditing(false);
    const reworded = editing && text.trim() && text.trim() !== item.claim ? text.trim() : null;
    decide("kept", reworded, item.scope);
  };
  const once = () => {
    setEditing(false);
    decide("dropped");
  };
  return (
    <div
      className={`think-ask-decision${editing ? " editing" : ""}`}
      role="group"
      aria-label="Decision"
    >
      <span className="think-ask-decision-label">Keep it?</span>
      {editing ? (
        <textarea
          autoComplete="off"
          className="think-input think-finding-edit"
          value={text}
          rows={2}
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
      ) : (
        <span className="think-ask-decision-claim" title={tip}>
          {item.claim}
          {extra.length ? <span className="quiet"> ({extra.join(", ")})</span> : null}
        </span>
      )}
      {writable ? (
        <span className="think-ask-decision-actions">
          {editing ? null : (
            <button
              type="button"
              className="think-more quiet think-ask-decision-edit"
              onClick={() => {
                setEditing(true);
              }}
            >
              Edit
            </button>
          )}
          <button
            type="button"
            className={editing ? "think-button primary" : "think-more think-ask-decision-keep"}
            title="New chats where it applies will follow it"
            onClick={keep}
          >
            Keep
          </button>
          <button type="button" className="think-more quiet" onClick={once}>
            Just this once
          </button>
        </span>
      ) : null}
    </div>
  );
}

/** The plan an agent wants approved before it acts. */
export function PlanCard({
  plan,
  build,
  options,
  onPick,
}: {
  plan: string;
  build: boolean;
  options: Prompt["options"];
  onPick: (o: Prompt["options"][number]) => void;
}) {
  const allow =
    options.find((o) => o.kind === "allow_once") ?? options.find((o) => o.kind.startsWith("allow"));
  const reject = options.find((o) => o.kind.startsWith("reject"));
  return (
    <div className="think-plan" role="group" aria-label="Plan">
      <p className="think-plan-head">
        <strong>{build ? "The plan, before it builds" : "The plan, before it acts"}</strong>
        <span className="quiet"> · nothing has changed yet</span>
      </p>
      <div className="think-plan-text">
        <Markdown text={plan} />
      </div>
      <div className="think-ask-options">
        {allow ? (
          <button
            type="button"
            className="think-button primary"
            onClick={() => {
              onPick(allow);
            }}
          >
            {build ? "Approve and build" : "Approve and run"}
          </button>
        ) : null}
        {reject ? (
          <button
            type="button"
            className="think-more"
            onClick={() => {
              onPick(reject);
            }}
          >
            Keep planning
          </button>
        ) : null}
      </div>
    </div>
  );
}
