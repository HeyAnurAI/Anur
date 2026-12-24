import { DRAFTED, draftCall, draftWrite } from "./draft-write.ts";
import { hideOlder, modelName, newestOfIds } from "./latest-models.ts";
import { kiroContext } from "./kiro-context.ts";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { Readable, Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import { AGENTS, copiesNeverAsk, type AgentId } from "../shared/agents.ts";
import { patchFiles } from "./hook-rules.ts";
import type { AgentAdapter } from "./adapters.ts";
import { checkedIn, hookSaw, toolsSeen } from "./check-log.ts";
import type { Launch } from "./adapters.ts";
import type {
  AgentAuth,
  AgentVersions,
  SessionOption,
  SessionSpec,
  ToHost,
  ToMain,
  ToolState,
} from "./protocol.ts";
import { selfTest } from "./self-test.ts";
import { usageLimit } from "@anur/core";

/**
 * The agent host (task 3.1): Anur as an ACP client of the person's own
 * agents, one session per thread. It speaks ACP to every agent the same
 * way; each agent's adapter says how to start it and how to give it Anur's
 * guard. It runs in its own utilityProcess; main sends it `ToHost` messages
 * and routes its `ToMain` ones.
 *
 * Threads run only while the thread check passes (3.2): the hook passes its
 * sample calls before an agent connects, every session's start hook checks
 * in before the first prompt, and every tool call the agent reports as done
 * passed through the hook. A miss stops the turn and that agent's threads,
 * until the check passes again.
 */

export type HostEnv = {
  /** A Node to run the hook's self-test with: Electron itself, run as Node. */
  node: string;
  nodeEnv: Record<string, string>;
  /** Anur's hook program, which the self-test runs before an agent connects. */
  hook: string;
  /** The agents Anur can drive, by ID. */
  adapters: Partial<Record<AgentId, AgentAdapter>>;
};

type Turn = { thread: string; turn: string };

type Connected = {
  kind: "connected";
  conn: acp.ClientConnection;
  child: ChildProcess;
  versions: AgentVersions;
  /** How it was started, for running its sign-ins the same way. */
  launch: Launch;
  /** The sign-ins its adapter offered at initialize: arguments to its own command. */
  signIns: { id: string; name: string; description: string | null; args: string[] }[];
  /** Whether the agent deletes a session on request: Kiro keeps every one it opened otherwise. */
  deletes: boolean;
  /** Whether the agent reaches an MCP server by URL (34.10). */
  httpMcp: boolean;
  /** The models its own list offers, for an agent whose choices can carry one it no longer runs (Codex). */
  models: readonly string[] | null;
};

type ConnectionState =
  { kind: "connecting"; ready: Promise<boolean> } | Connected | { kind: "failed"; reason: string };

/** How long a session stays after its last turn before the limit may close it; checks can shorten it. */
const QUIET_MS = Number(process.env.ANUR_SESSION_QUIET_MS ?? 2 * 60 * 1000);
/**
 * A session no one has used this long closes even under the limit: each is a
 * Claude Code process holding hundreds of MB, and on an 8 GB Mac a handful
 * idle push the window's drawing into swap. It resumes on the thread's next message.
 */
const IDLE_MS = Number(process.env.ANUR_SESSION_IDLE_MS ?? 15 * 60 * 1000);

/**
 * Which live sessions to close (13.3): every one idle past `idleMs`, then, to
 * get back to the limit, the ones idle longest. Never one with a turn running
 * or one that finished a turn within the quiet spell, since background work
 * it started may still run.
 */
export function sessionsToClose(
  live: readonly string[],
  busy: ReadonlySet<string>,
  lastUsed: ReadonlyMap<string, number>,
  limit: number,
  now: number,
  quietMs: number,
  idleMs = Infinity,
): string[] {
  const idle = (t: string) => now - (lastUsed.get(t) ?? 0);
  const closable = live
    .filter((t) => !busy.has(t) && idle(t) >= quietMs)
    .sort((a, b) => (lastUsed.get(a) ?? 0) - (lastUsed.get(b) ?? 0));
  const stale = closable.filter((t) => idle(t) >= idleMs).length;
  const over = Math.max(0, live.length - limit);
  return closable.slice(0, Math.max(stale, over));
}

export class AgentHost {
  /** One connection per agent, started when a thread first needs it. */
  private readonly agents = new Map<AgentId, ConnectionState>();
  /** Each thread's live session, and the agent it runs on. */
  private readonly sessions = new Map<string, { agent: AgentId; id: string; mcp: string }>();
  /** The turn running in each session, so updates reach the right thread. */
  private readonly running = new Map<string, Turn>();
  private readonly permissions = new Map<string, (option: string | null) => void>();
  /** Past this many live sessions, idle ones close; each reopens on its thread's next message (13.3). */
  private limit = 8;
  /** When each thread last started or finished a turn, to close the longest idle first. */
  private readonly lastUsed = new Map<string, number>();
  /** Spare sessions opened ahead, not yet taken by a thread's first message. */
  private readonly warmed = new Set<string>();
  /** Each session's mode and model as last reported, to repeat when a spare is taken. */
  private readonly lastOptions = new Map<string, SessionOption[]>();
  /** Probe sessions waiting for the agent's later word on their choices. */
  private readonly probeWaits = new Map<string, (raw: unknown) => void>();
  /** A tools probe's session, waiting on Claude Code's init with its MCP servers (38.26). */
  private readonly initWaits = new Map<string, (servers: unknown) => void>();
  /** Tools probes' sessions, gone: Kiro's late reports on them are dropped. */
  private readonly probed = new Set<string>();
  /** Choices said of a session no thread holds yet, as of a probe's before its answer. */
  private readonly unclaimed = new Map<string, unknown>();
  /** Each Kiro session's context as it last said it, in or out of a turn. */
  private readonly contextSaid = new Map<string, { used: number; size: number }>();
  /** Sessions that compacted while no turn ran: told with their next turn. */
  private readonly compactedIdle = new Set<string>();
  /** Each session's choices as it last said them itself: newer than what opening it answered. */
  private readonly said = new Map<string, unknown>();
  /** Spare sessions still opening. */
  private readonly warming = new Set<string>();
  /** Each session's hook log, to match its tool calls against. */
  private readonly hookLogs = new Map<string, string>();
  /** Calls under way that their agent's hook sees first, for an agent that says which (`hooked`). */
  private readonly hookedCalls = new Set<string>();
  /** Each session's working copies, and whether its agent's copies never ask (Grok, Copilot, OpenCode, Antigravity). */
  private readonly copiesOf = new Map<string, { dir: string; never: boolean }>();
  /** Each Kiro session's MCP servers and their state, as Kiro last reported them. */
  private readonly mcpStates = new Map<string, Map<string, string>>();
  /** Tool calls each Kiro session finished, matched by count against the hook log. */
  private readonly callsDone = new Map<string, number>();
  /** Each thread's chosen mode and model, applied to its session whenever one starts. */
  private readonly chosen = new Map<string, Map<string, string>>();
  /** A sign-in running for an agent. */
  private readonly signingIn = new Map<AgentId, ChildProcess>();

  constructor(
    private readonly send: (m: ToMain) => void,
    private readonly env: HostEnv,
  ) {
    // A session past the limit that was still busy closes once it has gone quiet.
    setInterval(() => {
      void this.trim();
    }, 60_000).unref();
  }

  /** Every agent's process ended, as when Anur Connect quits: none is left running alone. */
  stopAll(): void {
    for (const id of this.agents.keys()) this.connected(id)?.child.kill();
    for (const child of this.signingIn.values()) child.kill();
  }

  handle(m: ToHost): void {
    switch (m.type) {
      case "connect":
        void this.connect(m.agent);
        return;
      case "probe":
        void this.probe(m.agent, m.cwd, m.picks ?? [], m.request);
        return;
      case "tools":
        void this.tools(m.agent, m.cwd, m.request);
        return;
      case "auth":
        void this.auth(m.agent);
        return;
      case "sign-in":
        this.signIn(m.agent, m.method);
        return;
      case "sign-in-cancel":
        this.signingIn.get(m.agent)?.kill();
        return;
      case "prompt":
        void this.prompt(m.spec, m.turn, m.text);
        return;
      case "cancel":
        void this.cancel(m.thread);
        return;
      case "permission":
        this.permissions.get(m.request)?.(m.option);
        this.permissions.delete(m.request);
        return;
      case "close":
        // The thread is gone: its running turn stops and its session ends in the agent (13.5).
        if (this.warmed.has(m.thread)) void this.closeWarm(m.thread);
        else void this.endSession(m.thread, true);
        this.chosen.delete(m.thread);
        this.lastOptions.delete(m.thread);
        return;
      case "limit":
        this.limit = Math.max(1, Math.floor(m.max));
        void this.trim();
        return;
      case "warm":
        void this.warm(m.spec);
        return;
      case "option":
        void this.setOption(m.thread, m.id, m.value);
        return;
    }
  }

  private connected(agent: AgentId): Connected | null {
    const s = this.agents.get(agent);
    return s?.kind === "connected" ? s : null;
  }

  /** Start the agent's adapter once; later calls wait for the same start. */
  connect(agent: AgentId): Promise<boolean> {
    const s = this.agents.get(agent);
    if (s?.kind === "connected") return Promise.resolve(true);
    if (s?.kind === "connecting") return s.ready;
    const ready = this.start(agent).then(
      (ok) => ok,
      (e: unknown) =>
        this.fail(agent, `The agent didn't start: ${e instanceof Error ? e.message : String(e)}`),
    );
    this.agents.set(agent, { kind: "connecting", ready });
    return ready;
  }

  private fail(agent: AgentId, reason: string): false {
    this.agents.set(agent, { kind: "failed", reason });
    this.send({ type: "status", id: agent, connected: false, reason, agent: null });
    return false;
  }

  private async start(agent: AgentId): Promise<boolean> {
    const adapter = this.env.adapters[agent];
    if (!adapter)
      return this.fail(agent, AGENTS[agent].why ?? `${AGENTS[agent].name} can't run threads yet.`);
    const failed = selfTest(this.env.node, this.env.nodeEnv, this.env.hook, adapter.hookFlavor);
    if (failed)
      return this.fail(
        agent,
        `Threads are off: Anur's safety check failed, because ${failed}. Nothing was sent to the agent.`,
      );
    const launch = await adapter.launch();
    if ("fail" in launch) return this.fail(agent, launch.fail);
    const child = spawn(launch.command, launch.args, {
      env: { ...process.env, ...launch.env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-4000);
    });
    child.on("exit", (code) => {
      if (this.connected(agent)?.child !== child) return;
      this.dropSessions(agent);
      this.fail(
        agent,
        `The agent stopped (exit ${String(code)}). ${stderr.trim().split("\n").at(-1) ?? ""}`,
      );
    });
    const stream = acp.ndJsonStream(
      Writable.toWeb(child.stdin) as WritableStream<Uint8Array>,
      Readable.toWeb(child.stdout) as unknown as ReadableStream<Uint8Array>,
    );
    const app = acp
      .client({ name: "anur" })
      .onNotification(acp.methods.client.session.update, ({ params }) => {
        this.onUpdate(agent, params);
      })
      .onRequest(acp.methods.client.session.requestPermission, ({ params }) =>
        this.askPermission(params),
      )
      // Kiro's MCP servers connect in the background; it reports each one's state.
      .onNotification(
        "_kiro/mcp/status",
        (raw: unknown) => raw,
        ({ params }) => {
          const p = params as { sessionId?: unknown; servers?: unknown };
          if (typeof p.sessionId !== "string" || !Array.isArray(p.servers)) return;
          if (this.probed.has(p.sessionId)) return;
          const states = new Map<string, string>();
          for (const s of p.servers as { name?: unknown; status?: unknown }[])
            if (typeof s.name === "string" && typeof s.status === "string")
              states.set(s.name, s.status);
          this.mcpStates.set(p.sessionId, states);
        },
      )
      // Claude Code's own messages, asked for only by a tools probe: its init lists its MCP servers.
      .onNotification(
        "_claude/sdkMessage",
        (raw: unknown) => raw,
        ({ params }) => {
          const p = params as { sessionId?: unknown; message?: Record<string, unknown> };
          const m = p.message;
          if (typeof p.sessionId === "string" && m?.type === "system" && m.subtype === "init")
            this.initWaits.get(p.sessionId)?.(m.mcp_servers);
        },
      )
      // ACP's auth extension is unstable, so it is called by name.
      .onNotification(
        "auth/status_update",
        (raw: unknown) => raw,
        ({ params }) => {
          this.sendAuth(agent, params);
        },
      );
    const conn = app.connect(stream);
    const init = await conn.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      // No client file system or terminal: the agent uses its own tools at full power.
      // Sign-ins are run by Anur as commands, so the adapter lists them (3.16).
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
        auth: { terminal: true },
        // ACP's compaction updates, so Anur hears when the agent compacts and sends the bundle again.
        session: { compaction: {} },
        ...(adapter.clientMeta ? { _meta: adapter.clientMeta } : {}),
      },
    });
    // An agent whose guard it must take up itself, as Codex its hooks: asked now, before any session.
    const ready = adapter.ready
      ? await adapter
          .ready((method, params) => conn.agent.request(method, params as Record<string, unknown>))
          .catch((e: unknown) => ({
            fail: `Anur's hook couldn't be checked: ${e instanceof Error ? e.message : String(e)}`,
          }))
      : null;
    if (ready) {
      child.kill();
      return ready === "again" ? this.start(agent) : this.fail(agent, ready.fail);
    }
    // Asked once: a failure only means its choices are shown as it gives them.
    const models = adapter.models
      ? await adapter
          .models((method, params) => conn.agent.request(method, params as Record<string, unknown>))
          .catch(() => null)
      : null;
    const signIns = (init.authMethods ?? []).flatMap((m) => {
      const raw = m as {
        id?: unknown;
        name?: unknown;
        description?: unknown;
        type?: unknown;
        args?: unknown;
      };
      return raw.type === "terminal" && typeof raw.id === "string" && Array.isArray(raw.args)
        ? [
            {
              id: raw.id,
              name: typeof raw.name === "string" ? raw.name : raw.id,
              description: typeof raw.description === "string" ? raw.description.trim() : null,
              args: raw.args.filter((a): a is string => typeof a === "string"),
            },
          ]
        : [];
    });
    const versions = {
      agent: launch.version ?? init.agentInfo?.version ?? "unknown",
      adapter: adapter.adapterVersion,
    };
    const deletes = !!init.agentCapabilities?.sessionCapabilities?.delete;
    const httpMcp = !!init.agentCapabilities?.mcpCapabilities?.http;
    this.agents.set(agent, {
      kind: "connected",
      conn,
      child,
      versions,
      launch,
      signIns,
      deletes,
      httpMcp,
      models,
    });
    this.send({ type: "status", id: agent, connected: true, reason: null, agent: versions });
    return true;
  }

  /**
   * A session opened ahead for a thread that doesn't exist yet: the thread's
   * first message then skips the session's start (about a third of a second).
   * Main reserves the thread's ID and sends its spec; nothing runs in it.
   */
  private async warm(spec: SessionSpec): Promise<void> {
    if (this.sessions.has(spec.thread)) return;
    if (!(await this.connect(spec.agent))) return;
    const c = this.connected(spec.agent);
    if (!c) return;
    this.warming.add(spec.thread);
    try {
      await this.session(c, spec);
      this.warmed.add(spec.thread);
    } catch {
      // The thread's first message opens its session, as before.
      this.sessions.delete(spec.thread);
    } finally {
      this.warming.delete(spec.thread);
    }
  }

  /** A spare session no thread took: closed, so its agent process ends. */
  private async closeWarm(thread: string): Promise<void> {
    const live = this.sessions.get(thread);
    this.warmed.delete(thread);
    const c = live ? this.connected(live.agent) : null;
    // Never used: nothing in it to keep, so it leaves the agent's own list of chats too.
    if (live && c) await this.discard(c, live.id);
  }

  /**
   * Close a session no message was ever sent in, and delete it where the
   * agent can: Kiro saves each one it opens, and would list them as empty
   * "New Session" chats in its own history.
   */
  private async discard(c: Connected, sessionId: string): Promise<void> {
    await c.conn.agent
      .request(acp.methods.agent.session.close, { sessionId })
      .catch(() => undefined);
    if (c.deletes)
      await c.conn.agent
        .request(acp.methods.agent.session.delete, { sessionId })
        .catch(() => undefined);
  }

  /** Live sessions, not counting spares opened ahead. */
  private liveThreads(): string[] {
    return [...this.sessions.keys()].filter((t) => !this.warmed.has(t));
  }

  private report(): void {
    this.send({ type: "sessions", live: this.liveThreads().length });
  }

  /**
   * The agent's process is gone, and every session in it: a running turn
   * ends, and each thread's next message opens its session again.
   */
  private dropSessions(agent: AgentId): void {
    for (const [thread, live] of this.sessions) {
      if (live.agent !== agent) continue;
      const t = this.running.get(live.id);
      if (t) this.send({ type: "error", thread, turn: t.turn, message: "The agent stopped." });
      this.running.delete(live.id);
      this.sessions.delete(thread);
      this.warmed.delete(thread);
    }
    this.report();
  }

  /**
   * End a thread's session in its agent: its turn cancelled first when asked,
   * as when the thread closes. Its ID stays in the thread, so it can resume.
   */
  private async endSession(thread: string, cancelTurn: boolean): Promise<void> {
    const live = this.sessions.get(thread);
    this.sessions.delete(thread);
    this.lastUsed.delete(thread);
    this.report();
    const c = live ? this.connected(live.agent) : null;
    if (!live || !c) return;
    if (cancelTurn && this.running.has(live.id)) await this.cancelSession(thread, live, c);
    await c.conn.agent
      .request(acp.methods.agent.session.close, { sessionId: live.id })
      .catch(() => undefined);
  }

  /**
   * Close sessions idle past IDLE_MS, and past the limit the ones idle longest. A session with a turn
   * running, or one that finished within the quiet spell, stays: background
   * work it started may still be going.
   */
  private async trim(now = Date.now()): Promise<void> {
    const busy = new Set([...this.running.values()].map((t) => t.thread));
    const close = sessionsToClose(
      this.liveThreads(),
      busy,
      this.lastUsed,
      this.limit,
      now,
      QUIET_MS,
      IDLE_MS,
    );
    for (const thread of close) await this.endSession(thread, false);
  }

  private async session(c: Connected, spec: SessionSpec): Promise<string> {
    // A spare still opening: wait for it rather than open a second session.
    for (let i = 0; i < 100 && this.warming.has(spec.thread); i++)
      await new Promise((r) => setTimeout(r, 50));
    const kept = this.sessions.get(spec.thread);
    // Opened with other tools than this message brings: Anur Connect gives each message its
    // own pass to the map, and the kept session would call with one it no longer takes.
    // So it ends, and resumes here with this message's tools.
    if (kept && mustReopen(kept, spec, this.warmed.has(spec.thread))) {
      await this.endSession(spec.thread, false);
      spec = { ...spec, resume: spec.resume ?? kept.id };
    }
    const live = this.sessions.get(spec.thread);
    if (live?.agent === spec.agent) {
      if (this.warmed.delete(spec.thread))
        // The spare is this thread's now: main records its session, as for a new one.
        this.send({
          type: "session",
          thread: spec.thread,
          session: live.id,
          agent: spec.agent,
          event: "started",
        });
      // Its mode and model, which main didn't hear while no thread had this ID.
      const options = this.lastOptions.get(spec.thread);
      if (options) this.send({ type: "options", thread: spec.thread, options });
      return live.id;
    }
    const adapter = this.env.adapters[spec.agent];
    if (!adapter) throw new Error(`${AGENTS[spec.agent].name} can't run threads yet.`);
    const meta = adapter.sessionMeta(spec.guard, spec.tools ?? null, {
      system: spec.system ?? null,
      allow: spec.allow ?? null,
      bare: spec.bare === true,
    });
    const { conn } = c;
    if (spec.mcp && "url" in spec.mcp && !c.httpMcp)
      throw new Error(`${AGENTS[spec.agent].name} can't reach Anur's tools by URL.`);
    if (spec.resume) {
      let loaded: unknown;
      try {
        loaded = await conn.agent.request(acp.methods.agent.session.load, {
          sessionId: spec.resume,
          cwd: spec.cwd,
          mcpServers: mcpOf(spec),
          ...adapter.sessionParams?.(spec.guard),
          _meta: meta,
        });
      } catch {
        throw new ResumeFailed();
      }
      await this.opened(
        conn,
        spec,
        spec.resume,
        (loaded as { configOptions?: unknown } | null)?.configOptions ?? null,
      );
      this.send({
        type: "session",
        thread: spec.thread,
        session: spec.resume,
        agent: spec.agent,
        event: "resumed",
      });
      return spec.resume;
    }
    const created = await conn.agent
      .request(acp.methods.agent.session.new, {
        cwd: spec.cwd,
        mcpServers: mcpOf(spec),
        ...adapter.sessionParams?.(spec.guard),
        _meta: meta,
      })
      .catch((e: unknown) => {
        throw signInRequired(e) ? new SignInRequired() : e;
      });
    await this.opened(conn, spec, created.sessionId, created.configOptions ?? null);
    this.send({
      type: "session",
      thread: spec.thread,
      session: created.sessionId,
      agent: spec.agent,
      event: "started",
    });
    return created.sessionId;
  }

  /**
   * A session is open: its start hook must have checked in, or the hooks
   * aren't running and the thread must not start. Then the thread's chosen
   * mode and model are set.
   */
  private async opened(
    conn: acp.ClientConnection,
    spec: SessionSpec,
    sessionId: string,
    options: unknown,
  ): Promise<void> {
    const adapter = this.env.adapters[spec.agent];
    await adapter?.bindSession?.(sessionId, spec.guard);
    // Kiro and Copilot run their start hook with the session's first prompt, not
    // before: its check-in is checked with each finished tool call instead (matchCall).
    const later = adapter?.startsOnPrompt === true;
    if (!later && !(await checkedIn(adapter?.startLog ?? spec.hookLog, sessionId))) {
      await conn.agent
        .request(acp.methods.agent.session.close, { sessionId })
        .catch(() => undefined);
      throw new CheckFailed(
        "Anur's hook didn't check in when the session started, so the thread can't keep other threads out. A setting may turn hooks off, such as disableAllHooks or allowManagedHooksOnly.",
      );
    }
    this.sessions.set(spec.thread, { agent: spec.agent, id: sessionId, mcp: mcpKey(spec) });
    this.lastUsed.set(spec.thread, Date.now());
    this.report();
    void this.trim();
    this.hookLogs.set(sessionId, spec.hookLog);
    this.copiesOf.set(sessionId, { dir: spec.guard.copies, never: copiesNeverAsk(spec.agent) });
    // Kiro connects MCP servers after the session opens: Anur's tools must be there first.
    if (spec.agent === "kiro" && spec.mcp) await this.mcpReady(sessionId, "anur");
    // Kiro opens with a lone "Auto" and lists its models a moment later, often while its
    // MCP servers were still connecting above: that list is the newer word, not the "Auto".
    let raw = newestChoices(options, this.said.get(sessionId));
    raw = await this.offModel(conn, spec.agent, sessionId, raw);
    let current = this.choices(spec.agent, raw);
    for (const [id, value] of this.chosen.get(spec.thread) ?? []) {
      // Only a choice this agent offers: a chat moved from Claude Code to Kiro keeps none of Claude's.
      if (!offers(raw, id, value)) continue;
      const res = await conn.agent
        .request(acp.methods.agent.session.setConfigOption, { sessionId, configId: id, value })
        .catch(() => null);
      if (res) {
        raw = res.configOptions;
        current = this.choices(spec.agent, raw);
      }
    }
    this.lastOptions.set(spec.thread, current);
    this.send({ type: "options", thread: spec.thread, options: current });
  }

  /** An agent's choices as the pickers show them: only the models its own list offers. */
  private choices(agent: AgentId, raw: unknown): SessionOption[] {
    return optionsOf(offeredOnly(raw, this.connected(agent)?.models ?? null));
  }

  /**
   * A session opened on a model its agent no longer offers, as Codex opens on the one
   * the person's config names, is moved to the first it does: its turns would fail.
   */
  private async offModel(
    conn: acp.ClientConnection,
    agent: AgentId,
    sessionId: string,
    raw: unknown,
  ): Promise<unknown> {
    const move = staleModel(raw, this.connected(agent)?.models ?? null);
    if (!move) return raw;
    const res = await conn.agent
      .request(acp.methods.agent.session.setConfigOption, {
        sessionId,
        configId: move.id,
        value: move.value,
      })
      .catch(() => null);
    return res ? res.configOptions : raw;
  }

  /**
   * The agent's mode and model choices, before any thread has a session: a
   * session is opened and closed again at once. No prompt is sent, so no
   * model runs and no tool can be called.
   */
  private async probe(
    agent: AgentId,
    cwd: string,
    picks: { id: string; value: string }[] = [],
    request?: string,
  ): Promise<void> {
    const answer = (options: SessionOption[]) => {
      this.send({ type: "agent-options", agent, options, ...(request ? { request } : {}) });
    };
    // None read (not connected, or not signed in yet): said, so the next ask reads again.
    const c = (await this.connect(agent)) ? this.connected(agent) : null;
    if (!c) {
      answer([]);
      return;
    }
    let sessionId: string | null = null;
    try {
      // Kiro, freshly started, answers before it has listed its models: a lone
      // "Auto", the full list following as an update. Wait for it, a while.
      let later: (raw: unknown) => void = () => undefined;
      const update = new Promise<unknown>((resolve) => {
        later = resolve;
      });
      const s = await c.conn.agent.request(acp.methods.agent.session.new, { cwd, mcpServers: [] });
      sessionId = s.sessionId;
      this.probeWaits.set(s.sessionId, later);
      let options: unknown = s.configOptions ?? null;
      const early = this.unclaimed.get(s.sessionId);
      this.unclaimed.delete(s.sessionId);
      if (provisional(options) && early !== undefined && !provisional(early)) options = early;
      if (provisional(options))
        options =
          (await Promise.race([update, new Promise((r) => setTimeout(r, 8000))])) ?? options;
      options = await this.offModel(c.conn, agent, s.sessionId, options);
      // Kiro offers effort only once a model other than auto is set: set the picks, read what follows.
      for (const { id, value } of picks) {
        if (!offers(options, id, value)) continue;
        const res = await c.conn.agent
          .request(acp.methods.agent.session.setConfigOption, {
            sessionId: s.sessionId,
            configId: id,
            value,
          })
          .catch(() => null);
        if (res) options = res.configOptions;
      }
      answer(this.choices(agent, options));
    } catch {
      // Signed out, say: the choices come with the next ask, or the thread's first session.
      answer([]);
    } finally {
      if (sessionId) {
        this.probeWaits.delete(sessionId);
        await this.discard(c, sessionId);
      }
    }
  }

  /**
   * The agent's MCP servers and their states (38.26), from a throwaway session, so a plan
   * can say before it starts that a task's tool needs sign-in. Claude Code says them in the
   * init of a turn: `/mcp`, which its adapter answers itself, with no model call. Kiro says
   * them as its servers connect. Other agents: none known.
   */
  private async tools(agent: AgentId, cwd: string, request: string): Promise<void> {
    const answer = (tools: ToolState[]) => {
      this.send({ type: "agent-tools", agent, tools, request });
    };
    // An app eval's tools (ANUR_CHECK_TOOLS, as Claude Code's init lists them), so it can't hang on this Mac's sign-ins.
    const given = process.env.ANUR_SCREENSHOT ? process.env.ANUR_CHECK_TOOLS : undefined;
    if (given) {
      answer(claudeTools(JSON.parse(given)));
      return;
    }
    // Only Claude Code and Kiro say their servers' states: no other agent is started for it.
    const kiro = this.env.adapters[agent]?.hookFlavor === "kiro";
    if (!kiro && agent !== "claude-code") {
      answer([]);
      return;
    }
    const c = (await this.connect(agent)) ? this.connected(agent) : null;
    if (!c) {
      answer([]);
      return;
    }
    let sessionId: string | null = null;
    try {
      const s = await c.conn.agent.request(acp.methods.agent.session.new, {
        cwd,
        mcpServers: [],
        ...(kiro
          ? {}
          : {
              _meta: { claudeCode: { emitRawSDKMessages: [{ type: "system", subtype: "init" }] } },
            }),
      });
      sessionId = s.sessionId;
      if (kiro) {
        // Its servers connect in the background: wait for those still connecting, a while.
        for (let i = 0; i < 60; i++) {
          const states = this.mcpStates.get(s.sessionId);
          if (states && states.size > 0 && ![...states.values()].includes("connecting")) break;
          await new Promise((r) => setTimeout(r, 100));
        }
        answer(kiroTools(this.mcpStates.get(s.sessionId)));
        return;
      }
      const id = s.sessionId;
      const conn = c.conn;
      const ask = async (): Promise<unknown> => {
        const init = new Promise<unknown>((resolve) => {
          this.initWaits.set(id, resolve);
        });
        // Its init comes before the turn ends; a turn that ends without one, or fails, waits no more.
        const ended = conn.agent
          .request(acp.methods.agent.session.prompt, {
            sessionId: id,
            prompt: [{ type: "text", text: "/mcp" }],
          })
          .then(
            () => new Promise((r) => setTimeout(r, 300)),
            () => undefined,
          )
          .then(() => null);
        return Promise.race([init, ended, new Promise((r) => setTimeout(r, 8000))]);
      };
      // Its claude.ai connectors are listed a moment after the session opens: ask again,
      // a second apart, until they are, three times at most.
      let servers = await ask();
      for (
        let n = 0;
        n < 2 && !claudeTools(servers).some((t) => /^claude\.ai\s/i.test(t.name));
        n++
      ) {
        await new Promise((r) => setTimeout(r, 1000));
        servers = await ask();
      }
      answer(claudeTools(servers));
    } catch {
      answer([]);
    } finally {
      if (sessionId) {
        this.initWaits.delete(sessionId);
        this.probed.add(sessionId);
        this.mcpStates.delete(sessionId);
        await this.discard(c, sessionId);
      }
    }
  }

  /** Whether the agent is signed in, with the sign-ins it offers. */
  private async auth(agent: AgentId): Promise<void> {
    if (!(await this.connect(agent))) return;
    const c = this.connected(agent);
    if (!c) return;
    const res = await c.conn.agent.request("auth/status", {}).catch(() => ({ state: "unknown" }));
    this.sendAuth(agent, res);
  }

  private sendAuth(agent: AgentId, raw: unknown): void {
    const c = this.connected(agent);
    const r = raw as { state?: unknown; accounts?: { label?: unknown; email?: unknown }[] };
    const state =
      r.state === "authenticated" || r.state === "unauthenticated" ? r.state : "unknown";
    const a = r.accounts?.[0];
    const auth: AgentAuth = {
      state,
      account:
        typeof a?.email === "string" ? a.email : typeof a?.label === "string" ? a.label : null,
      methods: (c?.signIns ?? []).map(({ id, name, description }) => ({ id, name, description })),
    };
    this.send({ type: "auth", agent, auth });
  }

  /**
   * Run one of the agent's sign-ins, as its adapter describes it: its own
   * command with the method's arguments, here without a terminal. It opens
   * the browser; the page is passed on too, in case it doesn't open. Once it
   * finishes, the agent restarts, so new sessions use the new sign-in.
   */
  private signIn(agent: AgentId, method: string): void {
    const c = this.connected(agent);
    const m = c?.signIns.find((x) => x.id === method);
    if (!c || !m || this.signingIn.has(agent)) return;
    const child = spawn(c.launch.command, [...c.launch.args, ...m.args], {
      env: { ...process.env, ...c.launch.env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.signingIn.set(agent, child);
    let out = "";
    let url: string | null = null;
    const read = (d: Buffer) => {
      out = (out + d.toString()).slice(-8000);
      const found = /https:\/\/\S+/.exec(out)?.[0] ?? null;
      if (found && !url) {
        url = found;
        this.send({ type: "sign-in", agent, phase: "waiting", url, message: null });
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    this.send({ type: "sign-in", agent, phase: "waiting", url: null, message: null });
    child.on("exit", (code) => {
      this.signingIn.delete(agent);
      if (code === 0) {
        // A fresh start, so the agent and its new sessions read the new sign-in.
        // Its sessions end with it: one kept here would be unknown to the next start.
        this.connected(agent)?.child.kill();
        this.dropSessions(agent);
        this.agents.delete(agent);
        void this.auth(agent);
        return;
      }
      const last = out.trim().split("\n").filter(Boolean).at(-1) ?? null;
      this.send({
        type: "sign-in",
        agent,
        phase: "failed",
        url: null,
        message:
          code === null ? "Sign-in stopped." : (last ?? `Sign-in ended (exit ${String(code)}).`),
      });
      void this.auth(agent);
    });
  }

  /** The person picked a mode or model for the thread. */
  private async setOption(thread: string, id: string, value: string): Promise<void> {
    const mine = this.chosen.get(thread) ?? new Map<string, string>();
    mine.set(id, value);
    this.chosen.set(thread, mine);
    const live = this.sessions.get(thread);
    const c = live ? this.connected(live.agent) : null;
    if (!live || !c) return;
    const res = await c.conn.agent
      .request(acp.methods.agent.session.setConfigOption, {
        sessionId: live.id,
        configId: id,
        value,
      })
      .catch(() => null);
    if (res) {
      const options = this.choices(live.agent, res.configOptions);
      this.lastOptions.set(thread, options);
      this.send({ type: "options", thread, options });
    }
  }

  private async prompt(spec: SessionSpec, turn: string, text: string): Promise<void> {
    const fail = (message: string) => {
      this.send({ type: "error", thread: spec.thread, turn, message });
    };
    // A thread moved to another agent leaves its old session; its choices were that agent's.
    const before = this.sessions.get(spec.thread);
    if (before && before.agent !== spec.agent) {
      this.sessions.delete(spec.thread);
      this.chosen.delete(spec.thread);
    }
    const ok = await this.connect(spec.agent);
    const c = this.connected(spec.agent);
    if (!ok || !c) {
      const s = this.agents.get(spec.agent);
      fail(s?.kind === "failed" ? s.reason : "The agent isn't connected.");
      return;
    }
    // An app eval's usage limit (38.25): ANUR_CHECK_LIMIT seconds to its reset, the first turn only.
    const checkLimit = process.env.ANUR_SCREENSHOT ? Number(process.env.ANUR_CHECK_LIMIT) : NaN;
    if (checkLimit > 0 && !checkLimitHit) {
      checkLimitHit = true;
      fail(usageLimit.reason(new Date(Date.now() + checkLimit * 1000).toISOString()));
      return;
    }
    // A session kept from before this message; one opened for it can't have ended unseen.
    const kept = this.sessions.get(spec.thread)?.agent === spec.agent;
    let ended = false;
    let sessionId: string;
    try {
      sessionId = await this.session(c, spec);
    } catch (e) {
      if (e instanceof SignInRequired) {
        fail("sign-in-required");
        void this.auth(spec.agent);
      } else if (e instanceof ResumeFailed) fail("resume-failed");
      else if (e instanceof CheckFailed) {
        fail(e.message);
        this.fail(spec.agent, e.message);
      } else fail(`The agent couldn't start this thread: ${messageOf(e)}`);
      return;
    }
    this.running.set(sessionId, { thread: spec.thread, turn });
    this.lastUsed.set(spec.thread, Date.now());
    // What the session said of its context while no turn ran, as Kiro does on opening.
    const said = this.contextSaid.get(sessionId);
    if (said) this.send({ type: "context", thread: spec.thread, turn, ...said });
    // A compaction while no turn ran, as when idle: said with this turn, before its prompt is read.
    if (this.compactedIdle.delete(sessionId))
      this.send({ type: "compacted", thread: spec.thread, turn });
    try {
      const res = await c.conn.agent.request(acp.methods.agent.session.prompt, {
        sessionId,
        prompt: [{ type: "text", text }],
      });
      const u = (res as { usage?: Record<string, number | undefined> | null }).usage;
      this.send({
        type: "turn-end",
        thread: spec.thread,
        turn,
        stopReason: res.stopReason,
        usage: u
          ? {
              input: u.inputTokens ?? 0,
              output: u.outputTokens ?? 0,
              cacheRead: u.cachedReadTokens ?? 0,
              cacheWrite: u.cachedWriteTokens ?? 0,
            }
          : null,
      });
    } catch (e) {
      if (signInRequired(e)) {
        fail("sign-in-required");
        void this.auth(spec.agent);
      } else if (kept && sessionGone(e)) {
        // The agent ended the session without saying so, as when its process
        // died while the session sat unused: it is no longer this thread's.
        ended = true;
        this.sessions.delete(spec.thread);
        this.lastUsed.delete(spec.thread);
        this.report();
      } else {
        const limit = limitOf(e);
        fail(limit === undefined ? messageOf(e) : usageLimit.reason(limit));
      }
    } finally {
      this.running.delete(sessionId);
      if (this.sessions.has(spec.thread)) this.lastUsed.set(spec.thread, Date.now());
    }
    // The same message again, in the session opened anew: resumed if the agent
    // saved it, and if not, main rebuilds the thread as for any lost session.
    if (ended) await this.prompt({ ...spec, resume: sessionId }, turn, text);
  }

  private async cancel(thread: string): Promise<void> {
    const live = this.sessions.get(thread);
    const c = live ? this.connected(live.agent) : null;
    if (!live || !c) return;
    await this.cancelSession(thread, live, c);
  }

  private async cancelSession(
    thread: string,
    live: { agent: AgentId; id: string },
    c: Connected,
  ): Promise<void> {
    for (const [id, resolve] of this.permissions) {
      if (id.startsWith(`${thread}:`)) {
        resolve(null);
        this.permissions.delete(id);
      }
    }
    await c.conn.agent.notify(acp.methods.agent.session.cancel, { sessionId: live.id });
  }

  private onUpdate(agent: AgentId, params: acp.SessionNotification): void {
    const u = params.update;
    if (u.sessionUpdate === "config_option_update") {
      this.said.set(params.sessionId, u.configOptions);
      // A few at most: only a session still being opened reads its own back.
      for (const old of [...this.said.keys()].slice(0, -16)) this.said.delete(old);
      const wait = this.probeWaits.get(params.sessionId);
      if (wait) wait(u.configOptions);
      else if (![...this.sessions.values()].some((l) => l.id === params.sessionId)) {
        this.unclaimed.set(params.sessionId, u.configOptions);
        // A few at most: spare sessions say theirs too, and are never probed.
        for (const old of [...this.unclaimed.keys()].slice(0, -8)) this.unclaimed.delete(old);
      }
      // A thread's session between turns: its menus still follow (Kiro's models come late).
      if (!this.running.has(params.sessionId))
        for (const [thread, live] of this.sessions)
          if (live.id === params.sessionId && live.agent === agent) {
            const options = this.choices(agent, u.configOptions);
            this.lastOptions.set(thread, options);
            this.send({ type: "options", thread, options });
          }
    }
    // A compaction (ACP's compaction_update): a step in the chat, and the bundle again next turn.
    if ((u.sessionUpdate as string) === "compaction_update") {
      const now = this.running.get(params.sessionId) ?? null;
      const { messages, idle } = compactionReport(u, now);
      for (const m of messages) this.send(m);
      if (idle) this.compactedIdle.add(params.sessionId);
      return;
    }
    // Kiro says how full its context is its own way (kiro-context.ts), and between turns
    // as well: kept for the session, and said with the turn under way or the next one.
    if (agent === "kiro" && (u.sessionUpdate as string) === "session_info_update") {
      const own = kiroContext(u);
      if (own) {
        this.contextSaid.set(params.sessionId, own);
        const now = this.running.get(params.sessionId);
        if (now) this.send({ type: "context", ...now, ...own });
      }
    }
    const t = this.running.get(params.sessionId);
    if (!t) return;
    if (u.sessionUpdate === "agent_message_chunk" && u.content.type === "text") {
      // An adapter's own notice, such as Codex's of a call the hook refused, isn't the agent's reply.
      const id = (u as { messageId?: unknown }).messageId;
      if (this.env.adapters[agent]?.ownNotice?.(u.content.text, id)) return;
      this.send({ type: "text", ...t, text: u.content.text });
    } else if (u.sessionUpdate === "tool_call_update" && partialOf(u) !== null) {
      const partial = partialOf(u) ?? "";
      // A call listed in DRAFTED shows its finished items as they come.
      const tool = toolOf(u)?.split("__").at(-1) ?? "";
      const list = DRAFTED[tool];
      if (list) {
        const args = draftCall(partial, list);
        if ((args[list] as unknown[]).length > 0)
          this.send({ type: "draft-call", ...t, toolUse: u.toolCallId, tool, args });
        return;
      }
      const draft = draftWrite(partial);
      if (draft?.text) this.send({ type: "draft", ...t, toolUse: u.toolCallId, ...draft });
    } else if (u.sessionUpdate === "tool_call" || u.sessionUpdate === "tool_call_update") {
      this.send({
        type: "tool",
        ...t,
        toolUse: u.toolCallId,
        title: u.title
          ? (mcpName(u) ??
            this.env.adapters[agent]?.toolTitle?.(
              u.title,
              u.rawInput,
              u.locations?.map((l) => l.path),
            ) ??
            u.title)
          : "",
        kind: u.kind ?? null,
        status: u.status ?? "pending",
        input: u.rawInput ?? null,
        name:
          ((u._meta as { claudeCode?: { toolName?: unknown } } | null | undefined)?.claudeCode
            ?.toolName as string | undefined) ?? null,
        output: u.rawOutput ?? null,
      });
      // An agent with tools no hook sees says which calls must have passed it (Codex).
      const names = this.env.adapters[agent];
      if (names?.hooked?.(u)) this.hookedCalls.add(u.toolCallId);
      const ended = u.status === "completed" || u.status === "failed";
      const must = !names?.hooked || this.hookedCalls.has(u.toolCallId);
      if (ended) this.hookedCalls.delete(u.toolCallId);
      if (u.status === "completed" && must)
        void this.matchCall(agent, params.sessionId, t, u.toolCallId);
      // An adapter that reports a compaction as a tool call instead, as Claude's does without the capability.
      if (u.status === "completed" && u.title === "Compact conversation")
        this.send({ type: "compacted", ...t });
    } else if (u.sessionUpdate === "config_option_update") {
      this.send({
        type: "options",
        thread: t.thread,
        options: this.choices(agent, u.configOptions),
      });
    } else if ((u.sessionUpdate as string) === "usage_update") {
      // How full the session's context is, and the model's window (4.9).
      const { used, size } = u as unknown as { used?: unknown; size?: unknown };
      if (typeof used === "number" && typeof size === "number" && size > 0)
        this.send({ type: "context", ...t, used, size });
    }
  }

  /** Wait until Kiro reports the server connected, or failed; never more than 20 s. */
  private async mcpReady(sessionId: string, name: string): Promise<void> {
    for (let i = 0; i < 200; i++) {
      const state = this.mcpStates.get(sessionId)?.get(name);
      if (state === "connected" || state === "failed" || state === "disabled") return;
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  /** A tool call the agent finished must have passed through the hook first. */
  private async matchCall(
    agent: AgentId,
    sessionId: string,
    t: Turn,
    toolUse: string,
  ): Promise<void> {
    const log = this.hookLogs.get(sessionId);
    if (!log) return;
    const adapter = this.env.adapters[agent];
    if (adapter?.hookFlavor === "kiro") {
      // Kiro's hook input names no call: every finished call needs one the hook saw.
      const done = (this.callsDone.get(sessionId) ?? 0) + 1;
      this.callsDone.set(sessionId, done);
      const start = adapter.startLog;
      const started = !start || (await checkedIn(start, sessionId, 2000));
      if (started && (await toolsSeen(log, sessionId)) >= done) return;
    } else {
      const start = adapter?.startsOnPrompt ? adapter.startLog : undefined;
      const started = !start || (await checkedIn(start, sessionId, 2000));
      if (started && (await hookSaw(log, toolUse))) return;
    }
    const reason =
      "A tool call ran without passing through Anur's hook, so the turn stopped and threads are off until the check passes again.";
    const c = this.connected(agent);
    if (c) await c.conn.agent.notify(acp.methods.agent.session.cancel, { sessionId });
    this.send({ type: "error", thread: t.thread, turn: t.turn, message: reason });
    this.running.delete(sessionId);
    for (const [thread, live] of this.sessions)
      if (live.agent === agent) this.sessions.delete(thread);
    this.report();
    c?.child.kill();
    this.fail(agent, reason);
  }

  private askPermission(
    params: acp.RequestPermissionRequest,
  ): Promise<acp.RequestPermissionResponse> {
    const t = this.running.get(params.sessionId);
    if (!t) return Promise.resolve({ outcome: { outcome: "cancelled" } });
    // Anur's own tools are the thread talking to Anur, never something to ask
    // the person about, in any mode (plan mode asks for every MCP tool).
    const own = isOwnTool(params.toolCall);
    const allow =
      params.options.find((o) => o.kind === "allow_once") ??
      params.options.find((o) => o.kind.startsWith("allow"));
    // An edit only of this thread's working copies lands through Anur, with Undo: an
    // agent whose threads run in its auto mode isn't held up by its own ask (Copilot asks
    // even when Anur's hook allows it).
    const copies = this.copiesOf.get(params.sessionId);
    const onlyCopies = copies?.never === true && onlyIn(copies.dir, touched(params.toolCall));
    if ((own || onlyCopies) && allow)
      return Promise.resolve({ outcome: { outcome: "selected", optionId: allow.optionId } });
    const request = `${t.thread}:${randomBytes(6).toString("hex")}`;
    return new Promise((resolve) => {
      this.permissions.set(request, (option) => {
        resolve(
          option
            ? { outcome: { outcome: "selected", optionId: option } }
            : { outcome: { outcome: "cancelled" } },
        );
      });
      this.send({
        type: "permission",
        thread: t.thread,
        request,
        title: params.toolCall.title ?? "The agent asks to continue",
        options: params.options.map((o) => ({ id: o.optionId, name: o.name, kind: o.kind })),
        plan: (() => {
          const raw = params.toolCall.rawInput as { plan?: unknown } | null | undefined;
          return typeof raw?.plan === "string" ? raw.plan : null;
        })(),
      });
    });
  }
}

class ResumeFailed extends Error {}

type Named = {
  title?: string | null;
  _meta?: Record<string, unknown> | null;
  rawInput?: unknown;
};

/** An MCP tool's own name ("mcp__anur__anur_report_run"), which Claude's adapter sends beside a title written for people. */
export function mcpName(call: Named): string | null {
  const name = (call._meta as { claudeCode?: { toolName?: unknown } } | null | undefined)
    ?.claudeCode?.toolName;
  return typeof name === "string" && name.startsWith("mcp__") ? name : null;
}

/**
 * Whether a call is to one of Anur's own tools. By its name where the agent sends one, else by
 * its title: Kiro's "@anur/…", Grok's "anur__…", and Claude's "anur: …" whole, since a shell
 * command's title is the command, and one may start with those words. Antigravity's title
 * names the tool alone ("MCP Tool anur_outline"), its input the server.
 */
export function isOwnTool(call: Named): boolean {
  const name = mcpName(call);
  if (name) return name.startsWith("mcp__anur__");
  const title = call.title ?? "";
  const input = call.rawInput as { ServerName?: unknown; ToolName?: unknown } | null | undefined;
  return (
    ["mcp__anur__", "@anur/", "anur__"].some((p) => title.startsWith(p)) ||
    /^anur: \w+$/.test(title) ||
    (input?.ServerName === "anur" &&
      typeof input.ToolName === "string" &&
      title === `MCP Tool ${input.ToolName}`)
  );
}

/** The files a tool call names: its locations, a file field of its input, or a patch's files. */
export function touched(call: {
  locations?: { path: string }[] | null;
  rawInput?: unknown;
}): string[] {
  const at = (call.locations ?? []).map((l) => l.path);
  const raw = call.rawInput;
  if (typeof raw === "string") return [...at, ...patchFiles(raw).map((f) => f.file)];
  const input = (raw ?? {}) as Record<string, unknown>;
  const named = ["path", "file_path", "filePath", "target_file", "Path"]
    .map((k) => input[k])
    .filter((v): v is string => typeof v === "string");
  return [...at, ...named];
}

/** Whether every one of `files` (at least one) is an absolute path inside `dir`. */
export const onlyIn = (dir: string, files: readonly string[]) =>
  files.length > 0 &&
  files.every((f) => {
    if (!path.isAbsolute(f)) return false;
    // A folder asked for as a pattern ("…/t1/*") is that folder.
    const at = path.resolve(f.replace(/\/\*+$/, ""));
    return at === path.resolve(dir) || at.startsWith(path.resolve(dir) + path.sep);
  });

/** Anur's own MCP server for the session, when it has one. */
export const mcpOf = (spec: SessionSpec): acp.McpServer[] =>
  !spec.mcp
    ? []
    : "url" in spec.mcp
      ? [{ type: "http", name: "anur", url: spec.mcp.url, headers: spec.mcp.headers }]
      : [{ name: "anur", command: spec.mcp.command, args: spec.mcp.args, env: spec.mcp.env }];

/** A session's tools as one string, to tell when a message brings other ones. */
export const mcpKey = (spec: SessionSpec): string => JSON.stringify(mcpOf(spec));

/**
 * Whether a thread's kept session must end and resume before this message: it was opened
 * with other tools, as when Anur Connect gives each message a new pass to the map. A spare
 * opened ahead for the thread is its first session, kept as it is.
 */
export const mustReopen = (
  kept: { agent: AgentId; mcp: string },
  spec: SessionSpec,
  spare: boolean,
): boolean => kept.agent === spec.agent && !spare && kept.mcp !== mcpKey(spec);
let checkLimitHit = false;
class SignInRequired extends Error {}

/** ACP's "auth required": the agent isn't signed in. */
const signInRequired = (e: unknown) =>
  typeof e === "object" &&
  e !== null &&
  (e as { code?: unknown }).code === acp.RequestError.authRequired().code;
class CheckFailed extends Error {}

/**
 * A used-up usage limit (38.25): Claude Code's "Quota exceeded" carries when it resets;
 * Kiro's monthly limit says only its words. Undefined when it's another failure, too many
 * requests included, which stays an ordinary error with Retry.
 */
export function limitOf(e: unknown): string | null | undefined {
  if (typeof e !== "object" || e === null) return undefined;
  const { code, data, message } = e as { code?: unknown; data?: unknown; message?: unknown };
  if (code === -32003) {
    const at = (data as { resetsAt?: unknown } | null | undefined)?.resetsAt;
    return typeof at === "string" && !Number.isNaN(Date.parse(at)) ? at : null;
  }
  return typeof message === "string" && /monthly usage limit has been reached/i.test(message)
    ? null
    : undefined;
}

/** Claude Code's MCP servers as its init lists them; a disabled one isn't there to use. */
export function claudeTools(raw: unknown): ToolState[] {
  if (!Array.isArray(raw)) return [];
  return (raw as { name?: unknown; status?: unknown }[]).flatMap((s) => {
    if (typeof s.name !== "string") return [];
    const state =
      s.status === "connected"
        ? "ready"
        : s.status === "needs-auth"
          ? "sign-in"
          : s.status === "failed"
            ? "failed"
            : s.status === "pending"
              ? "starting"
              : null;
    return state ? [{ name: s.name, state }] : [];
  });
}

/** Kiro's MCP servers as it reports them. */
export function kiroTools(states: ReadonlyMap<string, string> | undefined): ToolState[] {
  return [...(states ?? new Map<string, string>())].flatMap(([name, status]) => {
    const state =
      status === "connected"
        ? "ready"
        : status === "failed"
          ? "failed"
          : status === "connecting"
            ? "starting"
            : null;
    return state ? [{ name, state }] : [];
  });
}

/** ACP's "resource not found" for a prompt: the agent has no such session any more. */
const sessionGone = (e: unknown) =>
  typeof e === "object" &&
  e !== null &&
  (e as { code?: unknown }).code === acp.RequestError.sessionNotFound("").code;

/** The mode and model choices from ACP's session config options. */
/**
 * A mode the agent ships, not one of the person's own agents or a hidden
 * entry: Kiro lists every custom agent as a mode, marked by where it's from.
 */
function agentsOwnMode(c: Record<string, unknown>): boolean {
  if (typeof c.value !== "string" || c.value.startsWith(".")) return false;
  const source = (c._meta as { kiro?: { source?: unknown } } | undefined)?.kiro?.source;
  if (source !== undefined && source !== "bundled") return false;
  // One Kiro ships without a name of its own ("semantic_reviewer") is its inner
  // working, run by its other modes: not one a person picks.
  return source === undefined || c.name !== c.value;
}

/** A model menu of one choice at most: the agent hasn't listed its models yet. */
export function provisional(raw: unknown): boolean {
  if (!Array.isArray(raw)) return false;
  const model = (raw as Record<string, unknown>[]).find((o) => o.category === "model");
  return !!model && (!Array.isArray(model.options) || model.options.length <= 1);
}

/**
 * A session's choices as it opens: what it has said itself since then is newer than
 * what opening it answered, so it wins; but a list of models is never given up for a
 * lone one.
 */
export function newestChoices(opened: unknown, said: unknown): unknown {
  if (said === undefined) return opened;
  return provisional(said) && !provisional(opened) ? opened : said;
}

/**
 * Whether the agent's session offers `value` for its choice `id`. One it doesn't
 * name, or a model list not yet filled in (Kiro's lone "Auto"), is left to the agent.
 */
export function offers(raw: unknown, id: string, value: string): boolean {
  if (!Array.isArray(raw)) return true;
  const o = (raw as Record<string, unknown>[]).find((x) => x.id === id);
  if (!o || !Array.isArray(o.options) || o.options.length <= 1) return true;
  return (o.options as Record<string, unknown>[]).some((c) => c.value === value);
}

/**
 * What a compaction (ACP's `compaction_update`) tells main: a step in the chat while a turn
 * runs, and "compacted" once it completes, so the next turn sends the bundle whole. One that
 * completes with no turn running is told with the next turn (`idle`).
 */
export function compactionReport(
  update: unknown,
  now: { thread: string; turn: string } | null,
): { messages: ToMain[]; idle: boolean } {
  const c = update as { compactionId?: unknown; status?: unknown };
  const status = typeof c.status === "string" ? c.status : "in_progress";
  const done = status === "completed";
  const messages: ToMain[] = [];
  if (now && typeof c.compactionId === "string")
    messages.push({
      type: "tool",
      ...now,
      toolUse: `compaction-${c.compactionId}`,
      title: "Compact the conversation",
      kind: "think",
      status: done
        ? "completed"
        : status === "failed" || status === "cancelled"
          ? "failed"
          : "in_progress",
      input: null,
      name: "compact",
      output: null,
    });
  if (done && now) messages.push({ type: "compacted", ...now });
  return { messages, idle: done && !now };
}

/** An agent's choices with only the models its own list offers; unchanged when it gave no list. */
export function offeredOnly(raw: unknown, models: readonly string[] | null): unknown {
  if (!models?.length || !Array.isArray(raw)) return raw;
  return (raw as Record<string, unknown>[]).map((o) =>
    o.category === "model" && Array.isArray(o.options)
      ? {
          ...o,
          options: (o.options as { value?: unknown }[]).filter(
            (c) => typeof c.value === "string" && models.includes(c.value),
          ),
        }
      : o,
  );
}

/** The model to move a session to, when it's on one its agent's own list doesn't offer. */
export function staleModel(
  raw: unknown,
  models: readonly string[] | null,
): { id: string; value: string } | null {
  const first = models?.[0];
  if (!first || !Array.isArray(raw)) return null;
  const model = (raw as Record<string, unknown>[]).find((o) => o.category === "model");
  return model &&
    typeof model.id === "string" &&
    typeof model.currentValue === "string" &&
    !models.includes(model.currentValue)
    ? { id: model.id, value: first }
    : null;
}

export function optionsOf(raw: unknown): SessionOption[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, unknown>[]).flatMap((o) => {
    // Its mode, model, effort (ACP's thought_level) and speed (Claude's Fast mode, an
    // off/on select), where the agent offers them.
    if (
      o.type !== "select" ||
      (o.category !== "mode" &&
        o.category !== "model" &&
        o.category !== "thought_level" &&
        o.category !== "speed")
    )
      return [];
    const choices = Array.isArray(o.options)
      ? (o.options as Record<string, unknown>[]).flatMap((c) =>
          typeof c.value === "string" &&
          (o.category !== "mode" || c.value === o.currentValue || agentsOwnMode(c))
            ? [
                {
                  value: c.value,
                  name:
                    // Beside the model's name, a bare "Default" would read as the model's.
                    o.category === "thought_level" && c.value === "default"
                      ? "Default effort"
                      : typeof c.name === "string"
                        ? c.name
                        : c.value,
                  description: typeof c.description === "string" ? c.description : null,
                },
              ]
            : [],
        )
      : [];
    return typeof o.id === "string" && typeof o.currentValue === "string"
      ? [
          {
            id: o.id,
            name: typeof o.name === "string" ? o.name : o.id,
            current: o.currentValue,
            // Every model but those with a newer version; the current one always stays. Then
            // a model named only by its id (Kiro's) reads as a name.
            choices:
              o.category === "model"
                ? newestOfIds(hideOlder(choices, o.currentValue), o.currentValue).map((c) => ({
                    ...c,
                    name: modelName(c.value, c.name),
                  }))
                : choices,
          },
        ]
      : [];
  });
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Which tool a half-written input is for, as the adapter names it. */
function toolOf(u: { _meta?: unknown }): string | null {
  const t = (u._meta as { anur?: { tool?: unknown } } | null | undefined)?.anur?.tool;
  return typeof t === "string" ? t : null;
}

/** The half-written input of a Write, when the adapter sends it along. */
function partialOf(u: { _meta?: unknown }): string | null {
  const p = (u._meta as { anur?: { partialInput?: unknown } } | null | undefined)?.anur
    ?.partialInput;
  return typeof p === "string" ? p : null;
}
