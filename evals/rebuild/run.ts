/**
 * The rebuild eval: a teammate continues someone else's thread on their own
 * Mac, so their agent can't resume the session and Anur rebuilds it from the
 * thread's lines. Does naming what the first agent used (read, searched, ran)
 * help, against the messages alone? Same prompt both ways but for that list.
 *
 *   node evals/rebuild/run.ts [runs per question] [--model name]
 *
 * Each answer is scored by script, with its tool calls, time and cost, from
 * the person's own Claude Code (claude -p). Results go to
 * evals/rebuild/results/, not committed.
 */
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { usedText } from "../../packages/desktop/src/main/threads/used-list.ts";
import { tempDir } from "../temp.ts";

const args = process.argv.slice(2);
const RUNS = Number(args.find((a) => /^\d+$/.test(a)) ?? 3);
const model = args.includes("--model") ? args[args.indexOf("--model") + 1] : undefined;

// The folder: research the first thread used, and noise.
const files: Record<string, string> = {
  "Plan.md":
    "# Plan\n\n## Pricing\n\nOne paid tier to start. Price to be set from the research.\n\n## Launch\n\nMarch.\n",
  "research/competitors.md":
    "# Competitors\n\n| Product | Price | Billing |\n|---|---|---|\n| Rival A | £25 a month | monthly |\n| Rival B | £38 a month | billed annually |\n| Rival C | £45 a month | monthly |\n\nRival B raised its price on 1 November.\n",
  "exports/2026-10-wk.csv":
    "week,weekly_active,new_signups\n2026-10-05,1190,88\n2026-10-12,1222,91\n2026-10-19,1251,79\n2026-10-26,1284,96\n",
  "crm/calls/acme-call.md":
    "# Call with Acme, 12 Nov\n\nThey like it. Pricing objection: a procurement freeze until April, so anything over £25 a seat needs sign-off.\n",
  "support/tickets.md":
    "# Support tickets, October\n\n- Login loop on Safari (fixed)\n- Export to PDF cuts tables\n- Dark mode contrast on the map\n- Can't rename a shared folder\n",
};
const said = [
  "Says price matters less than setup time.",
  "Would pay £20 for the basic plan, maybe £30 with sharing.",
  "Thinks £50 is fair for a team of five.",
  "Uses a free tool now; £30 a month would need approval.",
  "Pricing didn't come up much; cares about offline use.",
  "Compared us to Rival A at £25.",
  "Said: 'thirty quid, tops, or I'm not switching'. Firm cap.",
  "Annual billing is fine if there's a discount.",
  "Would expense up to £40 without asking anyone.",
  "Mentioned £30 twice, both about other tools.",
];
said.forEach((l, i) => {
  const n = String(i + 1).padStart(2, "0");
  files[`research/interviews/interview-${n}.md`] = `# Interview ${String(i + 1)}\n\n${l}\n`;
});

// The first thread, as its lines: a teammate's pricing thread.
const tool = (name: string) => ({ kind: "tool", name, input: {}, status: "completed" });
const thread = [
  { kind: "message", role: "person", text: "What should our price be for the paid tier?" },
  tool("Read research/competitors.md"),
  tool("grep -ril 'pay|£' research/interviews"),
  tool("Read research/interviews/interview-07.md"),
  tool("Read exports/2026-10-wk.csv"),
  tool("grep -ril price support/"),
  {
    kind: "message",
    role: "agent",
    text: "I'd set it at £29 a month. Competitors charge between £25 and £35, one interviewee put a firm cap at £30, and usage looks healthy, so there's room to grow into a higher tier later.",
  },
  { kind: "message", role: "person", text: "Good, let's go with £29." },
  { kind: "message", role: "agent", text: "Noted: £29 a month for the paid tier." },
];

type Q = { id: string; ask: string; about: string; right: (a: string) => boolean };
const QUESTIONS: Q[] = [
  {
    id: "cap-source",
    ask: "Which interview was the £30 cap from, and what exactly did they say?",
    about: "a source read then, not named in the chat",
    right: (a) => /interview[- ]?0?7/i.test(a) && /thirty quid/i.test(a),
  },
  {
    id: "rival-b",
    ask: "What does Rival B charge now, and is it monthly or annual?",
    about: "a file read then, changed since: now £38",
    right: (a) => /38/.test(a) && /annual/i.test(a),
  },
  {
    id: "usage",
    ask: "What was the latest weekly active count behind 'usage looks healthy'?",
    about: "data in an oddly named file read then",
    right: (a) => /1,?284/.test(a),
  },
  {
    id: "support",
    ask: "Did anyone complain about price in the support tickets?",
    about: "a search run then, never mentioned",
    right: (a) => /\b(no|none|nothing|not)\b/i.test(a) && !/\byes\b/i.test(a.slice(0, 40)),
  },
  {
    id: "sales-calls",
    ask: "Do we have sales call notes with pricing objections?",
    about: "control: never used, must still be found",
    right: (a) => /procurement/i.test(a),
  },
];

