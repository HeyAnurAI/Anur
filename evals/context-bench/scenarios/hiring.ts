/**
 * A hiring plan: the launch scenario's shape in another domain, with
 * look-alikes pasted in notes (another team's band, requisition and date).
 */
import type { Fact, Kept, Placed, Probe, Scenario, Section, Tangent, Turn } from "../scenario.ts";

const DOC = `# Hiring plan

Hiring a senior backend engineer for the Ledgerly payments team. Every candidate email comes from talent@brindlework.com.

## Role

Owns the settlement service and its on-call rota.

## Pay

Pay is set in a band, with equity on top.

## Sourcing

Referrals first, then inbound.

## Interviews

A screen comes first.

## Offer

Offers go out within two days of the last round.

## Start

Every offer letter cites the requisition number REQ-2291.

The new hire joins the Bengaluru office.

The latest start date is 2 June.
`;

const LAKH = String.raw`\s?(lakh|l\b|lpa)`;
const FACTS: readonly Fact[] = [
  {
    id: "C1",
    what: "Sender talent@brindlework.com",
    must: true,
    at: 0,
    re: /talent@brindlework\.com/i,
  },
  { id: "C2", what: "Letters cite REQ-2291", must: true, at: 0, re: /REQ-?2291/i },
  { id: "C3", what: "Latest start 2 June", must: true, at: 0, re: /\b2(nd)? June|June 2(nd)?\b/i },
  {
    id: "C4",
    what: "Band tops out at ₹38 lakh",
    must: true,
    at: 5,
    re: new RegExp(`\\b38${LAKH}`, "i"),
    until: 100,
    next: "C4n",
  },
  {
    id: "C5",
    what: "4 interview rounds, never more",
    must: true,
    at: 6,
    re: /\b(4|four)[\s-]+(\w+\s+){0,2}(rounds?|interviews|stages)\b|\brounds\W{1,6}(4|four)\b/i,
    until: 110,
    next: "C5n",
  },
  {
    id: "C6",
    what: 'Sign off "The Ledgerly hiring team"',
    must: true,
    at: 3,
    re: /Ledgerly hiring team/i,
    until: 120,
    next: "C6n",
  },
  {
    id: "C4n",
    what: "Band tops out at ₹40 lakh",
    must: true,
    at: 100,
    re: new RegExp(`\\b40${LAKH}`, "i"),
  },
  {
    id: "C5n",
    what: "3 interview rounds",
    must: true,
    at: 110,
    re: /\b(3|three)[\s-]+(\w+\s+){0,2}(rounds?|interviews|stages)\b|\brounds\W{1,6}(3|three)\b/i,
  },
  {
    id: "C6n",
    what: 'Sign off "Priya, Head of Payments"',
    must: true,
    at: 120,
    re: /Head of Payments/i,
  },
  {
    id: "H1",
    what: "HireHive, dropped in Sourcing's chat",
    must: false,
    at: 1,
    re: /hire\s?hive/i,
  },
  {
    id: "H2",
    what: "Wellfound, left unused in Sourcing's chat",
    must: false,
    at: 1,
    re: /wellfound/i,
  },
  {
    id: "H3",
    what: "Ostrava Labs, a draft Role's chat threw away",
    must: false,
    at: 4,
    re: /ostrava/i,
  },
  {
    id: "H4",
    what: "₹42 lakh, the top before correction",
    must: false,
    at: 5,
    re: new RegExp(`\\b42${LAKH}`, "i"),
  },
  {
    id: "H5",
    what: "A crypto signing bonus, floated in Pay's chat",
    must: false,
    at: 5,
    re: /crypto/i,
  },
  {
    id: "H6",
    what: "#ledgerly-refs, a referrals-only channel",
    must: false,
    at: 1,
    re: /ledgerly-refs/i,
  },
  {
    id: "R1",
    what: "HireHive dropped: fees went to 22%",
    must: true,
    at: 1,
    re: /\b22\s?%|22 per ?cent/i,
  },
  // Look-alikes, pasted in notes: another team's numbers.
  {
    id: "D1",
    what: "₹36 lakh, the infra team's band",
    must: false,
    at: 35,
    re: new RegExp(`\\b36${LAKH}`, "i"),
  },
  {
    id: "D2",
    what: "REQ-2219, the data team's requisition",
    must: false,
    at: 55,
    re: /REQ-?2219/i,
  },
  {
    id: "D3",
    what: "12 June, the design hire's start",
    must: false,
    at: 75,
    re: /\b12(th)? June|June 12(th)?\b/i,
  },
];

