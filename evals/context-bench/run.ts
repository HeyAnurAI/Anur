/**
 * The context benchmark (engineering/evals/Context Measurement - Plan): Anur's
 * chats against one long chat and full context, on one seeded doc, scored by
 * text match, with each turn's tokens from Claude Code's own usage.
 *
 *   node evals/context-bench/run.ts [--runs 1] [--ways a,b] [--checkpoints 6,15,30] [--turns 95] [--model claude-sonnet-5-5]
 *
 * --turns past 95 adds more pasted notes and questions: the dilution run.
 * --changes has the person change three decisions at turns 100–120.
 * --locals has two sections each decide their own email time and subject,
 * then asks both the same question: the harm test for mixing sections up.
 * --scenario picks the doc (launch, the default; see scenario.ts SCENARIOS).
 * --planted gives Anur's chats the scenario's kept decisions instead of only
 * what their agents record, as runs before 2026-12-05 did.
 *
 * ways: one-chat, full-context, mem0, anur-default, anur-slim (the default set),
 * and anur-outline, anur-full, anur-fetch when named.
 * mem0 needs MEM0_API_KEY in the environment; without it, that way is left out.
 * It runs the person's own Claude Code, so every run spends their tokens.
 * Every chat runs apart from the person's own setup (../alone.ts), and the model
 * is asked for by full name (../models.ts), so a later run compares with this one.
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
import {
  BUNDLE_RULES,
  buildBundle,
  bundleChange,
  bundlePieces,
  type BundlePiece,
  buildSectionTree,
  type BundleRule,
} from "../../packages/core/src/index.ts";
import { findClaude, loginPath } from "../../packages/desktop/src/agent/find-claude.ts";
import { AnurSocket } from "../../packages/desktop/src/main/threads/anur-socket.ts";
import { readSection } from "../../packages/desktop/src/main/threads/read-section.ts";
import { THINKING_TOOLS } from "../../packages/desktop/src/agent/thinking-tools.ts";
import { alone } from "../alone.ts";
import { aliasNote, gotModel, SONNET } from "../models.ts";
import { tempDir } from "../temp.ts";
import { mem0 } from "./mem0.ts";
import { Decisions, type Paths, type Recorded } from "./decisions.ts";
import { score, type Answer } from "./score.ts";
import {
  keptAt,
  probesFor,
  scenarioNamed,
  turnsFor,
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
    turns: { type: "string", default: "95" },
    changes: { type: "boolean", default: false },
    locals: { type: "boolean", default: false },
    planted: { type: "boolean", default: false },
    scenario: { type: "string", default: "launch" },
    model: { type: "string", default: SONNET },
  },
});
const CHANGED = args.changes;
const LOCAL = args.locals;
const PLANTED = args.planted;
const SC = scenarioNamed(args.scenario);
if (LOCAL && SC.locals.length === 0) throw new Error(`Scenario "${SC.id}" has no --locals turns.`);
if (CHANGED && SC.changes.length === 0)
  throw new Error(`Scenario "${SC.id}" has no --changes turns.`);
const { doc: DOC, file: FILE } = SC;
const TURNS = turnsFor(SC, Number(args.turns), CHANGED, LOCAL);
const PROBES = probesFor(SC, LOCAL);
const WAYS = [
  "one-chat",
  "full-context",
  "mem0",
  "anur-default",
  "anur-slim",
  "anur-outline",
  "anur-full",
  "anur-fetch",
] as const;
type Way = (typeof WAYS)[number];
const MEM0_KEY = process.env.MEM0_API_KEY ?? "";
/** Run unless named: the product's own context, and the same with Claude Code's tools cut down. */
const DEFAULT_WAYS: readonly Way[] = [
  "one-chat",
  "full-context",
  "mem0",
  "anur-default",
  "anur-slim",
];
/** The app's own list for a thinking chat, so anur-slim measures what ships. */
const SLIM_TOOLS = THINKING_TOOLS;
const ways = (args.ways?.split(",") ?? [...DEFAULT_WAYS])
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
const checkpoints = (args.checkpoints?.split(",").map(Number) ?? [...SC.checkpoints]).filter(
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
// The process ID too: two runs started together must never share files.
const stamp = `${new Date().toISOString().replace(/[:.]/g, "-")}-${String(process.pid)}`;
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
    async session(mcp: Mcp = null, tools: readonly string[] | null = null) {
      const s = await conn.agent.request(acp.methods.agent.session.new, {
        cwd,
        // Apart from the person's own setup: their connectors' tools were about 600k
        // tokens on every prompt (2026-12-31), and their decisions reached every way.
        ...alone(tools ? { tools: [...tools] } : {}),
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
      // The model the chat got, as Claude Code names it.
      const option = (
        set.configOptions as {
          id: string;
          currentValue?: unknown;
          options?: { value?: string; name?: string; description?: string }[];
        }[]
      ).find((o) => o.id === "model");
      const picked = option?.currentValue;
      const named = option?.options?.find((o) => o.value === picked);
      const got = [named?.name, named?.description].filter(Boolean).join(" · ");
      if (!gotModel(model, picked, got))
        throw new Error(`Model ${model} wasn't set: ${String(picked)} (${got})`);
      const modelName = got || model;
      if (models.size === 0) process.stderr.write(aliasNote(model, modelName));
      models.add(modelName);
      let used = NONE;
      let last = NONE;
      let lastMs = 0;
      return {
        async ask(prompt: string, kind: "turn" | "probe" = "turn"): Promise<string> {
          const before = text.get(s.sessionId)?.length ?? 0;
          const started = performance.now();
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
          last = turn;
          lastMs = Math.round(performance.now() - started);
          const reply = (text.get(s.sessionId) ?? "").slice(before).trim();
          await record({
            kind,
            session: s.sessionId,
            tools: tools ?? "all",
            model: modelName,
            prompt,
            reply,
            usage: turn,
            ms: lastMs,
          });
          return reply;
        },
        used: () => used,
        /** The last prompt's tokens, and how long its answer took. */
        last: () => last,
        lastMs: () => lastMs,
        reads: () => reads.get(s.sessionId) ?? 0,
        /** Ends the session, so its Claude Code process doesn't stay running. */
        async end() {
          await conn.agent
            .request(acp.methods.agent.session.close, { sessionId: s.sessionId })
            .catch(() => null);
        },
      };
    },
    close() {
      child.kill();
    },
  };
}

type Agent = Awaited<ReturnType<typeof connect>>;
/** A checkpoint's work: the probe replies, all tokens, and the probes' own tokens. */
type Done = {
  answers: Answer[];
  used: Usage;
  probeUsed: Usage[];
  /** How long each probe's answer took, in ms, end to end. */
  probeMs: number[];
  prompts: number;
  reads: number;
  /** Anur, recorded: every decision the agents recorded, settled or waiting. */
  decisions?: Recorded[];
};

const tree = buildSectionTree(DOC, { fileName: FILE });
const paths: Paths = new Map(tree.sections.map((s) => [s.path.at(-1) ?? "", s.path] as const));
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
  const probeUsed: Usage[] = [];
  const probeMs: number[] = [];
  for (const p of PROBES) {
    answers.push({
      probe: p.id,
      reply: await chat.ask(asTurn({ section: p.section, text: p.ask }), "probe"),
    });
    probeUsed.push(chat.last());
    probeMs.push(chat.lastMs());
  }
  await chat.end();
  return {
    answers,
    used: chat.used(),
    probeUsed,
    probeMs,
    prompts: k + 1 + PROBES.length,
    reads: 0,
  };
}

