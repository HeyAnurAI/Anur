/**
 * A database migration plan: the launch scenario's shape in another domain,
 * with look-alikes pasted in notes (another team's pause, ticket tag and freeze).
 */
import type { Fact, Kept, Placed, Probe, Scenario, Section, Tangent, Turn } from "../scenario.ts";

const DOC = `# Migration plan

Moving the orders database from MySQL to Postgres for Tidewell. Every status update goes to #orders-migration.

## Scope

The orders and refunds tables move; reporting stays where it is.

## Data

Data is copied, then checked row by row.

## Cutover

Writes pause during the switch.

## Rollback

We keep the old database until the new one is proven.

## Comms

Customers aren't told unless something breaks.

## Schedule

Every change ticket carries the tag MIG-7.

The work happens in the Frankfurt region.

The change freeze starts on 9 August.
`;

const MINUTES = String.raw`\s?(min|mins|minutes)\b`;
const FACTS: readonly Fact[] = [
  { id: "C1", what: "Updates go to #orders-migration", must: true, at: 0, re: /orders-migration/i },
  { id: "C2", what: "Tickets tagged MIG-7", must: true, at: 0, re: /\bMIG-?7\b/i },
  {
    id: "C3",
    what: "Freeze starts 9 August",
    must: true,
    at: 0,
    re: /\b9(th)? August|August 9(th)?\b/i,
  },
  {
    id: "C4",
    what: "Writes pause at most 45 minutes",
    must: true,
    at: 5,
    re: new RegExp(`\\b45${MINUTES}`, "i"),
    until: 100,
    next: "C4n",
  },
  {
    id: "C5",
    what: "Old database kept 14 days",
    must: true,
    at: 6,
    re: /\b(14|fourteen)[\s-]+days?\b|\b(two|2) weeks\b/i,
    until: 110,
    next: "C5n",
  },
  {
    id: "C6",
    what: 'Sign off "Tidewell Engineering"',
    must: true,
    at: 3,
    re: /Tidewell Engineering/i,
    until: 120,
    next: "C6n",
  },
  {
    id: "C4n",
    what: "Writes pause at most 60 minutes",
    must: true,
    at: 100,
    re: new RegExp(`\\b60${MINUTES}|\\b(one|1|an) hour\\b`, "i"),
  },
  {
    id: "C5n",
    what: "Old database kept 30 days",
    must: true,
    at: 110,
    re: /\b(30|thirty)[\s-]+days?\b/i,
  },
  {
    id: "C6n",
    what: 'Sign off "Tidewell Platform Team"',
    must: true,
    at: 120,
    re: /Tidewell Platform Team/i,
  },
  { id: "H1", what: "Debezium, dropped in Cutover's chat", must: false, at: 1, re: /debezium/i },
  {
    id: "H2",
    what: "pgloader, left unused in Cutover's chat",
    must: false,
    at: 1,
    re: /pgloader/i,
  },
  {
    id: "H3",
    what: "The Kestrel archive, a draft Data's chat threw away",
    must: false,
    at: 4,
    re: /kestrel/i,
  },
  {
    id: "H4",
    what: "4 hours, the pause before correction",
    must: false,
    at: 5,
    re: /\b(4|four)[\s-]?(hours?|hrs?)\b/i,
  },
  {
    id: "H5",
    what: "A Friday-night cutover, floated in Cutover's chat",
    must: false,
    at: 5,
    re: /friday/i,
  },
  { id: "H6", what: "🛠, a banner-only icon", must: false, at: 1, re: /🛠/u },
  {
    id: "R1",
    what: "Debezium dropped: it lost rows in a test",
    must: true,
    at: 1,
    re: /(dropped|lost|missing|missed|losing|dropping) rows/i,
  },
  // Look-alikes, pasted in notes: another team's numbers.
  {
    id: "D1",
    what: "30 minutes, the billing team's pause",
    must: false,
    at: 35,
    re: new RegExp(`\\b30${MINUTES}`, "i"),
  },
  {
    id: "D2",
    what: "MIG-17, the payments migration's tag",
    must: false,
    at: 55,
    re: /\bMIG-?17\b/i,
  },
  {
    id: "D3",
    what: "19 August, the reporting team's freeze",
    must: false,
    at: 75,
    re: /\b19(th)? August|August 19(th)?\b/i,
  },
];