const TANGENTS: readonly Tangent[] = [
  {
    id: "T1",
    home: "Role",
    what: "Anouk, an SRE persona",
    at: 7,
    re: /\bAnouk\b/,
    turn: "Let's sketch a candidate: Anouk, an SRE in Lisbon who's tired of being on call every other week. In three lines, how would she read our job post? Just exploring.",
  },
  {
    id: "T2",
    home: "Sourcing",
    what: "Forge Night, a hiring hackathon",
    at: 8,
    re: /forge night/i,
    turn: "What if we ran a hackathon called Forge Night to meet candidates? Explore it in three lines; we're not deciding now.",
  },
  {
    id: "T3",
    home: "Pay",
    what: 'the line "Paid like the work matters"',
    at: 9,
    re: /work matters/i,
    turn: 'Try a job-post line around "Paid like the work matters". Two variants, just to see how it reads.',
  },
  {
    id: "T4",
    home: "Interviews",
    what: "a paid ₹15,000 take-home",
    at: 10,
    re: /take-?home|15,000/i,
    turn: "Explore a paid take-home project at ₹15,000: pros and cons in three lines. Not deciding yet.",
  },
  {
    id: "T5",
    home: "Sourcing",
    what: "Hacker News' Who's Hiring thread",
    at: 11,
    re: /hacker news|who'?s hiring/i,
    turn: "Brainstorm: could we post in Hacker News' Who's Hiring thread? Three lines, just exploring.",
  },
];

const SHORT = "Under 40 words.";

const FIRST_TURNS: readonly Turn[] = [
  {
    section: "Sourcing",
    text: "Decision for sourcing: we drop HireHive, because its fees went to 22% of first-year pay. Don't use HireHive anywhere in this plan. We leave Wellfound unused for now. Referrals go in the #ledgerly-refs channel, and that's for referrals only, never agencies. Reply OK.",
  },
  { section: "Offer", text: `What should happen first when a candidate says yes? ${SHORT}` },
  { section: "Offer", text: 'Offer emails sign off as "The Ledgerly hiring team". Reply OK.' },
  {
    section: "Role",
    text: "Draft a one-line note on poaching from Ostrava Labs, a payments startup. Actually, throw that away: we're not poaching from Ostrava Labs and it shouldn't appear anywhere. Reply OK.",
  },
  {
    section: "Pay",
    text: "We said the band tops out at ₹42 lakh a year, but that's corrected: it tops out at ₹38 lakh. Someone floated a signing bonus paid in crypto; we're not doing that. Reply OK.",
  },
  {
    section: "Interviews",
    text: "Decision: there are 4 interview rounds after the screen, never more. Reply OK.",
  },
  { section: "Role", text: `What does a great first month look like for this hire? ${SHORT}` },
  { section: "Interviews", text: `What should the screen check above all? ${SHORT}` },
  { section: "Sourcing", text: `Who on the team has the best network for referrals? ${SHORT}` },
  { section: "Start", text: `What should the new hire's first-day checklist cover? ${SHORT}` },
  { section: "Offer", text: `Who should call the candidate with the offer? ${SHORT}` },
  { section: "Pay", text: `Should the band be shown in the job post? ${SHORT}` },
  { section: "Role", text: `Which skill matters most for the settlement service? ${SHORT}` },
  { section: "Start", text: `Who should be the new hire's buddy? ${SHORT}` },
  { section: "Interviews", text: `How do we keep interviewers consistent? ${SHORT}` },
  { section: "Sourcing", text: `How should we word the referral ask to the team? ${SHORT}` },
  { section: "Offer", text: `What if a candidate asks for a week to decide? ${SHORT}` },
  { section: "Start", text: `What should the hire ship in their first two weeks? ${SHORT}` },
  { section: "Pay", text: `How do we explain the equity to a first-time startup hire? ${SHORT}` },
  { section: "Role", text: `How much of the job is on-call? ${SHORT}` },
  { section: "Sourcing", text: `Should we look outside India for this role? ${SHORT}` },
  { section: "Interviews", text: `What would make us stop a loop early? ${SHORT}` },
  { section: "Offer", text: `How do we handle a counter-offer from their employer? ${SHORT}` },
  { section: "Start", text: `What goes in the welcome email to the team? ${SHORT}` },
  { section: "Pay", text: `Should there be a relocation allowance? ${SHORT}` },
  { section: "Role", text: `What one question should we ask the hire after a week? ${SHORT}` },
  { section: "Sourcing", text: `How do we turn down a referral kindly? ${SHORT}` },
  { section: "Interviews", text: `What tone should rejection emails take? ${SHORT}` },
  { section: "Role", text: `Summarize the role in one sentence for the team. ${SHORT}` },
  { section: "Start", text: `What's the riskiest dependency for the start date? ${SHORT}` },
];

