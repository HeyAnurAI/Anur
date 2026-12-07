/**
 * Grades a run's answers again with the same judge, to see how far a grade moves.
 *
 *   node evals/longmemeval/rejudge.ts <run.jsonl> <way> [ids.json]
 */
import { readFile } from "node:fs/promises";
import { connect } from "./agent.ts";
import { checkPrompt, isYes } from "./judge.ts";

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

const [file, way, idsFile] = process.argv.slice(2);
if (!file || !way) throw new Error("Give <run.jsonl> <way> [ids.json].");
const ids = idsFile ? new Set(JSON.parse(await readFile(idsFile, "utf8")) as string[]) : null;
const rows = (await readFile(file, "utf8"))
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l) as Answer)
  .filter((r) => r.kind === "answer" && r.way === way && (!ids || ids.has(r.id)));

const judge = await connect("sonnet", /^$/);
let flips = 0;
let right = 0;
await Promise.all(
  Array.from({ length: 4 }, async (_, w) => {
    for (let i = w; i < rows.length; i += 4) {
      const r = rows[i];
      if (!r) continue;
      const chat = await judge.session(null, []);
      const prompt = checkPrompt(
        r.type,
        r.question,
        String(r.answer),
        r.hypothesis,
        r.id.endsWith("_abs"),
      );
      const { reply } = await chat.ask(prompt);
      await chat.end();
      const label = isYes(reply);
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
judge.close();
