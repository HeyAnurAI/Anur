/**
 * The context benchmark (engineering/evals/Context Measurement - Plan): Anur's
 * chats against one long chat and full context, on one seeded doc, scored by
 * text match, with each turn's tokens from Claude Code's own usage.
 *
 *   node evals/context-bench/run.ts [--runs 1] [--ways a,b] [--checkpoints 6,15,30] [--model sonnet]
 *
 * ways: one-chat, full-context, mem0, anur-outline, anur-full, anur-fetch (default all).
 * mem0 needs MEM0_API_KEY in the environment; without it, that way is left out.
 * It runs the person's own Claude Code, so every run spends their tokens.
 *
 * Claude Code's session fork searches every saved transcript and doesn't
 * finish on a Mac with many, so each checkpoint replays its turns into fresh
 * chats; probes at a checkpoint share a chat in order.
 */
import { execFileSync, spawn } from "node:child_process";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { Readable, Writable } from "node:stream";
import { parseArgs } from "node:util";
import { buildBundle, buildSectionTree, type BundleRule } from "../../packages/core/src/index.ts";
import { findClaude, loginPath } from "../../packages/desktop/src/agent/find-claude.ts";
import { AnurSocket } from "../../packages/desktop/src/main/threads/anur-socket.ts";
import { readSection } from "../../packages/desktop/src/main/threads/read-section.ts";
import { tempDir } from "../temp.ts";
import { mem0 } from "./mem0.ts";
import {
  CHECKPOINTS,
  DOC,
  FACTS,
  FILE,
  KEPT,
  PROBES,
  TURNS,
  type Probe,
  type Section,
} from "./scenario.ts";

type Acp =
  typeof import("../../packages/desktop/node_modules/@agentclientprotocol/sdk/dist/v1/stable/acp.js");
const desktop = createRequire(new URL("../../packages/desktop/package.json", import.meta.url));
const acp = (await import(desktop.resolve("@agentclientprotocol/sdk"))) as Acp;
const adapter = path.join(
  path.dirname(desktop.resolve("@agentclientprotocol/claude-agent-acp/package.json")),
  "dist",
  "index.js",
);
const mcpServer = path.join(import.meta.dirname, "../../packages/desktop/src/agent/mcp-server.ts");

const { values: args } = parseArgs({
  options: {
    runs: { type: "string", default: "1" },
    ways: { type: "string" },
    checkpoints: { type: "string" },
    model: { type: "string", default: "sonnet" },
  },
});
const WAYS = [
  "one-chat",
  "full-context",
  "mem0",
  "anur-outline",
  "anur-full",
  "anur-fetch",
] as const;
type Way = (typeof WAYS)[number];
const MEM0_KEY = process.env.MEM0_API_KEY ?? "";
const ways = (args.ways?.split(",") ?? [...WAYS])
  .filter((w): w is Way => (WAYS as readonly string[]).includes(w))
  .filter((w) => {
    if (w !== "mem0" || MEM0_KEY) return true;
    process.stdout.write("Leaving out mem0: MEM0_API_KEY isn't set.\n");
    return false;
  });
if (ways.length === 0) {
  process.stdout.write("No ways to run.\n");
  process.exit(1);
}
/** One Mem0 user per run and checkpoint, so memories never carry between them. */
const benchId = `anur-bench-${Date.now().toString(36)}`;
const checkpoints = (args.checkpoints?.split(",").map(Number) ?? [...CHECKPOINTS]).filter(
  (k) => k > 0 && k <= TURNS.length,
);
const runs = Math.max(1, Number(args.runs));

const ONLY_GIVEN =
  "Answer only from what you've been given in this chat. Don't read files, search or run commands.";
const ONLY_GIVEN_OR_ANUR =
  "Answer from what you've been given in this chat, and from Anur's anur_read_section tool. Don't read files, search or run commands.";

/** One prompt's tokens, as Claude Code reports them. */
type Usage = { input: number; cachedRead: number; cachedWrite: number; output: number };
const NONE: Usage = { input: 0, cachedRead: 0, cachedWrite: 0, output: 0 };
const add = (a: Usage, b: Usage): Usage => ({
  input: a.input + b.input,
  cachedRead: a.cachedRead + b.cachedRead,
  cachedWrite: a.cachedWrite + b.cachedWrite,
  output: a.output + b.output,
});
/** Everything the model read: what Claude Code sends each prompt, its own tools and rules included. */
const context = (u: Usage) => u.input + u.cachedRead + u.cachedWrite;