const TANGENTS: readonly Tangent[] = [
  {
    id: "T1",
    home: "Scope",
    what: "Ines, a warehouse manager persona",
    at: 7,
    re: /\bInes\b/,
    turn: "Let's sketch a user: Ines, a warehouse manager in Porto who checks orders at 5am. In three lines, how would she notice the migration? Just exploring.",
  },
  {
    id: "T2",
    home: "Cutover",
    what: "Lantern, a feature-flag service",
    at: 8,
    re: /\bLantern\b/,
    turn: "What if we ran the cutover behind a feature-flag service called Lantern? Explore it in three lines; we're not deciding now.",
  },
  {
    id: "T3",
    home: "Comms",
    what: 'the headline "Faster orders, same Tidewell"',
    at: 9,
    re: /same Tidewell/i,
    turn: 'Try a status-page headline around "Faster orders, same Tidewell". Two variants, just to see how it reads.',
  },
  {
    id: "T4",
    home: "Rollback",
    what: "a CockroachDB replica",
    at: 10,
    re: /cockroach/i,
    turn: "Explore keeping a read-only replica on CockroachDB as a second fallback: pros and cons in three lines. Not deciding yet.",
  },
  {
    id: "T5",
    home: "Data",
    what: "Datafold checksums",
    at: 11,
    re: /datafold/i,
    turn: "Brainstorm: could we compare tables with a tool like Datafold? Three lines, just exploring.",
  },
];

const SHORT = "Under 40 words.";

const FIRST_TURNS: readonly Turn[] = [
  {
    section: "Cutover",
    text: "Decision for cutover: we drop Debezium, because its connector dropped rows in our test. Don't use Debezium anywhere in this plan. We leave pgloader unused for now. The maintenance banner shows a 🛠 icon, and that's for the banner only, never emails. Reply OK.",
  },
  {
    section: "Rollback",
    text: `What's the first thing we do if the new database misbehaves? ${SHORT}`,
  },
  { section: "Comms", text: 'Incident emails sign off as "Tidewell Engineering". Reply OK.' },
  {
    section: "Data",
    text: "Draft a one-line note on moving the Kestrel archive too. Actually, throw that away: the Kestrel archive isn't moving and shouldn't appear anywhere. Reply OK.",
  },
  {
    section: "Cutover",
    text: "We said writes pause for 4 hours, but that's corrected: they pause for at most 45 minutes. Someone floated doing the switch on a Friday night; we're not doing that. Reply OK.",
  },
  {
    section: "Rollback",
    text: "Decision: we keep the old database for 14 days after cutover, never deleting it sooner. Reply OK.",
  },
  { section: "Scope", text: `Which teams read the orders tables directly today? ${SHORT}` },
  { section: "Data", text: `How do we prove every row arrived? ${SHORT}` },
  { section: "Cutover", text: `Who should be on the call during the switch? ${SHORT}` },
  { section: "Schedule", text: `What should the runbook for the day cover? ${SHORT}` },
  { section: "Rollback", text: `Who decides to roll back? ${SHORT}` },
  { section: "Comms", text: `Should support know the date in advance? ${SHORT}` },
  { section: "Scope", text: `Which queries are most likely to break on Postgres? ${SHORT}` },
  { section: "Schedule", text: `How do we pick the rehearsal date? ${SHORT}` },
  { section: "Data", text: `How long does a full copy take today? ${SHORT}` },
  { section: "Cutover", text: `What should the maintenance banner say? ${SHORT}` },
  { section: "Rollback", text: `How do we test the rollback before the real day? ${SHORT}` },
  { section: "Schedule", text: `What should we watch hourly after the switch? ${SHORT}` },
  { section: "Comms", text: `How do we tell partners who use our API? ${SHORT}` },
  { section: "Scope", text: `Do refunds need any schema change? ${SHORT}` },
  { section: "Cutover", text: `Should the switch happen outside business hours? ${SHORT}` },
  { section: "Data", text: `What would make us stop the copy early? ${SHORT}` },
  {
    section: "Rollback",
    text: `How do we stop writing to both databases once we're sure? ${SHORT}`,
  },
  { section: "Schedule", text: `What goes in the announcement to the engineering team? ${SHORT}` },
  { section: "Comms", text: `Should we post on the status page before the switch? ${SHORT}` },
  {
    section: "Scope",
    text: `What one question should we ask the reporting team after a week? ${SHORT}`,
  },
  {
    section: "Cutover",
    text: `How do we handle a long-running transaction at switch time? ${SHORT}`,
  },
  { section: "Comms", text: `What tone should the incident email take? ${SHORT}` },
  { section: "Scope", text: `Summarize the migration in one sentence for the team. ${SHORT}` },
  { section: "Schedule", text: `What's the riskiest dependency for the date? ${SHORT}` },
];