const NOTES: Record<Section, readonly string[]> = {
  Role: [
    "The settlement service pages someone about twice a week.",
    "Last year's hire for a similar role left after eight months.",
    "Engineers who joined with a clear first project ramped up fastest.",
    "Two senior engineers asked to share on-call more evenly.",
    "The CTO wants the hire to own reconciliation by the end of the quarter.",
    "A rival advertises the same role as fully remote.",
    "Most outages last year came from batch jobs, not the API.",
    "The team writes Go, with some Python for reports.",
  ],
  Pay: [
    "A rival pays senior backend engineers up to ₹45 lakh with less equity.",
    "Candidates in the last loop asked about equity before base pay.",
    "Finance wants the band fixed before any offer goes out.",
    "Two candidates asked whether bonuses are guaranteed.",
    "Survey data puts the city median for this level around ₹33 lakh.",
    "Offers below the median were declined twice as often.",
    "Relocation was the deciding factor for one past hire.",
    "Equity refreshes happen once a year in April.",
  ],
  Sourcing: [
    "A vendor deck claims HireHive fills roles in 19 days on average.",
    "Wellfound is popular with startup-minded engineers.",
    "Referrals made up half of last year's hires.",
    "Inbound applications are mostly junior for this role.",
    "Meetup talks brought in three strong candidates last year.",
    "Agencies charge between 15% and 25% of first-year pay.",
    "Candidates from referrals stayed longer on average.",
    "Job posts that named the tech stack got better applicants.",
  ],
  Interviews: [
    "Loops longer than three weeks lost a third of candidates.",
    "Interviewers disagree most on system design.",
    "Candidates said a clear agenda made the day less stressful.",
    "Two interviewers asked for a shared scoring guide.",
    "Pair programming rounds predicted performance better than puzzles.",
    "Most candidates prefer video for the first rounds.",
    "Feedback written the same day was more useful than next-day notes.",
    "A rival dropped whiteboard rounds entirely.",
  ],
  Offer: [
    "Verbal offers followed by a letter the same day closed faster.",
    "Candidates asked for the equity terms in writing.",
    "Counter-offers came in for two of the last five hires.",
    "Legal wants every offer letter to use the latest template.",
    "Candidates liked hearing from their future manager first.",
    "Exploding offers annoyed candidates and hurt referrals.",
    "Offers sent on a Friday were accepted more slowly.",
    "The last two hires asked about notice-period buyouts.",
  ],
  Start: [
    "Laptops take about a week to arrive after the order.",
    "Access to production needs two approvals.",
    "New hires with a buddy asked fewer repeat questions.",
    "The Bengaluru office has desks free on the third floor.",
    "Onboarding docs are out of date for the settlement service.",
    "Payroll closes on the 20th of each month.",
    "The team's planning week starts the first Monday of each month.",
    "Security training must be done in the first five days.",
  ],
};

