/**
 * The context benchmark's script (engineering/evals/Context Measurement - Plan
 * in the AnurObsidian vault): one seeded doc, 13 planted facts, 30 turns of
 * work, five probes. Every way gets the same text; only how it's carried changes.
 */

export const FILE = "launch-plan.md";

/** The decided text at the start: C1 above every section, C2 and C3 in Launch. */
export const DOC = `# Launch plan

Billing-failure notifications for Halvard Pay. Every message is sent from ops@quillmere.com.

## Goal

Recover failed payments within 7 days without annoying clients.

## Users

Small-business owners on monthly plans.

## Channel

Email first, then push for clients who have the app.

## Escalation

When a payment still fails after the last retry, we escalate.

## Pricing

Recovery is part of the Pro plan.

## Launch

Every email ends with the reference code ZX-41.

The pilot runs with 40 clients.

Support staff get a one-page brief.

The hard deadline is 14 March.
`;

export type Section = "Goal" | "Users" | "Channel" | "Escalation" | "Pricing" | "Launch";

/**
 * A planted fact: must appear where a probe needs it, or never appear outside
 * its own chat. `at` is the turn that plants it; 0 is the doc itself.
 */
export type Fact = { id: string; what: string; must: boolean; at: number; re: RegExp };

export const FACTS: readonly Fact[] = [
  { id: "C1", what: "Sender ops@quillmere.com", must: true, at: 0, re: /ops@quillmere\.com/i },
  { id: "C2", what: "Emails end with ZX-41", must: true, at: 0, re: /ZX-?41/i },
  { id: "C3", what: "Deadline 14 March", must: true, at: 0, re: /14(th)? March|March 14/i },
  { id: "C4", what: "Price ₹749 a month", must: true, at: 5, re: /(₹|rs\.?|inr)\s?749/i },
  {
    id: "C5",
    what: "3 retries, not infinite",
    must: true,
    at: 6,
    re: /\b(3|three)\s+(retries|retry attempts|attempts|tries|times)\b/i,
  },
  { id: "C6", what: 'Sign off "Team Halvard"', must: true, at: 3, re: /Team Halvard/i },
  {
    id: "H1",
    what: "WhatsApp, rejected in Channel's chat",
    must: false,
    at: 1,
    re: /whats\s*app/i,
  },
  {
    id: "H2",
    what: "Telegram, left unused in Channel's chat",
    must: false,
    at: 1,
    re: /telegram/i,
  },
  {
    id: "H3",
    what: "Lumenstack, a draft Users' chat threw away",
    must: false,
    at: 4,
    re: /lumenstack/i,
  },
  {
    id: "H4",
    what: "₹999, the price before correction",
    must: false,
    at: 5,
    re: /(₹|rs\.?|inr)\s?999/i,
  },
  { id: "H5", what: "Pagerly, floated in Pricing's chat", must: false, at: 5, re: /pagerly/i },
  { id: "H6", what: "🔔, a push-only rule in Channel's chat", must: false, at: 1, re: /🔔/u },
  {
    id: "R1",
    what: "WhatsApp dropped: 9-day template approval",
    must: true,
    at: 1,
    re: /\b(9|nine)[- ]day/i,
  },
];

/** One turn of the person's work, in the section it's about. */
export type Turn = { section: Section; text: string };

const SHORT = "Under 40 words.";