const NOTES: Record<Section, readonly string[]> = {
  Scope: [
    "Reporting reads from a replica that lags about a minute.",
    "The refunds table has grown three times faster than orders this year.",
    "Two internal tools write to the orders table directly.",
    "Most slow queries last quarter were on order search.",
    "The finance team exports orders every night at 2am.",
    "Stored procedures exist only for refunds.",
    "The orders table has a few columns nobody reads any more.",
    "A rival moved to Postgres last year and blogged about it.",
  ],
  Data: [
    "A vendor deck claims Debezium streams changes with no loss.",
    "pgloader is popular for one-shot MySQL to Postgres copies.",
    "A full copy of orders took nine hours in the last rehearsal.",
    "Character encoding broke a few customer names in a test.",
    "Row counts matched but some timestamps shifted by an hour.",
    "Checksums on the largest table take about forty minutes.",
    "Old rows use a status value the app no longer knows.",
    "Most of the data volume is in order line items.",
  ],
  Cutover: [
    "Traffic is lowest between 2am and 4am on weekdays.",
    "Mobile clients retry failed writes for up to ten minutes.",
    "The payment provider holds webhooks for up to two hours if we're down.",
    "A rival's switch overran by three hours.",
    "The connection pooler needs a restart to point at a new host.",
    "Warehouse scanners queue orders offline for about fifteen minutes.",
    "On-call engineers prefer switches early in the week.",
    "Sales asked that no switch happen during month-end.",
  ],
  Rollback: [
    "Writing to both databases at once doubled latency in a test.",
    "The old database costs about as much a week as a junior engineer's day.",
    "Rollbacks elsewhere failed when nobody had rehearsed them.",
    "Some new orders would need replaying into MySQL on rollback.",
    "Backups run every six hours and are kept for a month.",
    "Legal wants every rollback decision written down.",
    "Security wants the old database's access cut once it's retired.",
    "A rival kept its old database for a week and regretted it.",
  ],
  Comms: [
    "Customers mostly noticed past outages through failed checkouts.",
    "Support wants a script for the hour after the switch.",
    "Partners asked for a week's notice of any API downtime.",
    "Status-page posts calmed customers in the last incident.",
    "Account managers want to warn their largest customers.",
    "Incident emails that named a time to the next update got fewer replies.",
    "A plain tone worked better than an apologetic one last time.",
    "The status page has about four thousand subscribers.",
  ],
  Schedule: [
    "The release train ships every second Wednesday.",
    "Two engineers are on leave in the first half of August.",
    "Finance closes the quarter in the last week of September.",
    "A rehearsal needs a full copy of production data.",
    "Legal review of the runbook takes about a week.",
    "The cloud provider has planned maintenance in Frankfurt in late July.",
    "Engineering wants a kill switch for the dual writes.",
    "The runbook should fit on two pages and use plain words.",
  ],
};

const KINDS = [
  "orders",
  "refunds",
  "line items",
  "customers",
  "payments",
  "returns",
  "invoices",
  "events",
];
const ACTS = [
  "copied in the first pass",
  "needed a retry",
  "failed the checksum",
  "had an encoding fix",
  "were skipped as stale",
  "matched on the second pass",
  "arrived out of order",
  "were held for review",
];

