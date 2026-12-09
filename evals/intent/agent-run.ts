/**
 * The same lines (said.ts) read by the person's own agent, as Anur would ask it:
 * the actions and the open map go in, one JSON answer comes out. `full` gives it
 * every action; `short` only the few the bundled meaning model ranks first.
 * Run: node evals/intent/agent-run.ts [full|short] [model]   (from packages/desktop)
 */
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { ACTIONS } from "../../packages/desktop/src/renderer/src/layout/actions.ts";
import { loadEmbedder } from "../../packages/desktop/src/main/meaning/embedder.ts";
import { BOXES, SAID } from "./said.ts";

const mode = process.argv[2] === "short" ? "short" : "full";
const model = process.argv[3] ?? "haiku";
const DESKTOP = path.resolve(import.meta.dirname, "../../packages/desktop");

const lineOf = (id: string) => {
  const a = ACTIONS.find((x) => x.id === id);
  if (!a) return "";
  return `${a.id}${a.target === "boxes" ? " (on boxes)" : ""}${a.values ? ` [${a.values.map((v) => v.value).join(", ")}]` : ""}: ${a.does}`;
};
const map = BOXES.map(
  (b) =>
    `${b.id}: ${b.name}${b.parent ? ` (under ${b.parent})` : " (the title)"}${"status" in b && b.status ? ` [task, ${b.status}]` : ""}`,
).join("\n");
const system = (ids: string[], picked: string[]) =>
  `You turn one line a person said to a mind-map app into the app action it asks for.
Answer with one JSON object and nothing else: {"action": id or null, "value": string or null, "boxes": [box ids], "text": string or null}.
- Pick the action the line asks for, however it is worded. A statement about a task ("the run sheet is stuck") sets what it states. A question that an action answers by showing something ("what's blocked?", "where is pricing?") is that action.
- action is null when the line asks to write, rewrite, explain, compare, research, advise or think, asks how the app works, asks about a thing rather than for it, or is a bare word with nothing picked. When unsure, null.
- value is one of the action's listed values, exactly.
- boxes are ids from the map. "this", "it", "here" mean the picked boxes. An action on boxes with no box named uses the picked boxes; if none are picked, action is null.
Actions:
${ids.map(lineOf).join("\n")}
Map:
${map}
Picked: ${picked.length ? picked.join(", ") : "none"}`;

// The shortlist: the bundled model's first five actions for the line.
let shortlist: (line: string) => Promise<string[]> = () =>
  Promise.resolve(ACTIONS.map((a) => a.id));
if (mode === "short") {
  const embed = await loadEmbedder({
    model: path.join(DESKTOP, "build/meaning/model"),
    onnx: path.join(DESKTOP, "node_modules/onnxruntime-node"),
  });
  const ex = ACTIONS.flatMap((a) =>
    [
      a.name,
      ...a.says.flatMap((s) =>
        (a.values ?? [{ says: [""] }]).flatMap((v) =>
          v.says
            .slice(0, 3)
            .map((w) =>
              s.replace("{box}", "this box").replace("{text}", "something").replace("{value}", w),
            ),
        ),
      ),
    ].map((text) => ({ id: a.id, text })),
  );
  const vecs = await embed(ex.map((e) => e.text));
  shortlist = async (line) => {
    const [q] = await embed([line]);
    const best = new Map<string, number>();
    ex.forEach((e, k) => {
      const v = vecs[k];
      if (!q || !v) return;
      let s = 0;
      for (let i = 0; i < q.length; i++) s += (q[i] ?? 0) * (v[i] ?? 0);
      if (s > (best.get(e.id) ?? -1)) best.set(e.id, s);
    });
    return [...best.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id]) => id);
  };
}

type Answer = { action: string | null; value?: string | null; boxes?: string[] };
const ask = (line: string, sys: string) =>
  new Promise<{ text: string; api: number; wall: number; cost: number }>((resolve) => {
    const t = performance.now();
    execFile(
      "claude",
      [
        "-p",
        line,
        "--model",
        model,
        "--system-prompt",
        sys,
        "--tools",
        "",
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--no-session-persistence",
        "--output-format",
        "json",
      ],
      { maxBuffer: 1 << 22, cwd: "/private/tmp" },
      (_err, stdout) => {
        const wall = performance.now() - t;
        try {
          const d = JSON.parse(stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1)) as {
            result?: string;
            duration_api_ms?: number;
            total_cost_usd?: number;
          };
          resolve({
            text: d.result ?? "",
            api: d.duration_api_ms ?? 0,
            wall,
            cost: d.total_cost_usd ?? 0,
          });
        } catch {
          resolve({ text: "", api: 0, wall, cost: 0 });
        }
      },
    );
  });

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
type Row = {
  line: string;
  want: string | null;
  got: string | null;
  boxes: string[];
  ok: boolean;
  api: number;
  wall: number;
  listed: boolean;
  raw: string;
};
const rows: Row[] = [];
let cost = 0;
const todo = [...SAID.entries()];
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (;;) {
      const next = todo.shift();
      if (!next) return;
      const [i, s] = next;
      const ids = await shortlist(s.line);
      const r = await ask(s.line, system(ids, s.picked ?? []));
      cost += r.cost;
      let a: Answer = { action: null };
      try {
        a = JSON.parse(r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1)) as Answer;
      } catch {
        a = { action: "unreadable" };
      }
      const spec = ACTIONS.find((x) => x.id === a.action);
      const got =
        a.action === null ? null : spec?.values ? `${a.action}=${String(a.value)}` : a.action;
      const boxes = spec?.target === "boxes" ? (a.boxes ?? []) : [];
      const ok = s.want === null ? got === null : got === s.want && same(boxes, s.boxes ?? []);
      rows[i] = {
        line: s.line,
        want: s.want,
        got,
        boxes,
        ok,
        api: Math.round(r.api),
        wall: Math.round(r.wall),
        listed: s.want === null || ids.includes(s.want.split("=")[0] ?? ""),
        raw: r.text.slice(0, 200),
      };
    }
  }),
);
const acts = rows.filter((r) => r.want !== null);
const chats = rows.filter((r) => r.want === null);
const sorted = (k: "api" | "wall") => rows.map((r) => r[k]).sort((a, b) => a - b);
const mid = (xs: number[]) => xs[Math.floor(xs.length / 2)] ?? 0;
const p90 = (xs: number[]) => xs[Math.floor(xs.length * 0.9)] ?? 0;
const sum = {
  mode,
  model,
  actionsRight: acts.filter((r) => r.ok).length,
  actionsWrong: acts.filter((r) => !r.ok && r.got !== null).length,
  actionsLeft: acts.filter((r) => r.got === null).length,
  actions: acts.length,
  chatsLeftAlone: chats.filter((r) => r.ok).length,
  chats: chats.length,
  wantedInShortlist: acts.filter((r) => r.listed).length,
  apiMs: { median: mid(sorted("api")), p90: p90(sorted("api")) },
  wallMs: { median: mid(sorted("wall")), p90: p90(sorted("wall")) },
  costUsd: +cost.toFixed(4),
};
console.log(JSON.stringify(sum));
for (const r of rows.filter((x) => !x.ok))
  console.log(
    `  ✗ ${r.line} | want ${String(r.want)} ${JSON.stringify(SAID.find((s) => s.line === r.line)?.boxes ?? [])} | got ${String(r.got)} ${JSON.stringify(r.boxes)}`,
  );
await writeFile(
  path.join(import.meta.dirname, `results-agent-${mode}-${model}.json`),
  JSON.stringify({ when: new Date().toISOString(), ...sum, rows }, null, 1),
);