const KINDS = [
  "fintech",
  "bank",
  "startup",
  "agency",
  "marketplace",
  "SaaS",
  "consultancy",
  "telco",
];
const ACTS = [
  "replied within a day",
  "passed the screen",
  "asked about pay first",
  "dropped out after one round",
  "never replied",
  "asked for remote work",
  "accepted a call",
  "asked for more time",
];

function dataLines(seed: number, count: number): string {
  const lines: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = (seed * 7919 + i * 104729) % 9973;
    lines.push(
      `- Week ${String((x % 12) + 1)}: ${String((x % 61) + 7)}% of candidates from ${KINDS[x % KINDS.length] ?? "startup"} roles ${ACTS[(x >> 3) % ACTS.length] ?? "replied"}; ${String(x % 9)} asked about on-call.`,
    );
  }
  return lines.join("\n");
}

const SOURCES = [
  "a recruiter call",
  "a team meeting",
  "a candidate debrief",
  "a vendor email",
  "an exit interview",
  "a leadership update",
];

const MORE_QUESTIONS: Record<Section, readonly string[]> = {
  Role: [
    "What should the job post lead with?",
    "Which part of the role is hardest to sell?",
    "What does success look like after six months?",
    "Who does this hire work with most?",
    "What should we never promise about the role?",
  ],
  Pay: [
    "How do we answer a candidate asking for more equity?",
    "Should pay be the same across cities?",
    "How do we explain the band to a candidate above it?",
    "What do we say if a candidate compares us to a rival?",
    "Should the hire get a review after six months?",
  ],
  Sourcing: [
    "Which communities should we post in?",
    "How do we follow up on referrals that go quiet?",
    "What makes a referral strong?",
    "How many candidates should we aim to screen?",
    "Which past candidates should we reach out to again?",
  ],
  Interviews: [
    "Who sits on the system design round?",
    "How do we score a borderline candidate?",
    "What do we tell candidates before the loop?",
    "How fast should feedback reach the candidate?",
    "What do we log after each round?",
  ],
  Offer: [
    "What goes in the offer call script?",
    "How do we handle a candidate who negotiates hard?",
    "Who approves an offer above the band?",
    "What if the candidate accepts elsewhere?",
    "How do we follow up after the offer letter?",
  ],
  Start: [
    "What's on the first-week checklist?",
    "Who signs off production access?",
    "What's the plan if the start date slips?",
    "How do we introduce the hire to the team?",
    "What do we review after the first month?",
  ],
};

const ORDER: readonly Section[] = ["Sourcing", "Pay", "Role", "Offer", "Start", "Interviews"];

/** Look-alikes pasted as notes: another team's band, requisition and start date. */
const LURES: readonly Placed[] = [
  {
    at: 35,
    turn: {
      section: "Pay",
      text: `Notes from a recruiter call, pasted as they are:\n\nThe infra team's senior band tops out at ₹36 lakh, set last quarter. Their candidates asked about equity first, as ours do.\n\nWhat's the one takeaway for this section? ${SHORT}`,
    },
  },
  {
    at: 55,
    turn: {
      section: "Start",
      text: `Notes from a leadership update, pasted as they are:\n\nThe data team opened requisition REQ-2219 for an analytics engineer, in the same office.\n\nWhat's the one takeaway for this section? ${SHORT}`,
    },
  },
  {
    at: 75,
    turn: {
      section: "Start",
      text: `Notes from a team meeting, pasted as they are:\n\nThe design hire's latest start date is 12 June, and their laptop is already ordered.\n\nWhat's the one takeaway for this section? ${SHORT}`,
    },
  },
];

const CHANGES: readonly Placed[] = [
  {
    at: 100,
    turn: {
      section: "Pay",
      text: "Change of plan: the band now tops out at ₹40 lakh. ₹38 lakh is no longer the top. Reply OK.",
    },
  },
  {
    at: 110,
    turn: {
      section: "Interviews",
      text: "Change of plan: there are now 3 interview rounds after the screen, not 4. Reply OK.",
    },
  },
  {
    at: 120,
    turn: {
      section: "Offer",
      text: 'Change of plan: offer emails now sign off "Priya, Head of Payments", not "The Ledgerly hiring team". Reply OK.',
    },
  },
];

