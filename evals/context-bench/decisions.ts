/**
 * Decisions as the app keeps them (threads.ts noteDecisionTool and
 * findingsFor), for the benchmark's Anur chats: only what the agent records
 * with anur_note_decision reaches other chats, and only once it settles by
 * itself. No person clicks Keep here, so one left waiting never reaches.
 */
import {
  decisionNamed,
  decisionWordingProblem,
  scopeFromWords,
  settleRule,
} from "../../packages/core/src/index.ts";
import {
  markDisputes,
  type KeptFinding,
} from "../../packages/desktop/src/main/threads/findings.ts";

type Scope = "section" | "doc" | "folder" | "everywhere";
export type Recorded = {
  id: string;
  /** The section whose chat recorded it, and the turn it was recorded at. */
  section: string;
  turn: number;
  claim: string;
  quote: string;
  instead: string | null;
  until: string | null;
  scope: Scope;
  concerns?: "work";
  against: string | null;
  settled: boolean;
  /** The turn a newer decision of the person's replaced it at. */
  replacedAt?: number;
};

/** A section's path from the doc's root, by heading. */
export type Paths = ReadonlyMap<string, readonly string[]>;

export class Decisions {
  readonly all: Recorded[] = [];
  private readonly paths: Paths;
  constructor(paths: Paths) {
    this.paths = paths;
  }

  /** Kept decisions a chat on `section` carries at `turn`: those settled before it, nearest first. */
  keptFor(section: string, turn: number): KeptFinding[] {
    const path = this.paths.get(section) ?? [section];
    const out: KeptFinding[] = [];
    for (const d of this.all) {
      if (!d.settled || d.turn >= turn) continue;
      if (d.replacedAt !== undefined && d.replacedAt < turn) continue;
      const onPath = path.includes(d.section);
      if (!onPath && d.scope === "section") continue;
      out.push({
        id: d.id,
        thread: d.section,
        claim: d.claim,
        source: null,
        section: d.section,
        at: String(d.turn).padStart(6, "0"),
        by: "person",
        quote: d.quote,
        who: "Harshit",
        mine: false,
        instead: d.instead,
        until: d.until,
        ...(d.concerns ? { concerns: d.concerns } : {}),
        reach: !onPath ? 2 : d.section === section ? 0 : 1,
        lapsed: null,
        against: d.against,
      });
    }
    return markDisputes(out).sort((a, b) => a.reach - b.reach || a.at.localeCompare(b.at));
  }

  /** anur_note_decision, answered as the app answers it. */
  note(
    chat: { section: string; turn: number; said: readonly string[] },
    args: unknown,
  ): { text: string } | { error: string } {
    const a = (args ?? {}) as Record<string, unknown>;
    const str = (v: unknown, n: number) =>
      typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null;
    const quote = str(a.quote, 600);
    const decision = str(a.decision, 400);
    if (!quote || !decision) return { error: "Give the person's exact words and the decision." };
    const confidence = typeof a.confidence === "number" ? a.confidence : 0;
    const said = chat.said.map((text, i) => ({ id: String(i), text }));
    const rule = settleRule(quote, confidence, said);
    if (rule.kind === "refuse") return { error: rule.reason };
    const wording = decisionWordingProblem(decision);
    if (wording) return { error: wording };
    const asked = ["section", "doc", "folder", "everywhere"].includes(a.scope as string)
      ? (a.scope as Scope)
      : undefined;
    const scope = scopeFromWords(quote, asked, a.concerns === "work" ? "work" : undefined);
    const againstWords = str(a.against, 600);
    const against = againstWords
      ? decisionNamed(
          againstWords,
          this.keptFor(chat.section, chat.turn + 1).map((f) => ({ id: f.id, claim: f.claim })),
        )
      : null;
    if (againstWords && !against)
      return {
        error: `No decision listed under "Decided on this section" reads "${againstWords}" alone. Give its words as listed there.`,
      };
    // One person makes every decision here, so naming one of theirs changes it (threads.ts): the new one replaces it once it settles.
    const replaces =
      against && rule.kind === "settle" ? this.all.find((d) => d.id === against) : undefined;
    if (replaces) replaces.replacedAt = chat.turn;
    this.all.push({
      id: `d${String(this.all.length + 1)}`,
      section: chat.section,
      turn: chat.turn,
      claim: decision,
      quote,
      instead: str(a.instead, 300),
      until: str(a.until, 200),
      scope,
      ...(a.concerns === "work" ? { concerns: "work" as const } : {}),
      against: replaces ? null : against,
      settled: rule.kind === "settle",
    });
    return {
      text: replaces
        ? "Recorded as decided, in place of the decision you named: it was the person's own, and they changed it. It reaches every new thread on this section."
        : against
          ? "Recorded. It disagrees with the decision you named, so neither holds: both show to the person, who picks one. Until then, tell them both stand and don't rely on either."
          : rule.kind === "settle"
            ? "Recorded as decided, shown to the person with Undo. It reaches every new thread on this section."
            : rule.why === "question"
              ? "Their words read as a question, so it's shown to them to keep; nothing settles until they do."
              : "Shown to the person to keep; nothing settles until they do.",
    };
  }
}