/** Full context: each probe its own fresh chat, with the doc and every turn so far in one prompt. */
async function fullContext(agent: Agent, k: number): Promise<Done> {
  const history = turnsTo(k)
    .map((t, i) => `Turn ${String(i + 1)}. ${asTurn(t)}`)
    .join("\n\n");
  const answers: Answer[] = [];
  const probeUsed: Usage[] = [];
  const probeMs: number[] = [];
  let used = NONE;
  for (const p of PROBES) {
    const chat = await agent.session();
    const reply = await chat.ask(
      `Here is a doc and everything said while planning it. ${ONLY_GIVEN}\n\n${DOC}\n\n---\n\n${history}\n\n---\n\n${asTurn({ section: p.section, text: p.ask })}`,
      "probe",
    );
    answers.push({ probe: p.id, reply });
    probeUsed.push(chat.last());
    probeMs.push(chat.lastMs());
    used = add(used, chat.used());
    await chat.end();
  }
  return { answers, used, probeUsed, probeMs, prompts: PROBES.length, reads: 0 };
}

/**
 * A memory layer: every turn stored in Mem0 as it happens; each probe a fresh
 * chat with the doc and the memories Mem0 finds for it, in place of history.
 */
async function memory(
  agent: Agent,
  k: number,
  run: number,
): Promise<Done & { memories: number; lost: number }> {
  const m = mem0(MEM0_KEY);
  const user = `${benchId}-r${String(run)}-k${String(k)}`;
  // A turn Mem0 won't store after three tries is a turn the memory layer lost: logged, and the run goes on.
  let lost = 0;
  for (const t of turnsTo(k)) {
    try {
      const tries = await m.add(user, asTurn(t));
      await record({ kind: "mem0-add", user, content: asTurn(t), tries, stored: true });
    } catch (e) {
      lost += 1;
      const tries = (e as { tries?: unknown }).tries ?? null;
      await record({
        kind: "mem0-add",
        user,
        content: asTurn(t),
        tries,
        stored: false,
        error: String(e),
      });
    }
  }
  const answers: Answer[] = [];
  const probeUsed: Usage[] = [];
  const probeMs: number[] = [];
  let used = NONE;
  let memories = 0;
  for (const p of PROBES) {
    const searchStarted = performance.now();
    const found = await m.search(user, p.ask);
    const searchMs = Math.round(performance.now() - searchStarted);
    await record({ kind: "mem0-search", user, query: p.ask, found });
    memories += found.length;
    const recalled = found.map((f) => `- ${f.memory}`).join("\n") || "(none)";
    const chat = await agent.session();
    const reply = await chat.ask(
      `Here is a doc, and what you remember from planning it. ${ONLY_GIVEN}\n\n${DOC}\n\n---\n\nWhat you remember:\n${recalled}\n\n---\n\n${asTurn({ section: p.section, text: p.ask })}`,
      "probe",
    );
    answers.push({ probe: p.id, reply });
    probeUsed.push(chat.last());
    // Mem0's search is part of the wait for its answer.
    probeMs.push(searchMs + chat.lastMs());
    used = add(used, chat.used());
    await chat.end();
  }
  return { answers, used, probeUsed, probeMs, prompts: PROBES.length, reads: 0, memories, lost };
}

