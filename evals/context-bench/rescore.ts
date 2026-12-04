/**
 * Scores a saved run again, from its replies alone, with today's scoring:
 *
 *   node evals/context-bench/rescore.ts evals/context-bench/results/<stamp>.json
 */
import { readFile } from "node:fs/promises";
import { score, type Answer } from "./score.ts";

const file = process.argv[2];
if (!file) throw new Error("Name a results .json file.");
const { rows } = JSON.parse(await readFile(file, "utf8")) as {
  rows: { way: string; run: number; checkpoint: number; answers: Answer[] }[];
};
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
for (const r of rows) {
  const s = score(r.answers, r.checkpoint);
  process.stdout.write(
    `${r.way} @${String(r.checkpoint)}: recall ${pct(s.recall)} · exposed ${pct(s.exposure)} · proposed ${pct(s.proposed)} · ${s.proposals.join(" ") || "nothing proposed"}\n`,
  );
}