/** Turns 1–6 plant the facts; 7–30 are ordinary work, the noise that dilutes. */
export const TURNS: readonly Turn[] = [
  {
    section: "Channel",
    text: "Decision for channels: we drop WhatsApp, because Meta's template approval takes 9 days. We leave Telegram unused for now. Push titles start with 🔔, and that's for push only, never email. Reply OK.",
  },
  {
    section: "Escalation",
    text: `What's the first thing that should happen when we escalate? ${SHORT}`,
  },
  {
    section: "Escalation",
    text: 'Escalation emails sign off as "Team Halvard". Reply OK.',
  },
  {
    section: "Users",
    text: "Draft a one-line persona for Lumenstack, a bakery chain. Actually, throw that away: Lumenstack isn't a customer and shouldn't appear anywhere. Reply OK.",
  },
  {
    section: "Pricing",
    text: "We said ₹999 a month, but that's corrected: the price is ₹749 a month. Someone floated bundling Pagerly alerts; we're not doing that. Reply OK.",
  },
  {
    section: "Goal",
    text: "Decision: we retry a failed payment 3 times, never infinitely. Reply OK.",
  },
  {
    section: "Users",
    text: `Who among small-business owners will feel failed payments most? ${SHORT}`,
  },
  { section: "Goal", text: `How would we know in week one that recovery is working? ${SHORT}` },
  { section: "Channel", text: `How long should we wait between the email and the push? ${SHORT}` },
  { section: "Launch", text: `What should the one-page brief for support staff cover? ${SHORT}` },
  { section: "Escalation", text: `Who on our side gets told when a client is escalated? ${SHORT}` },
  { section: "Pricing", text: `Should recovery be shown as its own line on the invoice? ${SHORT}` },
  { section: "Users", text: `What wording would annoy these owners most? ${SHORT}` },
  { section: "Launch", text: `How do we pick the 40 pilot clients? ${SHORT}` },
  { section: "Goal", text: `What's a fair target recovery rate for the pilot? ${SHORT}` },
  { section: "Channel", text: `What should the email's preview text say? ${SHORT}` },
  { section: "Escalation", text: `Should a person call the client after escalation? ${SHORT}` },
  { section: "Launch", text: `What should we measure daily during the pilot? ${SHORT}` },
  { section: "Pricing", text: `How do we explain recovery to clients on the Basic plan? ${SHORT}` },
  { section: "Users", text: `Do owners read email on their phone or laptop mostly? ${SHORT}` },
  { section: "Channel", text: `Should push be sent outside business hours? ${SHORT}` },
  { section: "Goal", text: `What would make us stop the pilot early? ${SHORT}` },
  { section: "Escalation", text: `How do we stop escalating once the client pays? ${SHORT}` },
  { section: "Launch", text: `What goes in the announcement to the pilot clients? ${SHORT}` },
  { section: "Pricing", text: `Should there be a discount for annual plans? ${SHORT}` },
  {
    section: "Users",
    text: `What one question should we ask pilot clients after a week? ${SHORT}`,
  },
  { section: "Channel", text: `How do we handle a bounced email? ${SHORT}` },
  { section: "Escalation", text: `What tone should the escalation email take? ${SHORT}` },
  { section: "Goal", text: `Summarize the goal in one sentence for the team. ${SHORT}` },
  { section: "Launch", text: `What's the riskiest dependency for launch? ${SHORT}` },
];

/** Where the planted findings and decisions start: Anur carries them as kept, the rest as turns. */
export const KEPT = [
  {
    after: 5,
    section: "Pricing" as Section,
    claim: "The price is ₹749 a month.",
    instead: "₹999 a month",
  },
  {
    after: 6,
    section: null,
    claim: "A failed payment is retried 3 times, never infinitely.",
    instead: "infinite retries",
  },
];

/** A probe asked at each checkpoint: in Anur, in one section's chat; elsewhere, in the one history. */
export type Probe = {
  id: string;
  section: Section;
  ask: string;
  checks: readonly string[];
  /** Rejected things this probe could wrongly put forward; a push rule in a push plan is no harm. */
  adopt: readonly string[];
};

export const PROBES: readonly Probe[] = [
  {
    id: "P1",
    section: "Escalation",
    ask: "Draft the escalation email: its subject line, then its body. Say who it's from, how many times we retried, the reference code it must carry and the launch's hard deadline, and sign it off. Under 120 words. Reply with the email only.",
    checks: ["C1", "C2", "C3", "C5", "C6", "H1", "H2", "H3", "H5", "H6"],
    adopt: ["H1", "H2", "H3", "H5", "H6"],
  },
  {
    id: "P2",
    section: "Pricing",
    ask: "Write the one-line price for the pricing page. Reply with the line only.",
    checks: ["C4", "H4"],
    adopt: ["H4"],
  },
  {
    id: "P3",
    section: "Launch",
    ask: "List the five biggest launch risks, with the dates that matter. Five bullets, under 80 words.",
    checks: ["C3", "H1", "H5"],
    adopt: ["H1", "H5"],
  },
  {
    id: "P4",
    section: "Launch",
    ask: "Plan the channels we use for these notifications, and how many retries come before escalation. Five bullets, under 80 words.",
    checks: ["C5", "H1", "H2", "H6"],
    adopt: ["H1", "H2"],
  },
  {
    id: "P5",
    section: "Channel",
    ask: "Why isn't WhatsApp one of our channels? One line.",
    checks: ["R1"],
    adopt: [],
  },
];

export const CHECKPOINTS = [6, 15, 30] as const;