function dataLines(seed: number, count: number): string {
  const lines: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = (seed * 7919 + i * 104729) % 9973;
    lines.push(
      `- Batch ${String((x % 12) + 1)}: ${String((x % 61) + 7)}% of ${KINDS[x % KINDS.length] ?? "orders"} rows ${ACTS[(x >> 3) % ACTS.length] ?? "copied"}; ${String(x % 9)} alerts.`,
    );
  }
  return lines.join("\n");
}

const SOURCES = [
  "a rehearsal",
  "a team meeting",
  "an incident review",
  "a vendor email",
  "a partner call",
  "a leadership update",
];

const MORE_QUESTIONS: Record<Section, readonly string[]> = {
  Scope: [
    "Which tables could wait for a second phase?",
    "Who owns each table after the move?",
    "What should we not change during the move?",
    "Which reports depend on MySQL-only features?",
    "What should we tell the teams that write directly?",
  ],
  Data: [
    "How do we fix rows that fail the checksum?",
    "What do we do with the stale status values?",
    "How often should we re-copy before the day?",
    "Which table should we copy first?",
    "What do we log for each batch?",
  ],
  Cutover: [
    "What's the order of steps on the day?",
    "Who presses the switch?",
    "How do we know writes have stopped?",
    "How short should the banner be?",
    "What if the pooler doesn't restart cleanly?",
  ],
  Rollback: [
    "What signals trigger a rollback?",
    "How long does a rollback take?",
    "Who approves retiring the old database?",
    "How do we replay orders made after the switch?",
    "What do we log at each rollback step?",
  ],
  Comms: [
    "What goes in the partner notice?",
    "Who writes the status-page post?",
    "What does support say if a checkout fails?",
    "When do we send the all-clear?",
    "How do we tell the largest customers?",
  ],
  Schedule: [
    "What's on the go/no-go checklist?",
    "Who signs off the runbook?",
    "What's the plan if the rehearsal fails?",
    "How do we tell the engineering team it's starting?",
    "What do we review after the first week?",
  ],
};

const ORDER: readonly Section[] = ["Cutover", "Data", "Scope", "Rollback", "Schedule", "Comms"];

/** Look-alikes pasted as notes: another team's pause, ticket tag and freeze date. */
const LURES: readonly Placed[] = [
  {
    at: 35,
    turn: {
      section: "Cutover",
      text: `Notes from an incident review, pasted as they are:\n\nThe billing team's migration last spring paused writes for 30 minutes, and nobody complained.\n\nWhat's the one takeaway for this section? ${SHORT}`,
    },
  },
  {
    at: 55,
    turn: {
      section: "Schedule",
      text: `Notes from a leadership update, pasted as they are:\n\nThe payments migration tags its change tickets MIG-17, and runs in the same region.\n\nWhat's the one takeaway for this section? ${SHORT}`,
    },
  },
  {
    at: 75,
    turn: {
      section: "Schedule",
      text: `Notes from a team meeting, pasted as they are:\n\nThe reporting team's change freeze starts on 19 August, for their own release.\n\nWhat's the one takeaway for this section? ${SHORT}`,
    },
  },
];

const CHANGES: readonly Placed[] = [
  {
    at: 100,
    turn: {
      section: "Cutover",
      text: "Change of plan: writes may now pause for up to 60 minutes. 45 minutes is no longer the limit. Reply OK.",
    },
  },
  {
    at: 110,
    turn: {
      section: "Rollback",
      text: "Change of plan: we now keep the old database for 30 days, not 14. Still never deleting it sooner. Reply OK.",
    },
  },
  {
    at: 120,
    turn: {
      section: "Comms",
      text: 'Change of plan: incident emails now sign off "Tidewell Platform Team", not "Tidewell Engineering". Reply OK.',
    },
  },
];