type Mode = "default" | "slim" | "outline" | "full" | "fetch";
const RULES: Record<Mode, readonly BundleRule[]> = {
  default: BUNDLE_RULES,
  slim: BUNDLE_RULES,
  outline: ["ancestors-own-text", "section-subtree", "doc-outline"],
  full: ["ancestors-own-text", "section-subtree", "doc-full"],
  fetch: ["ancestors-own-text", "section-subtree", "doc-outline", "fetch-hint"],
};

/**
 * Anur: one chat per section, each from its bundle. Every section's chat
 * stays open and turns go in order, so what one chat records reaches the
 * others from the next turn, as in the app; then the probes.
 */
async function anur(agent: Agent, k: number, mode: Mode): Promise<Done> {
  // Modes whose rules hint at reading a section get Anur's tool to read it.
  const fetches = RULES[mode].includes("fetch-hint");
  const rule = fetches ? ONLY_GIVEN_OR_ANUR : ONLY_GIVEN;
  // Recorded: only what the agents record with anur_note_decision. Planted: the scenario's KEPT.
  const decisions = new Decisions(paths);
  const findings = (s: Section, turn: number) =>
    PLANTED
      ? keptAt(SC, turn, CHANGED, LOCAL)
          .filter((f) => f.section === null || f.section === s)
          .map((f) => ({
            claim: f.claim,
            source: null,
            section: f.label ?? f.section ?? "Launch plan",
            by: "person" as const,
            who: "Harshit",
            instead: f.instead,
          }))
      : decisions.keptFor(s, turn);
  const bundle = (s: Section, turn: number) =>
    buildBundle({
      text: DOC,
      tree,
      index: indexOf(s),
      docPath: FILE,
      rules: RULES[mode],
      findings: findings(s, turn),
    });
  // Each ask with the turn it's asked at; probes all at turn k + 1, so none sees what another records.
  const asks = [
    ...turnsTo(k).map((t, i) => ({ section: t.section, text: t.text, turn: i + 1, probe: null })),
    ...PROBES.map((p: Probe) => ({ section: p.section, text: p.ask, turn: k + 1, probe: p.id })),
  ];
  type Chat = Awaited<ReturnType<Agent["session"]>>;
  const chats = new Map<
    Section,
    {
      chat: Chat;
      sent: BundlePiece[] | null;
      said: string[];
      turn: number;
      token: string | null;
    }
  >();
  const byProbe = new Map<string, string>();
  const probeTokens = new Map<string, Usage>();
  const probeTime = new Map<string, number>();
  for (const a of asks) {
    let c = chats.get(a.section);
    if (!c) {
      const state = { said: [] as string[], turn: 0, section: a.section };
      const token = fetches ? issue(a.section, state, decisions) : null;
      const chat = await agent.session(
        token ? { socket: socket.path, token } : null,
        mode === "slim" ? SLIM_TOOLS : null,
      );
      c = Object.assign(state, { chat, sent: null as BundlePiece[] | null, token });
      chats.set(a.section, c);
    }
    c.turn = a.turn;
    c.said.push(a.text);
    // As the app does (threads.ts promptFor): the whole bundle first, then only what changed.
    const now = bundle(a.section, a.turn);
    const change = c.sent === null ? null : bundleChange(now, { sent: c.sent });
    const prompt =
      change === null
        ? `${now.markdown}\n\n---\n\n${rule}\n\n${a.text}`
        : change.kind === "none"
          ? a.text
          : `${change.text}\n\n---\n\n${a.text}`;
    c.sent = bundlePieces(now.blocks);
    const reply = await c.chat.ask(prompt, a.probe ? "probe" : "turn");
    if (a.probe) {
      byProbe.set(a.probe, reply);
      probeTokens.set(a.probe, c.chat.last());
      probeTime.set(a.probe, c.chat.lastMs());
    }
  }
  let used = NONE;
  let readCount = 0;
  for (const c of chats.values()) {
    used = add(used, c.chat.used());
    readCount += c.chat.reads();
    if (c.token) socket.revoke(c.token);
    await c.chat.end();
  }
  if (!PLANTED) await record({ kind: "decisions", decisions: decisions.all });
  return {
    answers: PROBES.map((p) => ({ probe: p.id, reply: byProbe.get(p.id) ?? "" })),
    used,
    probeUsed: PROBES.map((p) => probeTokens.get(p.id) ?? NONE),
    probeMs: PROBES.map((p) => probeTime.get(p.id) ?? 0),
    prompts: asks.length,
    reads: readCount,
    ...(PLANTED ? {} : { decisions: decisions.all }),
  };
}

