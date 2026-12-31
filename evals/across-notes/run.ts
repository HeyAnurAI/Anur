/**
 * Answers spread across notes: each question in questions.ts asked two ways,
 * on a copy of its folder.
 *
 *   node evals/across-notes/run.ts [--ways claude-code,anur] [--ids 0,3]
 *     [--model claude-haiku-5-5] [--judge claude-sonnet-5-5] [--jobs 3] [--repeat 1]
 *
 * claude-code: Claude Code alone in the folder, with the thinking chat's
 * tools (Read, Grep, Glob...), asked the question.
 * anur: a thread on the folder's home note, as the app starts one: the
 * note's bundle, the same tools, and Anur's search (words and meaning) and
 * read tools, answered as the app answers them.
 * A judge (Sonnet) checks each answer against the expected one, in a chat
 * apart from the person's own setup. Both models are asked for by full name
 * (../models.ts). Every run spends the person's own Claude Code tokens.
 */
import { execFileSync } from "node:child_process";
import { appendFile, cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  buildBundle,
  buildSectionTree,
  MEANING_MAX,
  notesNearest,
  sectionKey,
} from "../../packages/core/src/index.ts";
import { THINKING_TOOLS } from "../../packages/desktop/src/agent/thinking-tools.ts";
import { ensureMeaningModel } from "../../packages/desktop/scripts/meaning-model.mjs";
import {
  searchSections,
  sectionHitsText,
} from "../../packages/desktop/src/main/folder/section-search.ts";
import { loadEmbedder, MODEL_ID } from "../../packages/desktop/src/main/meaning/embedder.ts";
import { MeaningIndex } from "../../packages/desktop/src/main/meaning/meaning-index.ts";
import { VectorStore } from "../../packages/desktop/src/main/meaning/store.ts";
import { AnurSocket } from "../../packages/desktop/src/main/threads/anur-socket.ts";
import { readSections } from "../../packages/desktop/src/main/threads/read-section.ts";
import { add, connect, context, NONE, type Usage } from "../longmemeval/agent.ts";
import { HAIKU, SONNET } from "../models.ts";
import { tempDir } from "../temp.ts";
import { QUESTIONS, type Question } from "./questions.ts";

const here = import.meta.dirname;
const sh = (cmd: string, a: string[]) => {
  try {
    return execFileSync(cmd, a, { encoding: "utf8", cwd: here }).trim();
  } catch {
    return null;
  }
};
const COMMIT = sh("git", ["rev-parse", "HEAD"]);
const DIRTY = (sh("git", ["status", "--porcelain"]) ?? "") !== "";

const { values: args } = parseArgs({
  options: {
    ways: { type: "string", default: "claude-code,anur" },
    ids: { type: "string" },
    model: { type: "string", default: HAIKU },
    judge: { type: "string", default: SONNET },
    jobs: { type: "string", default: "3" },
    repeat: { type: "string", default: "1" },
  },
});
const WAYS = ["claude-code", "anur"] as const;
type Way = (typeof WAYS)[number];
const ways = args.ways.split(",").filter((w): w is Way => (WAYS as readonly string[]).includes(w));
const picked = args.ids
  ? args.ids.split(",").map((i) => {
      const q = QUESTIONS[Number(i)];
      if (!q) throw new Error(`No question ${i}.`);
      return { n: Number(i), q };
    })
  : QUESTIONS.map((q, n) => ({ n, q }));

const dir = path.join(here, "results");
await mkdir(dir, { recursive: true });
const stamp = `${new Date().toISOString().replace(/[:.]/g, "-")}-${String(process.pid)}`;
const out = path.join(dir, `${stamp}.jsonl`);
const record = (line: Record<string, unknown>) =>
  appendFile(out, `${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`);

const agent = await connect(args.model, /anur_|ToolSearch|Read|Grep|Glob|grep|find|ls/i);
const judge = await connect(args.judge, /^$/);
const socket = new AnurSocket(await tempDir("anur-across-s-"));
await socket.start();
const embedder = ensureMeaningModel().then((model) =>
  loadEmbedder({
    model,
    onnx: path.join(here, "..", "..", "packages", "desktop", "node_modules", "onnxruntime-node"),
  }),
);
const store = await tempDir("anur-across-v-");
let stores = 0;

