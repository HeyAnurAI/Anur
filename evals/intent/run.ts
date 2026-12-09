/**
 * Intent by meaning, tried before anything is built on it: each line of said.ts
 * is read with the model Anur already bundles (bge-small), and scored on the
 * action, its value and its boxes, on lines for a chat left alone, and on time.
 * Run: node evals/intent/run.ts  (from packages/desktop, where the model is).
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { ACTIONS } from "../../packages/desktop/src/renderer/src/layout/actions.ts";
import { readLine } from "../../packages/desktop/src/renderer/src/layout/action-match.ts";
import { loadEmbedder } from "../../packages/desktop/src/main/meaning/embedder.ts";
import { BOXES, SAID } from "./said.ts";

const DESKTOP = path.resolve(import.meta.dirname, "../../packages/desktop");
const embed = await loadEmbedder({
  model: path.join(DESKTOP, "build/meaning/model"),
  onnx: path.join(DESKTOP, "node_modules/onnxruntime-node"),
});

/** One thing a line can mean: an action, with its value when it takes one. */
type Intent = { key: string; target: "app" | "boxes"; examples: string[] };
const intents: Intent[] = ACTIONS.flatMap((spec) => {
  const fill = (say: string, value: string) =>
    say.replace("{box}", "this box").replace("{text}", "something").replace("{value}", value);
  if (!spec.values)
    return [
      {
        key: spec.id,
        target: spec.target,
        examples: [spec.name, ...spec.says.map((s) => fill(s, ""))],
      },
    ];
  return spec.values.map((v) => ({
    key: `${spec.id}=${v.value}`,
    target: spec.target,
    examples: [
      `${spec.name}: ${v.says[0] ?? v.value}`,
      ...spec.says.flatMap((s) => v.says.slice(0, 3).map((w) => fill(s, w))),
    ],
  }));
});
const flat = intents.flatMap((it, i) => it.examples.map((text) => ({ i, text })));
const t0 = performance.now();
const vectors = await embed(flat.map((f) => f.text));
const setup = performance.now() - t0;
const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
};

const STOP = new Set(["the", "a", "an", "of", "in", "and", "to", "for", "on", "is"]);
const toks = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
const PRONOUN =
  /\b(this one|that one|this box|this task|this section|this branch|this|it|here|these|them)\b/i;

/** The box a line names, loosely: the run of its words that best covers one box's name. */
function spot(line: string): { ids: string[]; masked: string } | null {
  const words = toks(line);
  let best: { id: string; from: number; to: number; cover: number } | null = null;
  let tie = false;
  for (const b of BOXES) {
    const name = toks(b.name);
    const key = name.filter((w) => !STOP.has(w));
    for (let from = 0; from < words.length; from++) {
      for (let to = from + 1; to <= Math.min(words.length, from + name.length); to++) {
        const span = words.slice(from, to);
        if (!span.every((w) => name.includes(w))) break;
        const hit = key.filter((w) => span.includes(w)).length;
        if (hit === 0) continue;
        // All of a short name, or most of a long one.
        if (hit < Math.min(key.length, Math.max(1, Math.ceil(key.length * 0.6)))) continue;
        const cover = hit / key.length + hit * 0.01 + (span.length === name.length ? 0.5 : 0);
        if (!best || cover > best.cover) {
          best = { id: b.id, from, to, cover };
          tie = false;
        } else if (cover === best.cover && b.id !== best.id) tie = true;
      }
    }
  }
  if (!best || tie) return null;
  const masked = [...words.slice(0, best.from), "this box", ...words.slice(best.to)]
    .join(" ")
    .replace(/\bthis box (box|section|part|one|task|branch)\b/, "this box");
  return { ids: [best.id], masked };
}

type Got = {
  key: string | null;
  boxes: string[];
  score: number;
  margin: number;
  ms: number;
  by: string;
  top?: string[];
};