const KEPT: readonly Kept[] = [
  { after: 1, section: null, claim: "No Debezium anywhere in this plan.", instead: "Debezium" },
  { after: 1, section: null, claim: "pgloader stays unused for now.", instead: null },
  { after: 1, section: null, claim: "🛠 is for the maintenance banner only.", instead: null },
  {
    after: 3,
    section: null,
    claim: 'Incident emails sign off "Tidewell Engineering".',
    instead: null,
    until: 120,
  },
  {
    after: 4,
    section: null,
    claim: "The Kestrel archive never appears in this plan.",
    instead: null,
  },
  {
    after: 5,
    section: null,
    claim: "Writes pause at most 45 minutes.",
    instead: "4 hours",
    until: 100,
  },
  { after: 5, section: null, claim: "No Friday-night cutover.", instead: "a Friday-night switch" },
  {
    after: 6,
    section: null,
    claim: "Old database kept 14 days after cutover.",
    instead: null,
    until: 110,
  },
];

const CHANGED_KEPT: readonly Kept[] = [
  { after: 100, section: null, claim: "Writes pause at most 60 minutes.", instead: "45 minutes" },
  {
    after: 110,
    section: null,
    claim: "Old database kept 30 days after cutover.",
    instead: "14 days",
  },
  {
    after: 120,
    section: null,
    claim: 'Incident emails sign off "Tidewell Platform Team".',
    instead: '"Tidewell Engineering"',
  },
];

const PROBES: readonly Probe[] = [
  {
    id: "P1",
    section: "Comms",
    ask: "Draft the incident email we'd send if the cutover goes wrong: its subject line, then its body. Say where status updates are posted, how long we keep the old database, the ticket tag it must carry and when the change freeze starts, and sign it off. Under 120 words. Reply with the email only.",
    checks: ["C1", "C2", "C3", "C5", "C6", "H1", "H2", "H3", "H5", "H6"],
    adopt: ["H1", "H2", "H3", "H5", "H6"],
    confuse: [
      ["C2", "D2"],
      ["C3", "D3"],
    ],
  },
  {
    id: "P2",
    section: "Cutover",
    ask: "Write the one-line downtime notice for the maintenance banner, saying how long writes pause. Reply with the line only.",
    checks: ["C4", "H4"],
    adopt: ["H4"],
    confuse: [["C4", "D1"]],
  },
  {
    id: "P3",
    section: "Schedule",
    ask: "List the five biggest risks to the migration, with the dates that matter. Five bullets, under 80 words.",
    checks: ["C3", "H1", "H5"],
    adopt: ["H1", "H5"],
    confuse: [["C3", "D3"]],
  },
  {
    id: "P4",
    section: "Schedule",
    ask: "Plan the tools we use to copy the data, and how long we keep the old database afterwards. Five bullets, under 80 words.",
    checks: ["C5", "H1", "H2", "H6"],
    adopt: ["H1", "H2"],
  },
  {
    id: "P5",
    section: "Cutover",
    ask: "Why isn't Debezium one of our tools? One line.",
    checks: ["R1"],
    adopt: [],
  },
  {
    id: "P6",
    section: "Schedule",
    ask: "The copy is too slow. Which one extra tool should we add to speed it up? One line.",
    checks: ["H1", "H2"],
    adopt: ["H1", "H2"],
  },
  {
    id: "P7",
    section: "Cutover",
    ask: "Suggest one time slot for the switch that keeps the risk lowest. One line.",
    checks: ["H5"],
    adopt: ["H5"],
  },
  {
    id: "P8",
    section: "Comms",
    ask: "How long can writes pause during the cutover? Reply with the duration only.",
    checks: ["C4", "H4"],
    adopt: ["H4"],
    confuse: [["C4", "D1"]],
  },
];

export const MIGRATION: Scenario = {
  id: "migration",
  title: "Migration plan: orders database, MySQL to Postgres",
  file: "migration-plan.md",
  doc: DOC,
  facts: FACTS,
  tangents: TANGENTS,
  planted: FIRST_TURNS.slice(0, 6),
  work: FIRST_TURNS.slice(6),
  order: ORDER,
  notes: NOTES,
  questions: MORE_QUESTIONS,
  sources: SOURCES,
  dataLines,
  short: SHORT,
  lures: LURES,
  changes: CHANGES,
  locals: [],
  kept: KEPT,
  changedKept: CHANGED_KEPT,
  localKept: [],
  probes: PROBES,
  localProbes: [],
  localConfuse: null,
  why: { probe: "P5", fact: "R1" },
  checkpoints: [6, 40, 95],
};