/** A fresh copy of the question's folder, so no run sees another's traces. */
async function folderFor(q: Question): Promise<{ folder: string; docs: string[] }> {
  const folder = await tempDir("anur-across-f-");
  await cp(path.join(here, "folders", q.folder), folder, { recursive: true });
  const docs = (await readdir(folder)).filter((f) => f.endsWith(".md")).sort();
  return { folder, docs };
}

/** ANUR_NO_NOTES=1: the bundle without the folder's notes, as before 2026-12-05. */
const NOTES = process.env.ANUR_NO_NOTES !== "1";

const prompt = (q: Question) => `Today is ${q.today}. ${q.question}`;

async function ask(q: Question, way: Way) {
  const { folder, docs } = await folderFor(q);
  if (way === "claude-code") {
    const chat = await agent.session(null, THINKING_TOOLS, folder, true);
    try {
      const r = await chat.ask(prompt(q));
      return { reply: r.reply, usage: chat.used(), ms: r.ms, calls: chat.calls(), tools: [] };
    } finally {
      await chat.end();
    }
  }
  const e = await embedder;
  const meaning = new MeaningIndex(
    () => e,
    () => VectorStore.open(path.join(store, `${q.folder}-${String(++stores)}`), MODEL_ID),
    MODEL_ID,
  );
  await meaning.folder(folder, docs);
  await meaning.settled();
  const text = await readFile(path.join(folder, q.home), "utf8");
  const tree = buildSectionTree(text, { fileName: q.home });
  const bundle = buildBundle({
    text,
    tree,
    index: 0,
    docPath: q.home,
    // As threads.ts names them; the copy's files share one time, so by name.
    notes: NOTES ? notesNearest(q.home, docs, () => 0) : [],
  }).markdown;
  const tools: { tool: string; args: unknown; answer: string }[] = [];
  // As threads.ts answers these tools.
  const answer = async (tool: string, a: unknown) => {
    const x = (a ?? {}) as { words?: unknown; section?: unknown; doc?: unknown; more?: unknown };
    if (tool === "anur_search_sections") {
      if (typeof x.words !== "string" || !x.words.trim())
        return { error: "Say which words to look for." };
      const words = x.words.trim();
      const found = await searchSections({ path: folder, docs, offloaded: [] }, words);
      const skip = new Set(found.hits.map((h) => sectionKey(h.doc, h.path)));
      const close = (await meaning.search(folder, words, skip, MEANING_MAX)) ?? [];
      return { text: sectionHitsText(words, found, close) };
    }
    if (tool === "anur_read_section") {
      if (typeof x.section !== "string" || !x.section.trim())
        return { error: "Say which section, by its heading." };
      const rel =
        typeof x.doc === "string" && x.doc.trim() ? x.doc.trim().replace(/^\.?\//, "") : q.home;
      const t = await readFile(path.join(folder, rel), "utf8").catch(() => null);
      if (t === null) return { error: `There's no ${rel} in this folder.` };
      const more = Array.isArray(x.more)
        ? x.more.filter((m): m is string => typeof m === "string").slice(0, 9)
        : [];
      return readSections(t, rel, [x.section, ...more], false);
    }
    if (tool === "anur_outline")
      return {
        text: tree.sections
          .map((s) => `${"  ".repeat(s.path.length - 1)}- ${s.path.at(-1) ?? ""}`)
          .join("\n"),
      };
    if (tool === "anur_name_thread") return { text: "Recorded." };
    return { error: "Not available here." };
  };
  const token = socket.issue(async (tool, a) => {
    const r = await answer(tool, a);
    tools.push({ tool, args: a ?? null, answer: "text" in r ? r.text : r.error });
    return r;
  });
  const chat = await agent.session({ socket: socket.path, token }, THINKING_TOOLS, folder, true);
  try {
    const r = await chat.ask(`${bundle}\n\n${prompt(q)}`);
    return { reply: r.reply, usage: chat.used(), ms: r.ms, calls: chat.calls(), tools };
  } finally {
    socket.revoke(token);
    await chat.end();
  }
}

async function check(q: Question, reply: string): Promise<{ label: boolean; check: string }> {
  const chat = await judge.session(null, []);
  try {
    const r = await chat.ask(
      [
        "Is the response's answer to the question correct, given the expected answer?",
        "For a count, a total or a list it must give the expected number or items; listing them as well is fine. A latest value must be the expected one. Hedging between answers, or saying it can't tell, is wrong. Extra detail that doesn't change the answer is fine. What the expected answer adds after the answer itself (what doesn't count, what it replaced) only explains it: the response needn't say it.",
        "",
        `Question: ${q.question}`,
        `Expected answer: ${q.answer}`,
        `Response: ${reply}`,
        "",
        "Answer yes or no only.",
      ].join("\n"),
    );
    return { label: /^\W*yes/i.test(r.reply), check: r.reply };
  } finally {
    await chat.end();
  }
}

type Result = {
  n: number;
  way: Way;
  kind: string;
  reply: string;
  usage: Usage;
  ms: number;
  calls: string[];
  label: boolean;
};
const results: Result[] = [];
const failed: { n: number; way: Way; error: string }[] = [];
const work = Array.from({ length: Number(args.repeat) }, () =>
  picked.flatMap(({ n, q }) => ways.map((way) => ({ n, q, way }))),
).flat();
let next = 0;
async function worker() {
  for (let item = work[next++]; item; item = work[next++]) {
    const { n, q, way } = item;
    try {
      const a = await ask(q, way);
      const c = await check(q, a.reply);
      const r = { n, way, kind: q.kind, ...a, ...c };
      results.push(r);
      await record({ ...r, question: q.question, expected: q.answer, folder: q.folder });
      process.stdout.write(
        `${way} ${String(n)} ${q.folder}/${q.kind}: ${c.label ? "right" : "wrong"} · ${String(Math.round(context(a.usage) / 1000))}k · ${(a.ms / 1000).toFixed(1)}s\n`,
      );
    } catch (e) {
      failed.push({ n, way, error: String(e) });
      await record({ kind: "failed", n, way, error: String(e) });
    }
  }
}
await Promise.all(Array.from({ length: Math.max(1, Number(args.jobs)) }, worker));

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length
    ? ((s[Math.floor((s.length - 1) / 2)] ?? 0) + (s[Math.ceil((s.length - 1) / 2)] ?? 0)) / 2
    : 0;
};
const summary = ways.map((way) => {
  const rs = results.filter((r) => r.way === way);
  return {
    way,
    answered: rs.length,
    right: rs.filter((r) => r.label).length,
    byKind: Object.fromEntries(
      ["count", "total", "latest", "list"].map((k) => {
        const ks = rs.filter((r) => r.kind === k);
        return [k, `${String(ks.filter((r) => r.label).length)}/${String(ks.length)}`];
      }),
    ),
    tokensMedian: median(rs.map((r) => context(r.usage))),
    tokensAll: rs.reduce((u, r) => add(u, r.usage), NONE),
    secondsMedian: median(rs.map((r) => r.ms / 1000)),
  };
});
await writeFile(
  path.join(dir, `${stamp}.json`),
  JSON.stringify(
    {
      provenance: {
        commit: COMMIT,
        dirty: DIRTY,
        claudeCode: sh("claude", ["--version"]),
        model: agent.modelName(),
        judge: judge.modelName(),
        modelAsked: args.model,
        judgeAsked: args.judge,
        questions: picked.map(({ n }) => n),
        repeat: Number(args.repeat),
      },
      summary,
      failed,
    },
    null,
    2,
  ),
);
for (const s of summary)
  process.stdout.write(
    `${s.way}: ${String(s.right)}/${String(s.answered)} · ${JSON.stringify(s.byKind)} · ${String(Math.round(s.tokensMedian / 1000))}k · ${s.secondsMedian.toFixed(1)}s\n`,
  );
if (failed.length) process.stdout.write(`${String(failed.length)} failed; see ${stamp}.json\n`);
process.stdout.write(`Wrote evals/across-notes/results/${stamp}: .jsonl, .json\n`);
socket.close();
agent.close();
judge.close();