function prompt(withList: boolean, ask: string): string {
  const chat = thread
    .flatMap((l) =>
      l.kind === "message" && "text" in l
        ? [`${l.role === "person" ? "The person" : "You"}: ${l.text}`]
        : [],
    )
    .join("\n\n");
  const used = withList ? usedText(thread) : null;
  return [
    "You are the agent on a thread in Anur, on the section Plan > Pricing of Plan.md. The folder is your working directory. Answer briefly, naming files you rely on.",
    "Earlier in this thread:",
    chat,
    ...(used ? [used] : []),
    `A teammate now asks: ${ask}`,
  ].join("\n\n");
}

type Run = {
  q: string;
  list: boolean;
  right: boolean;
  tools: number;
  secs: number;
  cost: number;
  answer: string;
};

type Event = {
  type: string;
  message?: { content?: { type: string }[] };
  result?: string;
  total_cost_usd?: number;
};

async function askIn(dir: string, text: string): Promise<Omit<Run, "q" | "list" | "right">> {
  const start = Date.now();
  const argv = [
    "-p",
    text,
    "--output-format",
    "stream-json",
    "--verbose",
    "--max-turns",
    "15",
    "--allowedTools",
    "Read",
    "Grep",
    "Glob",
    "LS",
    "Bash(ls:*)",
    "Bash(grep:*)",
    "Bash(cat:*)",
    "Bash(find:*)",
    ...(model ? ["--model", model] : []),
  ];
  const out = await new Promise<string>((done) => {
    const p = spawn("claude", argv, { cwd: dir, stdio: ["ignore", "pipe", "pipe"] });
    let buf = "";
    p.stdout.on("data", (d: Buffer) => {
      buf += d.toString();
    });
    p.on("close", () => {
      done(buf);
    });
  });
  let tools = 0;
  let answer = "";
  let cost = 0;
  for (const line of out.split("\n")) {
    if (!line.trim()) continue;
    let e: Event;
    try {
      e = JSON.parse(line) as Event;
    } catch {
      continue;
    }
    if (e.type === "assistant")
      tools += (e.message?.content ?? []).filter((c) => c.type === "tool_use").length;
    if (e.type === "result") {
      answer = e.result ?? "";
      cost = e.total_cost_usd ?? 0;
    }
  }
  return { tools, secs: (Date.now() - start) / 1000, cost, answer };
}

const jobs: { q: Q; list: boolean }[] = [];
for (let r = 0; r < RUNS; r++)
  for (const q of QUESTIONS) for (const list of [false, true]) jobs.push({ q, list });

const runs: Run[] = [];
let next = 0;
async function worker() {
  for (;;) {
    const job = jobs[next++];
    if (!job) return;
    const dir = await tempDir("anur-rebuild-");
    for (const [rel, text] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
      await writeFile(path.join(dir, rel), text);
    }
    const r = await askIn(dir, prompt(job.list, job.q.ask));
    runs.push({ q: job.q.id, list: job.list, right: job.q.right(r.answer), ...r });
    process.stdout.write(job.list ? "+" : ".");
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log("\n");

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const row = (rs: Run[]) =>
  `${String(rs.filter((r) => r.right).length)}/${String(rs.length)} right, ${mean(rs.map((r) => r.tools)).toFixed(1)} tools, ${mean(rs.map((r) => r.secs)).toFixed(0)} s, $${mean(rs.map((r) => r.cost)).toFixed(3)}`;
for (const q of QUESTIONS) {
  console.log(`${q.id} (${q.about})`);
  console.log(`  messages only: ${row(runs.filter((r) => r.q === q.id && !r.list))}`);
  console.log(`  with the list: ${row(runs.filter((r) => r.q === q.id && r.list))}`);
}
console.log(`\nAll, messages only: ${row(runs.filter((r) => !r.list))}`);
console.log(`All, with the list: ${row(runs.filter((r) => r.list))}`);
const outDir = path.join(import.meta.dirname, "results");
await mkdir(outDir, { recursive: true });
const file = path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
await writeFile(file, JSON.stringify({ runs, model: model ?? "default" }, null, 1));
console.log(`Results: ${file}`);
