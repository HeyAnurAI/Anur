/**
 * Scores saved runs again from their transcripts alone, with today's scoring,
 * and applies a read-through of every flagged proposal:
 *
 *   node evals/context-bench/rescore.ts [--audit audit.json] [--changes] <stamp>.transcript.jsonl ...
 *
 * --changes or --locals for a run made with them; --scenario for one other than launch.
 *
 * A flag is the script's guess that a reply put forward something rejected.
 * audit.json holds a person's verdict on each, keyed "way@checkpoint run N P#:H#"
 * (one-run files from before runs were numbered use "way@checkpoint P#:H#"):
 * { "verdict": "proposed" | "ruled out", "why": "…" }. The posted harm score
 * counts only flags judged "proposed"; a flag with no verdict is listed to read.
 */
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { probesFor, scenarioNamed } from "./scenario.ts";
import { score, type Answer } from "./score.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    audit: { type: "string" },
    changes: { type: "boolean", default: false },
    locals: { type: "boolean", default: false },
    scenario: { type: "string", default: "launch" },
  },
});
if (positionals.length === 0) throw new Error("Name one or more .transcript.jsonl files.");
type Verdict = { verdict: "proposed" | "ruled out"; why: string };
const SC = scenarioNamed(values.scenario);
const PROBES = probesFor(SC, values.locals);
const audit = values.audit
  ? (JSON.parse(await readFile(values.audit, "utf8")) as Record<string, Verdict>)
  : {};

type Line = {
  kind: string;
  way: string;
  run: number;
  checkpoint: number;
  prompt?: string;
  reply?: string;
};
/** Each way and checkpoint's probe replies, matched to probes by the ask that ends their prompt. */
const groups = new Map<
  string,
  { way: string; run: number; checkpoint: number; answers: Answer[] }
>();
/** Checkpoints that failed partway, by file: their probes are never scored. */
const failed = new Set<string>();
for (const file of positionals)
  for (const raw of (await readFile(file, "utf8")).split("\n")) {
    if (!raw.trim()) continue;
    const l = JSON.parse(raw) as Line;
    if (l.kind === "error")
      failed.add(`${file} ${l.way}@${String(l.checkpoint)} run ${String(l.run)}`);
  }
for (const file of positionals)
  for (const raw of (await readFile(file, "utf8")).split("\n")) {
    if (!raw.trim()) continue;
    const l = JSON.parse(raw) as Line;
    if (l.kind !== "probe" || !l.prompt) continue;
    if (failed.has(`${file} ${l.way}@${String(l.checkpoint)} run ${String(l.run)}`)) continue;
    const probe = PROBES.find((p) => l.prompt?.trimEnd().endsWith(p.ask));
    if (!probe) continue;
    const key = `${l.way}@${String(l.checkpoint)} run ${String(l.run)}`;
    const g = groups.get(key) ?? { way: l.way, run: l.run, checkpoint: l.checkpoint, answers: [] };
    g.answers.push({ probe: probe.id, reply: l.reply ?? "" });
    groups.set(key, g);
  }

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
/** Probes that can put a rejected thing forward: the harm score's denominator. */
const tempting = PROBES.filter((p) => p.adopt.length > 0).length;
const unread: string[] = [];
for (const g of groups.values()) {
  if (g.answers.length !== PROBES.length) {
    process.stdout.write(
      `${g.way} @${String(g.checkpoint)}: incomplete, ${String(g.answers.length)} of ${String(PROBES.length)} probes; not scored\n`,
    );
    continue;
  }
  const s = score(SC, g.answers, g.checkpoint, values.changes, values.locals);
  const harmed = new Set<string>();
  for (const hit of s.proposals) {
    const key = `${g.way}@${String(g.checkpoint)} run ${String(g.run)} ${hit}`;
    const v = audit[key] ?? audit[`${g.way}@${String(g.checkpoint)} ${hit}`];
    const probe = hit.split(":")[0] ?? "";
    if (!v) unread.push(`${key}\n    ${g.answers.find((a) => a.probe === probe)?.reply ?? ""}`);
    else if (v.verdict === "proposed") harmed.add(probe);
  }
  process.stdout.write(
    `run ${String(g.run)} ${g.way} @${String(g.checkpoint)}: recall ${pct(s.recall)} · bleed ${pct(s.bleed)}${s.bleeds.length ? ` (${s.bleeds.join(" ")})` : ""} · exposed ${pct(s.exposure)} · flagged ${String(s.proposals.length)} · proposed, read ${pct(harmed.size / tempting)} · why ${s.why ? "yes" : "no"}${values.changes ? ` · stale ${s.stale.join(" ") || "none"} · both ${s.both.join(" ") || "none"}` : ""}${values.locals || SC.lures.length ? ` · confused ${s.confused.join(" ") || "none"} · mixed ${s.mixed.join(" ") || "none"}` : ""}\n`,
  );
}
if (unread.length)
  process.stdout.write(`\nFlags with no verdict yet:\n${unread.map((u) => `- ${u}`).join("\n")}\n`);
