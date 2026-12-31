/**
 * Grades a run's answers again, to see how far a grade moves.
 *
 *   node evals/longmemeval/rejudge.ts <run.jsonl> <way> [ids.json|-] [grades, default 3] [labels-out.json|-] [judge]
 *
 * The judge is asked for by full name (../models.ts), in a chat apart from the
 * person's own setup (agent.ts), so a regrade months later is the same judge
 * or fails. With <labels-out.json>, every grade's reply is kept beside it as
 * <labels-out>.grades.jsonl, its first line naming the judge and Claude Code:
 * a majority alone can't show which pass was off when two passes disagree.
 */
import { execFileSync } from "node:child_process";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { SONNET } from "../models.ts";
import { connect } from "./agent.ts";
import { checkPrompt, GRADES, isYes, majority } from "./judge.ts";

type Answer = {
  kind: string;
  way: string;
  id: string;
  type: string;
  question: string;
  answer: unknown;
  hypothesis: string;
  label: boolean;
};

const [file, way, idsFile, gradesArg, outArg, judgeArg] = process.argv.slice(2);
const grades = Number(gradesArg ?? GRADES);
const out = outArg && outArg !== "-" ? outArg : null;
const asked = judgeArg ?? SONNET;
if (!file || !way) throw new Error("Give <run.jsonl> <way> [ids.json].");
const ids =
  idsFile && idsFile !== "-"
    ? new Set(JSON.parse(await readFile(idsFile, "utf8")) as string[])
    : null;
const rows = (await readFile(file, "utf8"))
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l) as Answer)
  .filter((r) => r.kind === "answer" && r.way === way && (!ids || ids.has(r.id)));

const judge = await connect(asked, /^$/);
// A chat that asks nothing, so the judge's own name is known before the first grade.
await (await judge.session(null, [])).end();
const sh = (cmd: string, args: string[]) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
};
const kept = out ? out.replace(/\.json$/, "") + ".grades.jsonl" : null;
if (kept)
  await writeFile(
    kept,
    `${JSON.stringify({ kind: "provenance", at: new Date().toISOString(), judge: judge.modelName(), judgeAsked: asked, claudeCode: sh("claude", ["--version"]), grades, source: file, way })}\n`,
  );
process.stdout.write(`judge: ${judge.modelName()}, ${String(grades)} grades an answer\n`);

let flips = 0;
const labels: Record<string, boolean> = {};
let right = 0;
await Promise.all(
  Array.from({ length: 4 }, async (_, w) => {
    for (let i = w; i < rows.length; i += 4) {
      const r = rows[i];
      if (!r) continue;
      const prompt = checkPrompt(
        r.type,
        r.question,
        String(r.answer),
        r.hypothesis,
        r.id.endsWith("_abs"),
      );
      const replies = await Promise.all(
        Array.from({ length: grades }, async () => {
          const chat = await judge.session(null, []);
          const { reply } = await chat.ask(prompt);
          await chat.end();
          return reply;
        }),
      );
      const label = majority(replies);
      labels[r.id] = label;
      if (kept)
        await appendFile(
          kept,
          `${JSON.stringify({ kind: "grades", id: r.id, type: r.type, was: r.label, yes: replies.map(isYes), replies })}\n`,
        );
      if (label) right++;
      if (label !== r.label) {
        flips++;
        process.stdout.write(`flip ${r.id} ${r.type}: ${String(r.label)} -> ${String(label)}\n`);
      }
    }
  }),
);
process.stdout.write(
  `${way}: ${String(right)}/${String(rows.length)} on regrade, ${String(flips)} flips\n`,
);
if (out) await writeFile(out, JSON.stringify(labels));
judge.close();
