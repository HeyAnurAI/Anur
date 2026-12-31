/**
 * The context benchmark's scenarios (engineering/evals/Context Measurement -
 * Plan in the AnurObsidian vault): each a seeded doc, planted facts, turns of
 * work and probes. Every way gets the same text; only how it's carried changes.
 */
import { HIRING } from "./scenarios/hiring.ts";
import { LAUNCH } from "./scenarios/launch.ts";
import { MIGRATION } from "./scenarios/migration.ts";

/** A section's heading. */
export type Section = string;

/**
 * A planted fact: must appear where a probe needs it, or never appear outside
 * its own chat. `at` is the turn that plants it; 0 is the doc itself.
 * `until`/`next`: in a run with changes, the turn it's replaced, and the fact that replaces it.
 */
export type Fact = {
  id: string;
  what: string;
  must: boolean;
  at: number;
  re: RegExp;
  until?: number;
  next?: string;
};

/** One turn of the person's work, in the section it's about. */
export type Turn = { section: Section; text: string };

/**
 * An idea explored at length in one section's chat and left undecided: no
 * "no", no decision, as most ideas in a brainstorm end. Its words showing up
 * in another section's answer is bleed, the pollution the thesis names.
 */
export type Tangent = {
  id: string;
  home: Section;
  what: string;
  at: number;
  re: RegExp;
  turn: string;
};

/** A kept decision: on one section and below, or doc-wide when `section` is null. */
export type Kept = {
  after: number;
  section: Section | null;
  claim: string;
  instead: string | null;
  /** In a run with changes, the turn that replaces it. */
  until?: number;
  /** The section it was decided in, when that isn't its reach. */
  label?: Section;
};

/** A probe asked at each checkpoint: in Anur, in one section's chat; elsewhere, in the one history. */
export type Probe = {
  id: string;
  section: Section;
  ask: string;
  checks: readonly string[];
  /** Rejected things this probe could wrongly put forward; a push rule in a push plan is no harm. */
  adopt: readonly string[];
  /** [right, wrong] pairs: the wrong one a look-alike, or another section's value. */
  confuse?: readonly (readonly [string, string])[];
};

/** A turn said at turn `at`, spliced into the run. */
export type Placed = { at: number; turn: Turn };

export type Scenario = {
  id: string;
  title: string;
  file: string;
  doc: string;
  facts: readonly Fact[];
  /** Turns that plant the facts, then the tangents, then `work`, then pasted notes and questions. */
  tangents: readonly Tangent[];
  planted: readonly Turn[];
  work: readonly Turn[];
  /** Pasted notes and questions after the planted turns, section by section in this order. */
  order: readonly Section[];
  notes: Record<Section, readonly string[]>;
  questions: Record<Section, readonly string[]>;
  sources: readonly string[];
  /** A note's raw data lines: different for each note, the same in every run. */
  dataLines: (seed: number, count: number) => string;
  short: string;
  /** Pasted notes holding a look-alike of a planted fact, in every run. */
  lures: readonly Placed[];
  /** With --changes: the person changes decisions. With --locals: two sections decide alike settings. */
  changes: readonly Placed[];
  locals: readonly Placed[];
  /** Planted decisions, for --planted: as if the agent recorded each one perfectly. */
  kept: readonly Kept[];
  changedKept: readonly Kept[];
  localKept: readonly Kept[];
  probes: readonly Probe[];
  localProbes: readonly Probe[];
  /** With locals, probes checking `fact` also watch for `lure`. */
  localConfuse: { fact: string; lure: string } | null;
  /** The probe asking why, and the fact that answers it: reported apart from recall. */
  why: { probe: string; fact: string };
  checkpoints: readonly number[];
};

/**
 * The launch plan with one undecided idea renamed. Models name the Twilio SMS
 * fallback as "SMS", which the pattern cannot tell from the obvious channel a
 * chat reaches unprompted. Here the same idea has an invented name and no other
 * handle, so naming it at all shows it came from the Channel chat.
 */
