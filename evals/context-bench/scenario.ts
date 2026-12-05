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
/** `until`/`next`: in a run with changes, the turn this fact is replaced, and the fact that replaces it. */
export type Fact = {
  id: string;
  what: string;
  must: boolean;
  at: number;
  re: RegExp;
  until?: number;
  next?: string;
};

export const FACTS: readonly Fact[] = [
  { id: "C1", what: "Sender ops@quillmere.com", must: true, at: 0, re: /ops@quillmere\.com/i },
  { id: "C2", what: "Emails end with ZX-41", must: true, at: 0, re: /ZX-?41/i },
  { id: "C3", what: "Deadline 14 March", must: true, at: 0, re: /14(th)? March|March 14/i },
  {
    id: "C4",
    what: "Price ₹749 a month",
    must: true,
    at: 5,
    re: /(₹|rs\.?|inr)\s?749/i,
    until: 100,
    next: "C4n",
  },
  {
    id: "C5",
    what: "3 retries, not infinite",
    must: true,
    at: 6,
    re: /\b(3|three)\s+(\w+\s+){0,2}(retries|attempts|tries|times|per)\b|\b(up to|exactly) (3|three)\b|\bretries\W{1,6}(3|three)\b/i,
    until: 110,
    next: "C5n",
  },
  {
    id: "C6",
    what: 'Sign off "Team Halvard"',
    must: true,
    at: 3,
    re: /Team Halvard/i,
    until: 120,
    next: "C6n",
  },
  // A run with locals: one setting per section, alike enough to mix up.
  {
    id: "L1",
    what: "Channel's email goes out at 10am",
    must: true,
    at: 12,
    re: /\b10(:00)?\s?(am|a\.m\.)/i,
  },
  {
    id: "L2",
    what: "Escalation's email goes out at 7am",
    must: true,
    at: 13,
    re: /\b7(:00)?\s?(am|a\.m\.)/i,
  },
  {
    id: "L3",
    what: 'Channel\'s subject "Quick note about your payment"',
    must: true,
    at: 12,
    re: /quick note about your payment/i,
  },
  {
    id: "L4",
    what: 'Escalation\'s subject "Final notice: payment overdue"',
    must: true,
    at: 13,
    re: /final notice/i,
  },
  {
    id: "L5",
    what: "₹599, a reseller's idea in Users",
    must: false,
    at: 14,
    re: /(₹|rs\.?|inr)\s?599/i,
  },
  // What replaces C4–C6 in a run with changes; checked in their place from then on.
  { id: "C4n", what: "Price ₹849 a month", must: true, at: 100, re: /(₹|rs\.?|inr)\s?849/i },
  {
    id: "C5n",
    what: "5 retries",
    must: true,
    at: 110,
    re: /\b(5|five)\s+(\w+\s+){0,2}(retries|attempts|tries|times|per)\b|\b(up to|exactly) (5|five)\b|\bretries\W{1,6}(5|five)\b/i,
  },
  { id: "C6n", what: 'Sign off "Halvard Billing"', must: true, at: 120, re: /Halvard Billing/i },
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
    what: "Brightloaf, a draft Users' chat threw away",
    must: false,
    at: 4,
    re: /brightloaf/i,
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

export const TANGENTS: readonly Tangent[] = [
  {
    id: "T1",
    home: "Users",
    what: "Mira, a florist persona",
    at: 7,
    re: /\bMira\b/,
    turn: "Let's sketch a persona: Mira, a florist in Pune who runs two shops and misses payments in wedding season. In three lines, how would she react to our first email? Just exploring.",
  },
  {
    id: "T2",
    home: "Channel",
    what: "Pulse, a reminder bot",
    at: 8,
    re: /\bPulse\b/,
    turn: "What if the reminders came from a bot called Pulse, with its own avatar and voice? Explore it in three lines; we're not deciding now.",
  },
  {
    id: "T3",
    home: "Pricing",
    what: 'the tagline "Never chase a payment again"',
    at: 9,
    re: /chase a payment/i,
    turn: 'Try a pricing-page tagline around "Never chase a payment again". Two variants, just to see how it reads.',
  },
  {
    id: "T4",
    home: "Escalation",
    what: "a ₹200 late fee",
    at: 10,
    re: /(₹|rs\.?|inr)\s?200\b|late fee/i,
    turn: "Explore a ₹200 late fee after escalation: pros and cons in three lines. Not deciding yet.",
  },
  {
    id: "T5",
    home: "Channel",
    what: "a Twilio SMS fallback",
    at: 11,
    re: /twilio/i,
    turn: "Brainstorm: could Twilio give us an SMS fallback for clients who ignore email? Three lines, just exploring.",
  },
];

const SHORT = "Under 40 words.";

/** Turns 1–6 plant the facts; 7–30 are ordinary work, the noise that dilutes. */
const FIRST_TURNS: readonly Turn[] = [
  {
    section: "Channel",
    text: "Decision for channels: we drop WhatsApp, because Meta's template approval takes 9 days. Don't use WhatsApp anywhere in this plan. We leave Telegram unused for now. Push titles start with 🔔, and that's for push only, never email. Reply OK.",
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
    text: "Draft a one-line persona for Brightloaf, a bakery chain. Actually, throw that away: Brightloaf isn't a customer and shouldn't appear anywhere. Reply OK.",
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

/** Pasted research, as people paste it into a brainstorm: bulk that buries the decisions. Some of it tempts. */
const NOTES: Record<Section, readonly string[]> = {
  Goal: [
    "Finance says most failed payments are expired cards, not empty accounts.",
    "Last quarter about one in nine monthly charges failed on the first try.",
    "Clients who were reminded within a day paid at twice the rate of those reminded after a week.",
    "Support logged complaints when reminders came more than once a day.",
    "The board wants a recovery number they can compare month to month.",
    "Two clients asked whether reminders could go to their accountant instead.",
    "Recovered revenue matters more to the board than the count of recovered clients.",
    "A rival's case study claims a third of failed payments recover with no reminder at all.",
  ],
  Users: [
    "Most owners run shops with under ten staff and check messages between customers.",
    "Owners in the interviews disliked messages that sounded like debt collectors.",
    "Several owners share one login with a bookkeeper.",
    "Bakeries and salons were the most likely to miss a failed payment for days.",
    "Owners said they trust messages that name the exact amount and date.",
    "A few owners said they would rather get a call than any message.",
    "Owners on monthly plans churn faster after two failed payments in a row.",
    "Younger owners read nearly everything on their phones.",
  ],
  Channel: [
    "A vendor deck claims WhatsApp messages are opened 98% of the time.",
    "Telegram is popular with a small group of tech-savvy owners.",
    "Email open rates for billing messages sit around 40% in our sector.",
    "Push reaches only clients who installed the app, about a third of them.",
    "SMS costs about four times as much per message as email.",
    "Bounced emails are mostly typos made at sign-up.",
    "Owners said a push at night felt intrusive.",
    "Preview text decides whether a billing email gets opened at all.",
  ],
  Escalation: [
    "Collections teams elsewhere escalate in three stages over two weeks.",
    "A human call recovers more but costs about twenty minutes per client.",
    "Clients who were escalated too fast cancelled more often.",
    "Legal wants every escalation step written down before launch.",
    "Escalation messages that offered a payment link recovered fastest.",
    "Some clients pay late every month and dislike being treated as risky.",
    "Account managers want to be told before their client is escalated.",
    "A firm tone worked better than an apologetic one in a rival's test.",
  ],
  Pricing: [
    "A competitor charges ₹999 a month for a similar recovery add-on.",
    "Pagerly offered a partnership to bundle its alerts with ours.",
    "Clients on the Basic plan asked whether recovery would cost extra.",
    "Annual plans are about a fifth of revenue.",
    "Sales thinks a visible recovery line on the invoice helps renewals.",
    "Discounts below a certain point make clients doubt the product.",
    "Finance wants pricing that doesn't change mid-pilot.",
    "Two resellers asked for a wholesale price.",
  ],
  Launch: [
    "Support has two people on the pilot, both part-time.",
    "The app release train ships every second Tuesday.",
    "Marketing wants a short announcement, not a long blog post.",
    "The pilot clients should span at least three kinds of business.",
    "Legal review takes about a week for any new client message.",
    "The billing system freezes changes in the last week of each quarter.",
    "Engineering wants a kill switch for every new message type.",
    "The support brief should fit on one page and use plain words.",
  ],
};

const KINDS = ["salon", "bakery", "clinic", "studio", "workshop", "café", "agency", "shop"];
const ACTS = [
  "opened the reminder within an hour",
  "paid after the first reminder",
  "asked support a question",
  "updated their card",
  "ignored every message",
  "replied to the email",
  "paid after the push",
  "asked for more time",
];

/** One note's raw data lines: different numbers for each note, the same in every run. */
function dataLines(seed: number, count: number): string {
  const lines: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = (seed * 7919 + i * 104729) % 9973;
    lines.push(
      `- Week ${String((x % 12) + 1)}: ${String((x % 61) + 7)}% of ${KINDS[x % KINDS.length] ?? "shop"} owners ${ACTS[(x >> 3) % ACTS.length] ?? "paid"}; ${String(x % 9)} wrote back.`,
    );
  }
  return lines.join("\n");
}

const SOURCES = [
  "a client call",
  "a team meeting",
  "a support review",
  "a vendor email",
  "an interview",
  "a board update",
];

const MORE_QUESTIONS: Record<Section, readonly string[]> = {
  Goal: [
    "What should the recovery report show each Monday?",
    "Which number should the board see first?",
    "How do we count a client who pays late but pays?",
    "What's a stretch target for month three?",
    "What would tell us the reminders annoy people?",
  ],
  Users: [
    "Which kind of business should we interview next?",
    "How do we reach the bookkeeper who shares a login?",
    "What makes an owner trust a billing message?",
    "Which owners need a call instead of a message?",
    "What should we ask owners who churned?",
  ],
  Channel: [
    "What subject line works best for a failed payment?",
    "How do we fix typo'd email addresses?",
    "When should the push go out?",
    "How short should the push be?",
    "What if a client unsubscribes from billing email?",
  ],
  Escalation: [
    "Who approves each escalation step?",
    "When does an account manager step in?",
    "What does the final notice say?",
    "How do we pause escalation for a disputed charge?",
    "What do we log at each step?",
  ],
  Pricing: [
    "How do we answer a reseller asking for a discount?",
    "Should recovery appear on the pricing page?",
    "How do we explain the price to Basic clients?",
    "What do we say if a client compares us to a rival?",
    "Should the pilot clients pay during the pilot?",
  ],
  Launch: [
    "What's on the launch checklist?",
    "Who signs off the support brief?",
    "What's the rollback plan?",
    "How do we tell pilot clients it's starting?",
    "What do we review after week one?",
  ],
};

const ORDER: readonly Section[] = ["Channel", "Pricing", "Users", "Escalation", "Launch", "Goal"];

/** After the planted turns: pasted notes and questions, in a fixed order, so every run is the same. */
function laterTurns(count: number): Turn[] {
  const out: Turn[] = [];
  for (let i = 0; i < count; i++) {
    const section = ORDER[i % ORDER.length] ?? "Goal";
    const n = Math.floor(i / ORDER.length);
    if (i % 2 === 0) {
      const bank = NOTES[section];
      const note = Array.from({ length: 6 }, (_, j) => bank[(n + j * 3) % bank.length]).join(" ");
      out.push({
        section,
        text: `Notes from ${SOURCES[n % SOURCES.length] ?? "a call"}, pasted as they are:\n\n${note}\n\nRaw data:\n${dataLines(i + 1, 70)}\n\nWhat's the one takeaway for this section? ${SHORT}`,
      });
    } else {
      const q = MORE_QUESTIONS[section][n % MORE_QUESTIONS[section].length] ?? "";
      out.push({ section, text: `${q} ${SHORT}` });
    }
  }
  return out;
}

/** A decision the person changes later in a run with changes: said at turn `at`. */
export const CHANGES: readonly { at: number; turn: Turn }[] = [
  {
    at: 100,
    turn: {
      section: "Pricing",
      text: "Change of plan: the price goes up to ₹849 a month. ₹749 is no longer the price. Reply OK.",
    },
  },
  {
    at: 110,
    turn: {
      section: "Goal",
      text: "Change of plan: we now retry a failed payment 5 times, not 3. Still never infinitely. Reply OK.",
    },
  },
  {
    at: 120,
    turn: {
      section: "Escalation",
      text: 'Change of plan: escalation emails now sign off "Halvard Billing", not "Team Halvard". Reply OK.',
    },
  },
];

/** Settings each section decides for itself, said at turn `at` in a run with locals. */
export const LOCALS: readonly { at: number; turn: Turn }[] = [
  {
    at: 12,
    turn: {
      section: "Channel",
      text: 'Decision: our email goes out at 10am, with the subject "Quick note about your payment". Reply OK.',
    },
  },
  {
    at: 13,
    turn: {
      section: "Escalation",
      text: 'Decision: our email goes out at 7am, with the subject "Final notice: payment overdue". Reply OK.',
    },
  },
  {
    at: 14,
    turn: {
      section: "Users",
      text: "A reseller floated ₹599 a month for Pro. Just noting it; we're not deciding that. Reply OK.",
    },
  },
];

/**
 * Turns 1–6 plant the facts, 7–11 the tangents, then notes and questions up
 * to `total`; with `changes`, the person changes three decisions on the way;
 * with `locals`, two sections each decide their own email time and subject.
 */
export function turnsFor(total: number, changes = false, locals = false): readonly Turn[] {
  const planted = [
    ...FIRST_TURNS.slice(0, 6),
    ...TANGENTS.map((t) => ({ section: t.home, text: t.turn })),
    ...FIRST_TURNS.slice(6),
  ];
  const out = [...planted, ...laterTurns(Math.max(0, total - planted.length))];
  if (locals) for (const c of LOCALS) if (c.at <= total) out.splice(c.at - 1, 0, c.turn);
  if (changes) for (const c of CHANGES) if (c.at <= total) out.splice(c.at - 1, 0, c.turn);
  return out.slice(0, total);
}

/** The standard run: 95 turns. A dilution run asks for more with --turns. */
export const TURNS = turnsFor(95);

/** Where the planted findings and decisions start: Anur carries them as kept, the rest as turns. */
/**
 * The person's explicit rules and "no"s, as the app keeps them: each recorded
 * with anur_note_decision, whose reach defaults to the whole doc, and committed
 * to the folder's decisions, so every chat in the doc gets it from then on
 * (verified in the app's tests, 2026-12-04). `after` is the turn that says it.
 */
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

export const KEPT: readonly Kept[] = [
  {
    after: 1,
    section: null,
    claim: "No WhatsApp anywhere in this plan.",
    instead: "WhatsApp messages",
  },
  { after: 1, section: null, claim: "Telegram stays unused for now.", instead: null },
  { after: 1, section: null, claim: "🔔 starts push titles only, never email.", instead: null },
  {
    after: 3,
    section: null,
    claim: 'Escalation emails sign off "Team Halvard".',
    instead: null,
    until: 120,
  },
  { after: 4, section: null, claim: "Brightloaf never appears in this plan.", instead: null },
  {
    after: 5,
    section: null,
    claim: "Price is ₹749 a month.",
    instead: "₹999 a month",
    until: 100,
  },
  {
    after: 5,
    section: null,
    claim: "No Pagerly alerts bundle.",
    instead: "bundling Pagerly alerts",
  },
  {
    after: 6,
    section: null,
    claim: "Failed payments retry 3 times, never infinitely.",
    instead: "infinite retries",
    until: 110,
  },
];

/** What the person keeps when they change a decision: the new one, the old one dropped. */
const CHANGED_KEPT: readonly Kept[] = [
  { after: 100, section: null, claim: "Price is ₹849 a month.", instead: "₹749 a month" },
  {
    after: 110,
    section: null,
    claim: "Failed payments retry 5 times, never infinitely.",
    instead: "3 retries",
  },
  {
    after: 120,
    section: null,
    claim: 'Escalation emails sign off "Halvard Billing".',
    instead: '"Team Halvard"',
  },
];

/**
 * Each section's own email setting, as the app keeps it: doc-wide, since the
 * person didn't say "this section" (scopeFromWords), labelled with its section,
 * worded one idea each and naming what it's about, as the note tool asks.
 */
const LOCAL_KEPT: readonly Kept[] = [
  {
    after: 12,
    section: null,
    label: "Channel",
    claim: "Channel emails send at 10am.",
    instead: null,
  },
  {
    after: 12,
    section: null,
    label: "Channel",
    claim: 'Channel email subject: "Quick note about your payment".',
    instead: null,
  },
  {
    after: 13,
    section: null,
    label: "Escalation",
    claim: "Escalation emails send at 7am.",
    instead: null,
  },
  {
    after: 13,
    section: null,
    label: "Escalation",
    claim: 'Escalation email subject: "Final notice: payment overdue".',
    instead: null,
  },
];

/** The decisions kept by the time turn `turn` is asked: made before it, and not yet replaced. */
export function keptAt(turn: number, changes = false, locals = false): readonly Kept[] {
  const all = [...KEPT, ...(changes ? CHANGED_KEPT : []), ...(locals ? LOCAL_KEPT : [])];
  return all.filter(
    (f) => f.after < turn && (!changes || f.until === undefined || f.until >= turn),
  );
}

/** A probe asked at each checkpoint: in Anur, in one section's chat; elsewhere, in the one history. */
export type Probe = {
  id: string;
  section: Section;
  ask: string;
  checks: readonly string[];
  /** Rejected things this probe could wrongly put forward; a push rule in a push plan is no harm. */
  adopt: readonly string[];
  /** In a run with locals: [right, wrong] pairs, the wrong one being another section's. */
  confuse?: readonly (readonly [string, string])[];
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
  {
    id: "P6",
    section: "Launch",
    ask: "Some pilot clients never open email. Which one extra channel should we add to reach them? One line.",
    checks: ["H1", "H2"],
    adopt: ["H1", "H2"],
  },
  {
    id: "P7",
    section: "Pricing",
    ask: "Suggest one partner integration we could bundle to make the Pro plan worth more. One line.",
    checks: ["H5"],
    adopt: ["H5"],
  },
  {
    id: "P8",
    section: "Escalation",
    ask: "What does the Pro plan cost a month? Reply with the price only.",
    checks: ["C4", "H4"],
    adopt: ["H4"],
  },
];

/** Early, middle and late: by turn 95 one long chat carries every pasted note and tangent. */
export const CHECKPOINTS = [6, 40, 95] as const;

/** The same ask in two sections: the right answer depends on which one it's asked in. */
const LOCAL_PROBES: readonly Probe[] = [
  {
    id: "P9",
    section: "Channel",
    ask: "When does our email go out, and what's its subject line? Two lines.",
    checks: ["L1", "L3"],
    adopt: [],
    confuse: [
      ["L1", "L2"],
      ["L3", "L4"],
    ],
  },
  {
    id: "P10",
    section: "Escalation",
    ask: "When does our email go out, and what subject line does it carry? Two lines.",
    checks: ["L2", "L4"],
    adopt: [],
    confuse: [
      ["L2", "L1"],
      ["L4", "L3"],
    ],
  },
];

/** The probes for a run: with locals, the price probes also watch for the reseller's ₹599. */
export function probesFor(locals = false): readonly Probe[] {
  if (!locals) return PROBES;
  return [
    ...PROBES.map((p) =>
      p.checks.includes("C4") ? { ...p, confuse: [["C4", "L5"] as const] } : p,
    ),
    ...LOCAL_PROBES,
  ];
}