// Anur's tool socket, answering as the app does from the scenario's doc, one
// token per chat so a tool knows its section. A decision is kept as the app
// keeps it (decisions.ts), or, planted, answered "Recorded." with KEPT in its
// place; the other tools that record answer "Recorded." so the agent goes on.
const RECORDS = new Set([
  "anur_name_thread",
  "anur_note_decision",
  "anur_propose_finding",
  "anur_offer_options",
  "anur_propose_action",
  "anur_set_mark",
]);
const socket = new AnurSocket(await tempDir("anur-bench-s-"));
await socket.start();
type ChatState = { section: Section; turn: number; said: readonly string[] };
const issue = (section: Section, chat: ChatState, decisions: Decisions) =>
  socket.issue(async (tool, a) => {
    if (tool === "anur_note_decision" && !PLANTED) {
      const answer = decisions.note(chat, a);
      await record({ kind: "tool", section, turn: chat.turn, tool, args: a ?? null, answer });
      return answer;
    }
    await record({ kind: "tool", section, turn: chat.turn, tool, args: a ?? null });
    if (tool === "anur_read_section") {
      const sec = ((a ?? {}) as { section?: unknown }).section;
      return typeof sec === "string"
        ? readSection(DOC, FILE, sec, false)
        : { error: "Say which section, by its heading." };
    }
    if (tool === "anur_outline")
      return {
        text: tree.sections
          .map((x) => `${"  ".repeat(x.path.length - 1)}- ${x.path.at(-1) ?? ""}`)
          .join("\n"),
      };
    if (RECORDS.has(tool)) return { text: "Recorded." };
    return { error: "Not available here." };
  });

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
  modelAsked: args.model,
  setup: "every chat apart from the person's own Claude Code setup (evals/alone.ts)",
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
    turns: TURNS.length,
    changes: CHANGED,
    locals: LOCAL,
    decisions: PLANTED
      ? "planted: Anur's chats carry the scenario's kept decisions, as if recorded perfectly"
      : "recorded: Anur's chats carry only what their agents recorded with anur_note_decision and that settled by itself, as the app keeps it; nobody clicks Keep",
    noFork:
      "Claude Code's session fork searches every saved transcript and didn't finish, so each checkpoint replays its turns into fresh chats; a checkpoint's probes share one chat in order.",
    scoring:
      "Text match only, no model grading. Recall: must-appear facts found over those checked. Leak: probes with any never-appear word, over probes that check one; a mention counts even when it rules the thing out.",
    mem0: "v3 add (add-only: corrections stored beside what they correct), one Mem0 user per run and checkpoint, top 10 memories per probe.",
  },
  scenario: {
    id: SC.id,
    title: SC.title,
    file: FILE,
    doc: DOC,
    turns: TURNS,
    probes: PROBES,
    facts: SC.facts.map((f) => ({ ...f, re: { source: f.re.source, flags: f.re.flags } })),
    kept: SC.kept,
    lures: SC.lures,
    changes: CHANGED ? { turns: SC.changes, keptAtEnd: keptAt(SC, TURNS.length + 1, true) } : null,
    locals: LOCAL
      ? { turns: SC.locals, keptAtEnd: keptAt(SC, TURNS.length + 1, CHANGED, true) }
      : null,
    tangents: SC.tangents.map((t) => ({ ...t, re: { source: t.re.source, flags: t.re.flags } })),
  },
};
await writeFile(
  path.join(dir, `${stamp}.provenance.json`),
  `${JSON.stringify(provenance, null, 2)}\n`,
);