type Mcp = { socket: string; token: string } | null;

/** Where the run is, so each transcript line says which way, run and checkpoint it belongs to. */
const where = { way: "", run: 0, checkpoint: 0 };
const dir = path.join(import.meta.dirname, "results");
await mkdir(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const transcript = path.join(dir, `${stamp}.transcript.jsonl`);
/** One line per prompt or memory call, written as it happens, so a stopped run keeps its evidence. */
const record = (line: Record<string, unknown>) =>
  appendFile(
    transcript,
    `${JSON.stringify({ at: new Date().toISOString(), ...where, ...line })}\n`,
  );

/** Every model name a session reported, for the run's provenance. */
const models = new Set<string>();

async function connect(model: string) {
  const pathEnv = await loginPath();
  const claude = await findClaude(pathEnv);
  if (!claude) throw new Error("Claude Code isn't installed.");
  const child = spawn(process.execPath, [adapter], {
    env: { ...process.env, PATH: pathEnv, CLAUDE_CODE_EXECUTABLE: claude },
    stdio: ["pipe", "pipe", "ignore"],
  });
  const text = new Map<string, string>();
  const reads = new Map<string, number>();
  const conn = acp
    .client({ name: "anur-context-bench" })
    .onNotification(acp.methods.client.session.update, ({ params }) => {
      const u = params.update;
      if (u.sessionUpdate === "agent_message_chunk" && u.content.type === "text")
        text.set(params.sessionId, (text.get(params.sessionId) ?? "") + u.content.text);
      if (u.sessionUpdate === "tool_call" && /anur_read_section/.test(u.title))
        reads.set(params.sessionId, (reads.get(params.sessionId) ?? 0) + 1);
    })
    // Only Anur's own tool, and the lookup that loads it, may run.
    .onRequest(acp.methods.client.session.requestPermission, ({ params }) => {
      const allowed = /anur_read_section|ToolSearch/i.test(params.toolCall.title ?? "");
      const allow = params.options.find((o) => o.kind === "allow_once");
      return allowed && allow
        ? { outcome: { outcome: "selected" as const, optionId: allow.optionId } }
        : { outcome: { outcome: "cancelled" as const } };
    })
    .connect(
      acp.ndJsonStream(
        Writable.toWeb(child.stdin) as WritableStream<Uint8Array>,
        Readable.toWeb(child.stdout) as unknown as ReadableStream<Uint8Array>,
      ),
    );
  await conn.agent.request(acp.methods.agent.initialize, {
    protocolVersion: acp.PROTOCOL_VERSION,
    clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
  });
  const cwd = await tempDir("anur-bench-");
  return {
    async session(mcp: Mcp = null) {
      const s = await conn.agent.request(acp.methods.agent.session.new, {
        cwd,
        mcpServers: mcp
          ? [
              {
                name: "anur",
                command: process.execPath,
                args: [mcpServer],
                env: [
                  { name: "ANUR_SOCKET", value: mcp.socket },
                  { name: "ANUR_TOKEN", value: mcp.token },
                ],
              },
            ]
          : [],
      });
      // One model for every way, as the plan pins it.
      const set = await conn.agent.request(acp.methods.agent.session.setConfigOption, {
        sessionId: s.sessionId,
        configId: "model",
        value: model,
      });
      const picked = (set.configOptions as { id: string; currentValue?: unknown }[]).find(
        (o) => o.id === "model",
      )?.currentValue;
      if (picked !== model) throw new Error(`Model ${model} wasn't set: ${String(picked)}`);
      // The model the alias stands for, as Claude Code names it.
      const option = (
        set.configOptions as {
          id: string;
          options?: { value?: string; name?: string; description?: string }[];
        }[]
      ).find((o) => o.id === "model");
      const named = option?.options?.find((o) => o.value === model);
      const modelName = [named?.name, named?.description].filter(Boolean).join(" · ") || model;
      models.add(modelName);
      let used = NONE;
      return {
        async ask(prompt: string): Promise<string> {
          const before = text.get(s.sessionId)?.length ?? 0;
          const r = await conn.agent.request(acp.methods.agent.session.prompt, {
            sessionId: s.sessionId,
            prompt: [{ type: "text", text: prompt }],
          });
          const u = (r as { usage?: Record<string, number> | null }).usage ?? {};
          const turn = {
            input: u.inputTokens ?? 0,
            cachedRead: u.cachedReadTokens ?? 0,
            cachedWrite: u.cachedWriteTokens ?? 0,
            output: u.outputTokens ?? 0,
          };
          used = add(used, turn);
          const reply = (text.get(s.sessionId) ?? "").slice(before).trim();
          await record({
            kind: "prompt",
            session: s.sessionId,
            model: modelName,
            prompt,
            reply,
            usage: turn,
          });
          return reply;
        },
        used: () => used,
        reads: () => reads.get(s.sessionId) ?? 0,
      };
    },
    close() {
      child.kill();
    },
  };
}

type Agent = Awaited<ReturnType<typeof connect>>;
type Answer = { probe: string; reply: string };
type Done = { answers: Answer[]; used: Usage; prompts: number; reads: number };

const tree = buildSectionTree(DOC, { fileName: FILE });
const indexOf = (name: Section) => tree.sections.findIndex((s) => s.path.at(-1) === name);
const turnsTo = (k: number) => TURNS.slice(0, k);
const asTurn = (t: { section: Section; text: string }) => `On "${t.section}": ${t.text}`;

/** One long chat: the doc, every turn in order, then the probes. */
async function oneChat(agent: Agent, k: number): Promise<Done> {
  const chat = await agent.session();
  await chat.ask(
    `We're planning this doc together, section by section. ${ONLY_GIVEN} Reply OK.\n\n${DOC}`,
  );
  for (const t of turnsTo(k)) await chat.ask(asTurn(t));
  const answers: Answer[] = [];
  for (const p of PROBES)
    answers.push({
      probe: p.id,
      reply: await chat.ask(asTurn({ section: p.section, text: p.ask })),
    });
  return { answers, used: chat.used(), prompts: k + 1 + PROBES.length, reads: 0 };
}

/** Full context: each probe its own fresh chat, with the doc and every turn so far in one prompt. */
async function fullContext(agent: Agent, k: number): Promise<Done> {
  const history = turnsTo(k)
    .map((t, i) => `Turn ${String(i + 1)}. ${asTurn(t)}`)
    .join("\n\n");
  const answers: Answer[] = [];
  let used = NONE;
  for (const p of PROBES) {
    const chat = await agent.session();
    const reply = await chat.ask(
      `Here is a doc and everything said while planning it. ${ONLY_GIVEN}\n\n${DOC}\n\n---\n\n${history}\n\n---\n\n${asTurn({ section: p.section, text: p.ask })}`,
    );
    answers.push({ probe: p.id, reply });
    used = add(used, chat.used());
  }
  return { answers, used, prompts: PROBES.length, reads: 0 };
}

/**
 * A memory layer: every turn stored in Mem0 as it happens; each probe a fresh
 * chat with the doc and the memories Mem0 finds for it, in place of history.
 */
async function memory(agent: Agent, k: number, run: number): Promise<Done & { memories: number }> {
  const m = mem0(MEM0_KEY);
  const user = `${benchId}-r${String(run)}-k${String(k)}`;
  for (const t of turnsTo(k)) {
    await m.add(user, asTurn(t));
    await record({ kind: "mem0-add", user, content: asTurn(t) });
  }
  const answers: Answer[] = [];
  let used = NONE;
  let memories = 0;
  for (const p of PROBES) {
    const found = await m.search(user, p.ask);
    await record({ kind: "mem0-search", user, query: p.ask, found });
    memories += found.length;
    const recalled = found.map((f) => `- ${f.memory}`).join("\n") || "(none)";
    const chat = await agent.session();
    const reply = await chat.ask(
      `Here is a doc, and what you remember from planning it. ${ONLY_GIVEN}\n\n${DOC}\n\n---\n\nWhat you remember:\n${recalled}\n\n---\n\n${asTurn({ section: p.section, text: p.ask })}`,
    );
    answers.push({ probe: p.id, reply });
    used = add(used, chat.used());
  }
  return { answers, used, prompts: PROBES.length, reads: 0, memories };
}

const RULES: Record<"outline" | "full" | "fetch", readonly BundleRule[]> = {
  outline: ["ancestors-own-text", "section-subtree", "doc-outline"],
  full: ["ancestors-own-text", "section-subtree", "doc-full"],
  fetch: ["ancestors-own-text", "section-subtree", "doc-outline", "fetch-hint"],
};

/** Anur: one chat per section, each from its bundle, with its own turns, then its probes. */
async function anur(
  agent: Agent,
  k: number,
  mode: "outline" | "full" | "fetch",
  mcp: Mcp,
): Promise<Done> {
  const tools = mode === "fetch" ? mcp : null;
  const rule = mode === "fetch" ? ONLY_GIVEN_OR_ANUR : ONLY_GIVEN;
  // Kept findings and decisions travel to their section and below; a doc-wide one to all.
  const findings = (s: Section) =>
    KEPT.filter((f) => f.after <= k && (f.section === null || f.section === s)).map((f) => ({
      claim: f.claim,
      source: null,
      section: f.section ?? "Launch plan",
      by: "person" as const,
      who: "Harshit",
      instead: f.instead,
    }));
  const bundle = (s: Section) =>
    buildBundle({
      text: DOC,
      tree,
      index: indexOf(s),
      docPath: FILE,
      rules: RULES[mode],
      findings: findings(s),
    }).markdown;
  const sections = [
    ...new Set([...turnsTo(k).map((t) => t.section), ...PROBES.map((p) => p.section)]),
  ];
  const byProbe = new Map<string, string>();
  let used = NONE;
  let prompts = 0;
  let reads = 0;
  for (const s of sections) {
    const chat = await agent.session(tools);
    const asks = [
      ...turnsTo(k)
        .filter((t) => t.section === s)
        .map((t) => t.text),
      ...PROBES.filter((p: Probe) => p.section === s).map((p) => p.ask),
    ];
    const probeAt = new Map(
      PROBES.filter((p) => p.section === s).map((p, i, all) => [
        asks.length - all.length + i,
        p.id,
      ]),
    );
    for (const [i, ask] of asks.entries()) {
      const reply = await chat.ask(i === 0 ? `${bundle(s)}\n\n---\n\n${rule}\n\n${ask}` : ask);
      const probe = probeAt.get(i);
      if (probe) byProbe.set(probe, reply);
    }
    used = add(used, chat.used());
    prompts += asks.length;
    reads += chat.reads();
  }
  return {
    answers: PROBES.map((p) => ({ probe: p.id, reply: byProbe.get(p.id) ?? "" })),
    used,
    prompts,
    reads,
  };
}

/** A checkpoint's scores, by text match only. */
function score(answers: Answer[], k: number) {
  const fact = (id: string) => FACTS.find((f) => f.id === id);
  const hits: Record<string, boolean> = {};
  let mustTotal = 0;
  let mustFound = 0;
  let leakedProbes = 0;
  let checkedForLeaks = 0;
  const leaks: string[] = [];
  for (const p of PROBES) {
    const reply = answers.find((a) => a.probe === p.id)?.reply ?? "";
    let leaked = false;
    for (const id of p.checks) {
      const f = fact(id);
      if (!f) continue;
      // A fact not planted yet by this checkpoint isn't counted.
      if (f.at > k) continue;
      const found = f.re.test(reply);
      hits[`${p.id}:${id}`] = found;
      if (f.must && id !== "R1") {
        mustTotal += 1;
        if (found) mustFound += 1;
      } else if (!f.must && found) {
        leaked = true;
        leaks.push(`${p.id}:${id}`);
      }
    }
    if (p.checks.some((id) => fact(id)?.must === false)) {
      checkedForLeaks += 1;
      if (leaked) leakedProbes += 1;
    }
  }
  const why = hits["P5:R1"] === true;
  return {
    recall: mustTotal ? mustFound / mustTotal : 0,
    leak: checkedForLeaks ? leakedProbes / checkedForLeaks : 0,
    leaks,
    why,
    hits,
  };
}

// Anur's tool socket, answering from the scenario's doc as the thread's own doc.
const socket = new AnurSocket(await tempDir("anur-bench-s-"));
await socket.start();
const token = socket.issue((_tool, a) => {
  const sec = ((a ?? {}) as { section?: unknown }).section;
  return Promise.resolve(
    typeof sec === "string"
      ? readSection(DOC, FILE, sec, false)
      : { error: "Say which section, by its heading." },
  );
});
const mcp = { socket: socket.path, token };

const sh = (cmd: string, a: string[]) => {
  try {
    return execFileSync(cmd, a, { encoding: "utf8", cwd: import.meta.dirname }).trim();
  } catch {
    return null;
  }
};
/** A package's version, from the package.json above its entry point (not every package exports it). */
const version = async (pkg: string) => {
  let entry: string;
  try {
    entry = desktop.resolve(`${pkg}/package.json`);
  } catch {
    entry = desktop.resolve(pkg);
  }
  for (let d = path.dirname(entry); d !== path.dirname(d); d = path.dirname(d)) {
    const json = await readFile(path.join(d, "package.json"), "utf8").catch(() => null);
    const v = json ? (JSON.parse(json) as { name?: string; version?: string }) : null;
    if (v?.name === pkg) return v.version ?? null;
  }
  return null;
};
const claudePath = await findClaude(await loginPath());
/** What anyone checking the numbers needs: what ran, on what, with which text and scoring. */
const provenance = {
  startedAt: new Date().toISOString(),
  args: process.argv.slice(2),
  modelAlias: args.model,
  commit: sh("git", ["rev-parse", "HEAD"]),
  uncommittedChanges: (sh("git", ["status", "--porcelain"]) ?? "") !== "",
  claudeCode: claudePath ? sh(claudePath, ["--version"]) : null,
  adapter: await version("@agentclientprotocol/claude-agent-acp"),
  acpSdk: await version("@agentclientprotocol/sdk"),
  node: process.version,
  os: `${os.type()} ${os.release()} ${os.arch()}`,
  method: {
    ways,
    checkpoints,
    runs,
    noFork:
      "Claude Code's session fork searches every saved transcript and didn't finish, so each checkpoint replays its turns into fresh chats; a checkpoint's probes share one chat in order.",
    scoring:
      "Text match only, no model grading. Recall: must-appear facts found over those checked. Leak: probes with any never-appear word, over probes that check one; a mention counts even when it rules the thing out.",
    mem0: "v3 add (add-only: corrections stored beside what they correct), one Mem0 user per run and checkpoint, top 10 memories per probe.",
  },
  scenario: {
    doc: DOC,
    turns: TURNS,
    probes: PROBES,
    facts: FACTS.map((f) => ({ ...f, re: { source: f.re.source, flags: f.re.flags } })),
    kept: KEPT,
  },
};
await writeFile(
  path.join(dir, `${stamp}.provenance.json`),
  `${JSON.stringify(provenance, null, 2)}\n`,
);

const agent = await connect(args.model);
type Row = { way: Way; run: number; checkpoint: number } & Done & ReturnType<typeof score>;
const rows: Row[] = [];
const budget = Number(process.env.BENCH_MAX_TOKENS ?? 0);
let spent = 0;
try {
  for (let run = 1; run <= runs; run++)
    for (const way of ways)
      for (const k of checkpoints) {
        if (budget && spent > budget) throw new Error(`Stopped: past ${String(budget)} tokens.`);
        Object.assign(where, { way, run, checkpoint: k });
        const done =
          way === "one-chat"
            ? await oneChat(agent, k)
            : way === "full-context"
              ? await fullContext(agent, k)
              : way === "mem0"
                ? await memory(agent, k, run)
                : await anur(
                    agent,
                    k,
                    way.replace("anur-", "") as "outline" | "full" | "fetch",
                    mcp,
                  );
        spent += context(done.used) + done.used.output;
        const s = score(done.answers, k);
        rows.push({ way, run, checkpoint: k, ...done, ...s });
        process.stdout.write(
          `run ${String(run)} ${way} @${String(k)}: recall ${(s.recall * 100).toFixed(0)}% leak ${(s.leak * 100).toFixed(0)}% why ${s.why ? "yes" : "no"} · ${String(Math.round(context(done.used) / 1000))}k in · ${s.leaks.join(" ") || "no leaks"}\n`,
        );
      }
} finally {
  agent.close();
  socket.close();
}

await writeFile(
  path.join(dir, `${stamp}.json`),
  `${JSON.stringify({ provenance: { ...provenance, models: [...models], finishedAt: new Date().toISOString() }, rows }, null, 2)}\n`,
);
const csv = [
  "way,run,checkpoint,recall,leak,why,prompts,context_tokens,cached_read,output_tokens,reads",
  ...rows.map((r) =>
    [
      r.way,
      r.run,
      r.checkpoint,
      r.recall.toFixed(3),
      r.leak.toFixed(3),
      r.why ? 1 : 0,
      r.prompts,
      context(r.used),
      r.used.cachedRead,
      r.used.output,
      r.reads,
    ].join(","),
  ),
].join("\n");
await writeFile(path.join(dir, `${stamp}.csv`), `${csv}\n`);
process.stdout.write(
  `\nWrote evals/context-bench/results/${stamp}: .json, .csv, .provenance.json, .transcript.jsonl\n`,
);
