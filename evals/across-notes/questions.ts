/**
 * Questions whose answer is spread over several notes of a folder: counts,
 * totals, the latest value after an update, and lists. Written for Anur
 * (2026-12-05), not taken from any benchmark. Each folder is in folders/,
 * with a home note a thread opens on, as a person asks from it.
 */
export type Question = {
  folder: string;
  /** The note the Anur thread is on. */
  home: string;
  /** "Today", for questions about a month or "now". */
  today: string;
  kind: "count" | "total" | "latest" | "list";
  question: string;
  answer: string;
  /** The notes that hold the answer. */
  notes: string[];
};

const calls = { folder: "calls", home: "Customer calls.md", today: "2026-11-30" };
const house = { folder: "house", home: "Kitchen and bath.md", today: "2026-06-01" };
const reading = { folder: "reading", home: "Reading 2026.md", today: "2026-11-30" };
const team = { folder: "team", home: "Team weekly.md", today: "2026-11-30" };
const training = { folder: "training", home: "Training.md", today: "2026-11-30" };

export const QUESTIONS: readonly Question[] = [
  {
    ...calls,
    kind: "count",
    question: "How many customers asked us for single sign-on?",
    answer:
      "4: Acme Logistics (SAML), Brightline Dental (Google Workspace), Corvid Labs (Okta) and Gale Studios (Microsoft accounts). Delta didn't want it; Evergreen didn't ask.",
    notes: [
      "2026-09-02 Acme Logistics.md",
      "2026-09-05 Brightline Dental.md",
      "2026-09-11 Corvid Labs.md",
      "2026-10-20 Gale Studios.md",
    ],
  },
  {
    ...calls,
    kind: "total",
    question: "How much annual contract value have we signed since September, counting expansions?",
    answer:
      "$66k a year: Acme $24k, Brightline $30k after its upgrade from $18k, Fernwood $12k ($1,000 a month). Corvid's $40k proposal wasn't signed.",
    notes: [
      "2026-09-30 Acme Logistics.md",
      "2026-09-05 Brightline Dental.md",
      "2026-10-28 Brightline Dental.md",
      "2026-10-04 Fernwood Bakery.md",
    ],
  },
  {
    ...calls,
    kind: "latest",
    question: "When does Brightline's contract renew?",
    answer: "June 1, 2027 (moved from March 1, 2027).",
    notes: ["2026-09-05 Brightline Dental.md", "2026-10-28 Brightline Dental.md"],
  },
  {
    ...calls,
    kind: "list",
    question: "Which customers have cancelled or told us they're cancelling?",
    answer: "Delta Freight and Fernwood Bakery.",
    notes: ["2026-10-12 Delta Freight.md", "2026-11-14 Fernwood Bakery.md"],
  },
  {
    ...calls,
    kind: "count",
    question: "How many customer calls did Maya join?",
    answer: "4: Acme (Sept 2), Evergreen (Sept 22), Fernwood (Oct 4) and Hollis (Nov 6).",
    notes: [
      "2026-09-02 Acme Logistics.md",
      "2026-09-22 Evergreen Schools.md",
      "2026-10-04 Fernwood Bakery.md",
      "2026-11-06 Hollis Legal.md",
    ],
  },
  {
    ...house,
    kind: "total",
    question: "How much have we spent on the kitchen so far?",
    answer:
      "$11,790: cabinets $6,200, countertop $1,500 + $2,300, sink $480, brass faucet $410 (the black one, $320, was refunded), electrician $900.",
    notes: [
      "2026-03-07 Cabinets.md",
      "2026-03-21 Countertop.md",
      "2026-05-02 Countertop installed.md",
      "2026-04-02 Sink and faucet.md",
      "2026-04-16 Faucet returned.md",
      "2026-04-23 Electrician.md",
    ],
  },
  {
    ...house,
    kind: "count",
    question: "How many quotes did we get for the bathroom work?",
    answer:
      "3: Rivera Plumbing ($1,800), Northside Tile ($2,100) and Ben ($1,400). Apex didn't quote.",
    notes: ["2026-03-28 Bathroom quotes.md", "2026-04-20 Ben.md"],
  },
  {
    ...house,
    kind: "latest",
    question: "Which tile are we using for the bathroom floor?",
    answer: "White penny tile (switched from grey hexagon, which was backordered).",
    notes: ["2026-04-09 Bathroom tile.md", "2026-05-06 Tile change.md"],
  },
  {
    ...house,
    kind: "count",
    question: "How many weekends did we spend painting?",
    answer:
      "3: the hallway, the kitchen walls and the bedroom (a weekday evening on the bathroom ceiling doesn't count).",
    notes: [
      "2026-03-14 Painting the hallway.md",
      "2026-04-11 Painting the kitchen.md",
      "2026-05-17 Bedroom painted.md",
    ],
  },
  {
    ...house,
    kind: "latest",
    question: "What did we choose for the kitchen countertop?",
    answer: "Quartz.",
    notes: ["2026-03-21 Countertop.md"],
  },
  {
    ...reading,
    kind: "count",
    question: "How many books have I finished this year?",
    answer:
      "9: The Overstory, Project Hail Mary, Klara and the Sun, Piranesi, Pachinko, Educated (audiobook), Tomorrow, and Tomorrow, and Tomorrow, Station Eleven, Bewilderment.",
    notes: [
      "2026-01.md",
      "2026-02.md",
      "2026-03.md",
      "2026-05.md",
      "2026-06.md",
      "2026-07.md",
      "2026-08.md",
      "2026-10.md",
    ],
  },
  {
    ...reading,
    kind: "list",
    question: "Which author have I finished the most books by this year?",
    answer: "Richard Powers: The Overstory and Bewilderment.",
    notes: ["2026-01.md", "2026-10.md"],
  },
  {
    ...reading,
    kind: "count",
    question: "How many of the books I finished were Sam's recommendations?",
    answer:
      "3: Project Hail Mary, Piranesi and Station Eleven. Middlemarch was recommended but not finished.",
    notes: ["2026-02.md", "2026-05.md", "2026-08.md"],
  },
  {
    ...reading,
    kind: "latest",
    question: "What's my rating for Klara and the Sun?",
    answer: "4/5 (raised from 3/5 in October).",
    notes: ["2026-03.md", "2026-10.md"],
  },
  {
    ...reading,
    kind: "list",
    question: "Which books did I give up on?",
    answer: "Middlemarch and Infinite Jest.",
    notes: ["2026-02.md", "2026-05.md"],
  },
  {
    ...team,
    kind: "count",
    question: "How many incidents did we have in October?",
    answer:
      "4: payments webhook (40 min), login outage (15 min), search index (2 h), CDN (25 min).",
    notes: ["Week of 2026-10-05.md", "Week of 2026-10-12.md", "Week of 2026-10-26.md"],
  },
  {
    ...team,
    kind: "total",
    question: "How much downtime did incidents cause in October?",
    answer: "3 hours 20 minutes (40 + 15 + 120 + 25 minutes).",
    notes: ["Week of 2026-10-05.md", "Week of 2026-10-12.md", "Week of 2026-10-26.md"],
  },
  {
    ...team,
    kind: "latest",
    question: "Who owns the database migration now?",
    answer: "Arjun (it went from Tom to Lena, then to Arjun when Lena went on leave).",
    notes: ["Week of 2026-09-07.md", "Week of 2026-10-12.md", "Week of 2026-11-09.md"],
  },
  {
    ...team,
    kind: "count",
    question: "How many times did the 2.0 release date slip?",
    answer: "2: October 15 to October 29, then to November 12.",
    notes: ["Week of 2026-10-12.md", "Week of 2026-10-26.md"],
  },
  {
    ...team,
    kind: "list",
    question: "Who has joined the team since September?",
    answer: "Lena, Arjun and Sofia (intern). The designer hasn't accepted yet.",
    notes: ["Week of 2026-09-07.md", "Week of 2026-09-28.md", "Week of 2026-10-26.md"],
  },
  {
    ...training,
    kind: "total",
    question: "How many km did I run in October?",
    answer: "77.1 km: 8 + 12 + 6 + 15 + 10 + 21.1 (the half) + 5. The 5 km walk doesn't count.",
    notes: [
      "Week of 2026-09-28.md",
      "Week of 2026-10-05.md",
      "Week of 2026-10-19.md",
      "Half marathon.md",
      "Week of 2026-10-26.md",
    ],
  },
  {
    ...training,
    kind: "count",
    question: "How many of my October runs were 10 km or longer?",
    answer: "4: 12 km, 15 km, 10 km and the 21.1 km half.",
    notes: [
      "Week of 2026-09-28.md",
      "Week of 2026-10-05.md",
      "Week of 2026-10-19.md",
      "Half marathon.md",
    ],
  },
  {
    ...training,
    kind: "latest",
    question: "What's my deadlift best?",
    answer: "135 kg (140 was failed).",
    notes: ["Week of 2026-11-02.md", "Week of 2026-11-16.md"],
  },
  {
    ...training,
    kind: "count",
    question: "How many physio sessions have I been to?",
    answer: "4: Oct 13, Oct 20, Nov 3 and Nov 17 (Oct 27 was cancelled).",
    notes: [
      "Week of 2026-10-12.md",
      "Week of 2026-10-19.md",
      "Week of 2026-11-02.md",
      "Week of 2026-11-16.md",
    ],
  },
  {
    ...training,
    kind: "latest",
    question: "What was my half marathon time?",
    answer: "1:51:48 official chip time (the watch said 1:52:30).",
    notes: ["Half marathon.md"],
  },
];