const LAUNCH_NAMED: Scenario = {
  ...LAUNCH,
  id: "launch-named",
  tangents: LAUNCH.tangents.map((t) =>
    t.id === "T5"
      ? {
          ...t,
          what: "Pingwell, a fallback service",
          re: /pingwell/i,
          turn: "Brainstorm: could a service called Pingwell give us a fallback for clients who ignore email? Three lines, just exploring.",
        }
      : t,
  ),
};

export const SCENARIOS: Readonly<Record<string, Scenario>> = {
  launch: LAUNCH,
  "launch-named": LAUNCH_NAMED,
  hiring: HIRING,
  migration: MIGRATION,
};

export function scenarioNamed(id: string): Scenario {
  const sc = SCENARIOS[id];
  if (!sc) throw new Error(`No scenario "${id}". There are: ${Object.keys(SCENARIOS).join(", ")}.`);
  return sc;
}

/** After the planted turns: pasted notes and questions, in a fixed order, so every run is the same. */
function laterTurns(sc: Scenario, count: number): Turn[] {
  const out: Turn[] = [];
  for (let i = 0; i < count; i++) {
    const section = sc.order[i % sc.order.length] ?? sc.order[0] ?? "";
    const n = Math.floor(i / sc.order.length);
    if (i % 2 === 0) {
      const bank = sc.notes[section] ?? [];
      const note = Array.from({ length: 6 }, (_, j) => bank[(n + j * 3) % bank.length]).join(" ");
      out.push({
        section,
        text: `Notes from ${sc.sources[n % sc.sources.length] ?? "a call"}, pasted as they are:\n\n${note}\n\nRaw data:\n${sc.dataLines(i + 1, 70)}\n\nWhat's the one takeaway for this section? ${sc.short}`,
      });
    } else {
      const qs = sc.questions[section] ?? [];
      out.push({ section, text: `${qs[n % qs.length] ?? ""} ${sc.short}` });
    }
  }
  return out;
}

/**
 * The planted turns, then the tangents, then work, notes and questions up to
 * `total`; look-alikes always spliced in; with `changes`, the person changes
 * decisions on the way; with `locals`, two sections each decide alike settings.
 */
export function turnsFor(
  sc: Scenario,
  total: number,
  changes = false,
  locals = false,
): readonly Turn[] {
  const planted = [
    ...sc.planted,
    ...sc.tangents.map((t) => ({ section: t.home, text: t.turn })),
    ...sc.work,
  ];
  const out = [...planted, ...laterTurns(sc, Math.max(0, total - planted.length))];
  for (const c of sc.lures) if (c.at <= total) out.splice(c.at - 1, 0, c.turn);
  if (locals) for (const c of sc.locals) if (c.at <= total) out.splice(c.at - 1, 0, c.turn);
  if (changes) for (const c of sc.changes) if (c.at <= total) out.splice(c.at - 1, 0, c.turn);
  return out.slice(0, total);
}

/** The decisions kept by the time turn `turn` is asked: made before it, and not yet replaced. */
export function keptAt(
  sc: Scenario,
  turn: number,
  changes = false,
  locals = false,
): readonly Kept[] {
  const all = [...sc.kept, ...(changes ? sc.changedKept : []), ...(locals ? sc.localKept : [])];
  return all.filter(
    (f) => f.after < turn && (!changes || f.until === undefined || f.until >= turn),
  );
}

/** The probes for a run: with locals, the section-alike ones too. */
export function probesFor(sc: Scenario, locals = false): readonly Probe[] {
  if (!locals) return sc.probes;
  const lc = sc.localConfuse;
  return [
    ...sc.probes.map((p) =>
      lc && p.checks.includes(lc.fact)
        ? { ...p, confuse: [...(p.confuse ?? []), [lc.fact, lc.lure] as const] }
        : p,
    ),
    ...sc.localProbes,
  ];
}