async function read(line: string, picked: string[], floor: number, gap: number): Promise<Got> {
  const t = performance.now();
  // The exact ways of asking first: free, and they can't be wrong.
  const exact = readLine(line, { boxes: BOXES, picked });
  if (exact?.kind === "run" && exact.calls.length === 1 && exact.calls[0]) {
    const c = exact.calls[0];
    return {
      key: c.value ? `${c.id}=${c.value}` : c.id,
      boxes: [...(c.targets ?? [])],
      score: 1,
      margin: 1,
      ms: performance.now() - t,
      by: "exact",
    };
  }
  const named = spot(line);
  const boxes = named?.ids ?? (PRONOUN.test(line) || picked.length ? picked : []);
  const text = named?.masked ?? line;
  const [q] = await embed([text]);
  if (!q)
    return { key: null, boxes: [], score: 0, margin: 0, ms: performance.now() - t, by: "none" };
  const best = intents.map(() => -1);
  flat.forEach((f, k) => {
    const v = vectors[k];
    if (!v) return;
    const s = dot(q, v);
    if (s > (best[f.i] ?? -1)) best[f.i] = s;
  });
  // A box action needs a box; an app action reads oddly with one named, but is allowed.
  const ranked = intents
    .map((it, i) => ({ it, s: best[i] ?? -1 }))
    .filter((r) => r.it.target === "app" || boxes.length > 0)
    .sort((x, y) => y.s - x.s);
  const [top, next] = ranked;
  const ms = performance.now() - t;
  if (!top) return { key: null, boxes: [], score: 0, margin: 0, ms, by: "none" };
  const margin = top.s - (next?.s ?? 0);
  const sure = top.s >= floor && margin >= gap;
  return {
    key: sure ? top.it.key : null,
    boxes: sure && top.it.target === "boxes" ? boxes : [],
    score: top.s,
    margin,
    ms,
    by: `meaning:${top.it.key}`,
    top: ranked.slice(0, 5).map((r) => r.it.key),
  };
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
type Row = {
  line: string;
  want: string | null;
  got: string | null;
  boxes: string[];
  score: number;
  margin: number;
  ms: number;
  by: string;
  ok: boolean;
};

const ranks: number[] = [];
async function score(floor: number, gap: number) {
  const rows: Row[] = [];
  for (const s of SAID) {
    const got = await read(s.line, s.picked ?? [], floor, gap);
    const ok =
      s.want === null ? got.key === null : got.key === s.want && same(got.boxes, s.boxes ?? []);
    if (floor === 0 && s.want !== null) {
      const at = (got.top ?? [got.key ?? ""]).indexOf(s.want);
      ranks.push(at < 0 ? 99 : at + 1);
    }
    rows.push({
      line: s.line,
      want: s.want,
      got: got.key,
      boxes: got.boxes,
      score: +got.score.toFixed(3),
      margin: +got.margin.toFixed(3),
      ms: +got.ms.toFixed(1),
      by: got.by,
      ok,
    });
  }
  const acts = rows.filter((r) => r.want !== null);
  const chats = rows.filter((r) => r.want === null);
  return {
    floor,
    gap,
    actionsRight: acts.filter((r) => r.ok).length,
    actionsWrong: acts.filter((r) => !r.ok && r.got !== null).length,
    actionsLeft: acts.filter((r) => r.got === null).length,
    actions: acts.length,
    chatsLeftAlone: chats.filter((r) => r.ok).length,
    chatsRun: chats.filter((r) => !r.ok).length,
    chats: chats.length,
    rows,
  };
}

// Warm, then each setting of how sure it must be.
await read("warm up", [], 0, 0);
const grid: [number, number][] = [
  [0, 0],
  [0.7, 0],
  [0.75, 0.02],
  [0.8, 0.02],
  [0.8, 0.04],
  [0.85, 0.03],
  [0.9, 0.03],
];
const out = [];
for (const [floor, gap] of grid) out.push(await score(floor, gap));
console.log(
  `intents ${String(intents.length)}, examples ${String(flat.length)}, set up in ${setup.toFixed(0)} ms`,
);
console.log("floor gap | actions right / wrong / left for the agent | chats left alone / run");
for (const r of out)
  console.log(
    `${r.floor.toFixed(2)} ${r.gap.toFixed(2)} | ${String(r.actionsRight)} / ${String(r.actionsWrong)} / ${String(r.actionsLeft)} of ${String(r.actions)} | ${String(r.chatsLeftAlone)} / ${String(r.chatsRun)} of ${String(r.chats)}`,
  );
const open = out[0];
if (open) {
  const ms = open.rows
    .filter((r) => r.by.startsWith("meaning"))
    .map((r) => r.ms)
    .sort((a, b) => a - b);
  console.log(
    `time per line by meaning: median ${String(ms[Math.floor(ms.length / 2)])} ms, slowest ${String(ms.at(-1))} ms; exact matches ${String(open.rows.filter((r) => r.by === "exact").length)}`,
  );
}
console.log(
  `the wanted action is first for ${String(ranks.filter((r) => r === 1).length)}, in the first three for ${String(ranks.filter((r) => r <= 3).length)}, in the first five for ${String(ranks.filter((r) => r <= 5).length)} of ${String(ranks.length)}`,
);
await writeFile(
  path.join(import.meta.dirname, "results.json"),
  JSON.stringify(
    { model: "bge-small-en-v1.5-q8", when: new Date().toISOString(), runs: out },
    null,
    1,
  ),
);