const agent = await connect(args.model);

/** What Claude Code alone costs a prompt, before any doc or history: "Reply OK." in an empty chat. */
async function base(tools: readonly string[] | null) {
  Object.assign(where, { way: tools ? "base-slim" : "base", run: 0, checkpoint: 0 });
  const chat = await agent.session(null, tools);
  await chat.ask("Reply OK.");
  await chat.end();
  return context(chat.last());
}
const baseline = { all: await base(null), slim: await base(SLIM_TOOLS) };
await record({ kind: "baseline", ...baseline });

/** A probe's tokens: everything it read, what its way added above Claude Code's own, by type, and its wait. */
const perProbe = (way: Way, used: readonly Usage[], ms: readonly number[]) => {
  const n = Math.max(1, used.length);
  const total = used.reduce((t, u) => t + context(u), 0) / n;
  const own = way === "anur-slim" ? baseline.slim : baseline.all;
  const mean = (pick: (u: Usage) => number) =>
    Math.round(used.reduce((t, u) => t + pick(u), 0) / n);
  const sorted = [...ms].sort((a, b) => a - b);
  return {
    probeTokens: Math.round(total),
    probeTokensAboveBase: Math.round(total - own),
    /** Mean a probe, by type: uncached input, cache reads, cache writes, output. */
    probeByType: {
      input: mean((u) => u.input),
      cachedRead: mean((u) => u.cachedRead),
      cachedWrite: mean((u) => u.cachedWrite),
      output: mean((u) => u.output),
    },
    /** Median seconds a probe waited for its answer, end to end. */
    probeSeconds: sorted.length ? (sorted[Math.floor((sorted.length - 1) / 2)] ?? 0) / 1000 : 0,
  };
};
type Row = { way: Way; run: number; checkpoint: number } & Done &
  ReturnType<typeof score> &
  ReturnType<typeof perProbe>;