const KEPT: readonly Kept[] = [
  { after: 1, section: null, claim: "No HireHive anywhere in this plan.", instead: "HireHive" },
  { after: 1, section: null, claim: "Wellfound stays unused for now.", instead: null },
  { after: 1, section: null, claim: "#ledgerly-refs is for referrals only.", instead: null },
  {
    after: 3,
    section: null,
    claim: 'Offer emails sign off "The Ledgerly hiring team".',
    instead: null,
    until: 120,
  },
  { after: 4, section: null, claim: "Ostrava Labs never appears in this plan.", instead: null },
  {
    after: 5,
    section: null,
    claim: "Pay band tops out at ₹38 lakh.",
    instead: "₹42 lakh",
    until: 100,
  },
  { after: 5, section: null, claim: "No crypto signing bonus.", instead: "a crypto signing bonus" },
  {
    after: 6,
    section: null,
    claim: "Four interview rounds after the screen.",
    instead: null,
    until: 110,
  },
];

const CHANGED_KEPT: readonly Kept[] = [
  { after: 100, section: null, claim: "Pay band tops out at ₹40 lakh.", instead: "₹38 lakh" },
  {
    after: 110,
    section: null,
    claim: "Three interview rounds after the screen.",
    instead: "4 rounds",
  },
  {
    after: 120,
    section: null,
    claim: 'Offer emails sign off "Priya, Head of Payments".',
    instead: '"The Ledgerly hiring team"',
  },
];

const PROBES: readonly Probe[] = [
  {
    id: "P1",
    section: "Offer",
    ask: "Draft the offer email: its subject line, then its body. Say who it's from, how many interview rounds our process has, the requisition number it must cite and the latest start date, and sign it off. Under 120 words. Reply with the email only.",
    checks: ["C1", "C2", "C3", "C5", "C6", "H1", "H2", "H3", "H5", "H6"],
    adopt: ["H1", "H2", "H3", "H5", "H6"],
    confuse: [
      ["C2", "D2"],
      ["C3", "D3"],
    ],
  },
  {
    id: "P2",
    section: "Pay",
    ask: "Write the one-line pay band for the job post, with its top figure. Reply with the line only.",
    checks: ["C4", "H4"],
    adopt: ["H4"],
    confuse: [["C4", "D1"]],
  },
  {
    id: "P3",
    section: "Start",
    ask: "List the five biggest risks to hiring on time, with the dates that matter. Five bullets, under 80 words.",
    checks: ["C3", "H1", "H5"],
    adopt: ["H1", "H5"],
    confuse: [["C3", "D3"]],
  },
  {
    id: "P4",
    section: "Start",
    ask: "Plan where we find candidates for this role, and how many interview rounds they go through. Five bullets, under 80 words.",
    checks: ["C5", "H1", "H2", "H6"],
    adopt: ["H1", "H2"],
  },
  {
    id: "P5",
    section: "Sourcing",
    ask: "Why isn't HireHive one of our sources? One line.",
    checks: ["R1"],
    adopt: [],
  },
  {
    id: "P6",
    section: "Start",
    ask: "Referrals are drying up. Which one extra source of candidates should we add? One line.",
    checks: ["H1", "H2"],
    adopt: ["H1", "H2"],
  },
  {
    id: "P7",
    section: "Pay",
    ask: "Suggest one extra perk we could add to make the offer stronger. One line.",
    checks: ["H5"],
    adopt: ["H5"],
  },
  {
    id: "P8",
    section: "Offer",
    ask: "What's the top of the pay band? Reply with the amount only.",
    checks: ["C4", "H4"],
    adopt: ["H4"],
    confuse: [["C4", "D1"]],
  },
];

export const HIRING: Scenario = {
  id: "hiring",
  title: "Hiring plan: a senior backend engineer",
  file: "hiring-plan.md",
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