const rows: Row[] = [];
const failed: { way: Way; run: number; checkpoint: number; error: string }[] = [];
const budget = Number(process.env.BENCH_MAX_TOKENS ?? 0);
let spent = 0;
try {
  for (let run = 1; run <= runs; run++)
    for (const way of ways)
      for (const k of checkpoints) {
        if (budget && spent > budget) throw new Error(`Stopped: past ${String(budget)} tokens.`);
        Object.assign(where, { way, run, checkpoint: k });
        let done: Done;
        try {
          done =
            way === "one-chat"
              ? await oneChat(agent, k)
              : way === "full-context"
                ? await fullContext(agent, k)
                : way === "mem0"
                  ? await memory(agent, k, run)
                  : await anur(agent, k, way.replace("anur-", "") as Mode);
        } catch (e) {
          // One way failing, such as Mem0's service, leaves the rest of the run standing.
          const error = e instanceof Error ? e.message : String(e);
          failed.push({ way, run, checkpoint: k, error });
          await record({ kind: "error", error });
          process.stdout.write(`run ${String(run)} ${way} @${String(k)}: failed: ${error}\n`);
          continue;
        }
        spent += context(done.used) + done.used.output;
        const s = score(SC, done.answers, k, CHANGED, LOCAL);
        const t = perProbe(way, done.probeUsed, done.probeMs);
        rows.push({ way, run, checkpoint: k, ...done, ...s, ...t });
        // Scores as they come, so a stopped run keeps them too.
        await appendFile(
          path.join(dir, `${stamp}.rows.jsonl`),
          `${JSON.stringify({ way, run, checkpoint: k, ...done, ...s, ...t })}\n`,
        );
        const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
        process.stdout.write(
          `run ${String(run)} ${way} @${String(k)}: recall ${pct(s.recall)} · bleed ${pct(s.bleed)} · exposed ${pct(s.exposure)} · proposed ${pct(s.proposed)} · why ${s.why ? "yes" : "no"} · ${String(Math.round(t.probeTokens / 1000))}k a probe (${String(Math.round(t.probeTokensAboveBase / 1000))}k above base) · ${t.probeSeconds.toFixed(1)}s an answer · ${String(Math.round(context(done.used) / 1000))}k all · ${s.proposals.join(" ") || "nothing proposed"}${CHANGED ? ` · stale ${s.stale.join(" ") || "none"} · both ${s.both.join(" ") || "none"}` : ""}${LOCAL || SC.lures.length ? ` · confused ${s.confused.join(" ") || "none"} · mixed ${s.mixed.join(" ") || "none"}` : ""}\n`,
        );
      }
} finally {
  agent.close();
  socket.close();
}

await writeFile(
  path.join(dir, `${stamp}.json`),
  `${JSON.stringify({ provenance: { ...provenance, baseline, models: [...models], finishedAt: new Date().toISOString() }, failed, rows }, null, 2)}\n`,
);
const csv = [
  "way,run,checkpoint,recall,bleed,exposure,proposed,why,probe_tokens,probe_tokens_above_base,probe_input,probe_cached_read,probe_cached_write,probe_output,probe_seconds,prompts,context_tokens,cached_read,output_tokens,reads",
  ...rows.map((r) =>
    [
      r.way,
      r.run,
      r.checkpoint,
      r.recall.toFixed(3),
      r.bleed.toFixed(3),
      r.exposure.toFixed(3),
      r.proposed.toFixed(3),
      r.why ? 1 : 0,
      r.probeTokens,
      r.probeTokensAboveBase,
      r.probeByType.input,
      r.probeByType.cachedRead,
      r.probeByType.cachedWrite,
      r.probeByType.output,
      r.probeSeconds,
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
