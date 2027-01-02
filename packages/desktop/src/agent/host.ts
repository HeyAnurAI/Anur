import { DRAFTED, draftCall, draftWrite } from "./draft-write.ts";
import { hideOlder, modelName, newestOfIds } from "./latest-models.ts";
import { kiroContext } from "./kiro-context.ts";
import { randomBytes } from "node:crypto";
import path from "node:path";
import type * as acp from "@agentclientprotocol/sdk";
import {
  claudeCode,
  codex,
  kiro,
  type Command,
  AgentError,
  Agents,
  type AgentDefinition,
  type AgentsEvent,
  type Auth,
  type Choice,
  type McpServer,
  type PermissionAnswer,
  type PermissionRequest,
  type Session,
  type SessionEvent,
  type Turn as LibraryTurn,
} from "@heyanurai/agents";
import { AGENTS, copiesNeverAsk, type AgentId } from "../shared/agents.ts";
import { patchFiles } from "./hook-rules.ts";
import type { AgentAdapter } from "./adapters.ts";
import { checkedIn, hookSaw, toolsSeen } from "./check-log.ts";
import type {
  AgentVersions,
  SessionOption,
  SessionSpec,
  ToHost,
  ToMain,
  ToolState,
} from "./protocol.ts";
import { selfTest } from "./self-test.ts";
import { usageLimit, type AgentCommand } from "@anur/core";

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

/** A thread's session, and what of it the messages to main need. */
type Live = {
  agent: AgentId;
  session: Session;
  /** The tools it was opened with, as `mcpKey` says them. */
  mcp: string;
  /** What the library hands the adapter as the session opens: the newest message's spec. */
  held: Held;
  /** Opened ahead, and no thread's yet: main hears nothing of it. */
  spare: boolean;
};

type Held = { spec: SessionSpec } | { tools: true };

/** How long a session stays after its last turn before the limit may close it; checks can shorten it. */
const QUIET_MS = Number(process.env.ANUR_SESSION_QUIET_MS ?? 2 * 60 * 1000);
/**
 * A session no one has used this long closes even under the limit: each is a
 * Claude Code process holding hundreds of MB, and on an 8 GB Mac a handful
 * idle push the window's drawing into swap. It resumes on the thread's next message.
 */
const IDLE_MS = Number(process.env.ANUR_SESSION_IDLE_MS ?? 15 * 60 * 1000);

/**
 * The agent host on `@heyanurai/agents`: the library starts each agent, keeps its sessions and
 * speaks ACP. What is Anur's stays here: the thread check, each adapter's guard, the working
 * copies' permissions, and the messages main knows.
 */
export class AgentHost {
  private readonly agents: Agents<AgentId>;
  private readonly live = new Map<string, Live>();
  /** Sessions still opening, spares too: a thread's message waits for its own. */
  private readonly opening = new Map<string, Promise<Live>>();
  /** The turn running in each thread. */
  private readonly running = new Map<string, Turn>();
  private readonly permissions = new Map<string, (option: string | null) => void>();
  /** Each Kiro session's context as it last said it, in or out of a turn. */
  private readonly contextSaid = new Map<string, { used: number; size: number }>();
  /** Threads whose session compacted while no turn ran: told with their next turn. */
  private readonly compactedIdle = new Set<string>();
  /** Calls under way that their agent's hook sees first, for an agent that says which (`hooked`). */
  private readonly hookedCalls = new Set<string>();
  /** Each Kiro session's MCP servers and their state, as Kiro last reported them. */
  private readonly mcpStates = new Map<string, Map<string, string>>();
  /** A tools probe's session, waiting on Claude Code's init with its MCP servers (38.26). */
  private readonly initWaits = new Map<string, (servers: unknown) => void>();
  /** Tool calls each Kiro session finished, matched by count against the hook log. */
  private readonly callsDone = new Map<string, number>();
  /** Each thread's chosen mode and model, applied to its session whenever one starts. */
  private readonly chosen = new Map<string, Map<string, string>>();
  private readonly signingIn = new Map<AgentId, AbortController>();
  /** Why an agent last failed to start or stopped, for the turn that needed it. */
  private readonly reasons = new Map<AgentId, string>();
  private readonly versions = new Map<AgentId, AgentVersions>();

  constructor(
    private readonly send: (m: ToMain) => void,
    private readonly env: HostEnv,
  ) {
    this.agents = new Agents<AgentId>({
      client: "anur",
      agents: Object.values(env.adapters).map((a) => this.definition(a)),
      permission: (r) => this.askPermission(r),
      limits: { sessions: 8, quietMs: QUIET_MS, idleMs: IDLE_MS },
    });
    this.agents.on((e) => {
      this.onAgents(e);
    });
  }

  /** Every agent's process ended, as when Anur Connect quits: none is left running alone. */
  stopAll(): void {
    void this.agents.close();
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
      case "commands":
        void this.commands(m.agent, m.cwd, m.request);
        return;
      case "auth":
        void this.auth(m.agent);
        return;
      case "sign-in":
        void this.signIn(m.agent, m.method);
        return;
      case "sign-in-cancel":
        this.signingIn.get(m.agent)?.abort();
        return;
      case "prompt":
        void this.prompt(m.spec, m.turn, m.text, m.command);
        return;
      case "cancel":
        this.turns.get(m.thread)?.cancel();
        return;
      case "permission":
        this.permissions.get(m.request)?.(m.option);
        this.permissions.delete(m.request);
        return;
      case "close":
        // The thread is gone: its running turn stops and its session ends in the agent (13.5).
        this.chosen.delete(m.thread);
        void this.close(m.thread);
        return;
      case "limit":
        this.agents.setLimits({ sessions: Math.max(1, Math.floor(m.max)) });
        return;
      case "warm":
        void this.warm(m.spec);
        return;
      case "option":
        void this.setOption(m.thread, m.id, m.value);
        return;
    }
  }

  /** An adapter as the library runs it, with Anur's checks at each step. */
  private definition(adapter: AgentAdapter): AgentDefinition<AgentId> {
    const fail = (why: string) => new AgentError("failed", why);
    const own = readCommand.get(adapter.id);
    return {
      id: adapter.id,
      name: adapter.name,
      // Models can come a moment after the session (Kiro's lone "Auto" first).
      lateModels: true,
      ...(adapter.clientMeta ? { clientMeta: adapter.clientMeta } : {}),
      launch: async () => {
        const failed = selfTest(this.env.node, this.env.nodeEnv, this.env.hook, adapter.hookFlavor);
        if (failed)
          throw fail(
            `Threads are off: Anur's safety check failed, because ${failed}. Nothing was sent to the agent.`,
          );
        const launch = await adapter.launch();
        if ("fail" in launch) throw fail(launch.fail);
        return launch;
      },
      ready: async (ask) => {
        const ready = await adapter.ready?.(ask).catch((e: unknown) => ({
          fail: `Anur's hook couldn't be checked: ${messageOf(e)}`,
        }));
        if (ready && ready !== "again") throw fail(ready.fail);
        return ready ?? undefined;
      },
      ...(adapter.models
        ? { models: (ask) => adapter.models?.(ask) ?? Promise.resolve(null) }
        : {}),
      // Kiro says how full its context is its own way (kiro-context.ts).
      read: (u) => {
        const own = adapter.hookFlavor === "kiro" ? kiroContext(u) : null;
        return own ? { type: "context", ...own, raw: u } : undefined;
      },
      ...(own ? { readCommand: own } : {}),
      session: ({ context }) => {
        const held = context as Held | undefined;
        if (!held) return {};
        if ("tools" in held)
          return adapter.hookFlavor === "kiro"
            ? {}
            : {
                meta: {
                  claudeCode: { emitRawSDKMessages: [{ type: "system", subtype: "init" }] },
                },
              };
        const { spec } = held;
        return {
          params: adapter.sessionParams?.(spec.guard) ?? {},
          meta: adapter.sessionMeta(spec.guard, spec.tools ?? null, {
            system: spec.system ?? null,
            allow: spec.allow ?? null,
            bare: spec.bare === true,
          }),
        };
      },
      opened: async (id, { context }) => {
        const held = context as Held | undefined;
        if (held && "spec" in held) await this.checkOpened(adapter, id, held.spec);
      },
    };
  }

  /**
   * A session is open: its start hook must have checked in, or the hooks
   * aren't running and the thread must not start.
   */
  private async checkOpened(
    adapter: AgentAdapter,
    sessionId: string,
    spec: SessionSpec,
  ): Promise<void> {
    await adapter.bindSession?.(sessionId, spec.guard);
    // Kiro and Copilot run their start hook with the session's first prompt, not
    // before: its check-in is checked with each finished tool call instead (matchCall).
    if (!adapter.startsOnPrompt && !(await checkedIn(adapter.startLog ?? spec.hookLog, sessionId)))
      throw new CheckFailed(
        "Anur's hook didn't check in when the session started, so the thread can't keep other threads out. A setting may turn hooks off, such as disableAllHooks or allowManagedHooksOnly.",
      );
    // Kiro connects MCP servers after the session opens: Anur's tools must be there first.
    if (spec.agent === "kiro" && spec.mcp) await this.mcpReady(sessionId, "anur");
  }

  private onAgents(e: AgentsEvent<AgentId>): void {
    if (e.type === "status") {
      const adapter = this.env.adapters[e.agent];
      const versions = e.running
        ? { agent: e.version ?? "unknown", adapter: adapter?.adapterVersion ?? "unknown" }
        : null;
      if (versions) this.versions.set(e.agent, versions);
      else {
        this.versions.delete(e.agent);
        if (e.reason) this.reasons.set(e.agent, e.reason);
      }
      this.send({
        type: "status",
        id: e.agent,
        connected: e.running,
        reason: e.reason,
        agent: versions,
      });
    } else if (e.type === "sessions") this.send({ type: "sessions", live: e.open });
    else if (e.type === "auth") this.sendAuth(e.agent, e.auth);
    else {
      const p = e.params as {
        sessionId?: unknown;
        servers?: unknown;
        message?: Record<string, unknown>;
      };
      if (typeof p.sessionId !== "string") return;
      // Kiro's MCP servers connect in the background; it reports each one's state.
      if (e.method === "_kiro/mcp/status" && Array.isArray(p.servers)) {
        const states = new Map<string, string>();
        for (const s of p.servers as { name?: unknown; status?: unknown }[])
          if (typeof s.name === "string" && typeof s.status === "string")
            states.set(s.name, s.status);
        this.mcpStates.set(p.sessionId, states);
      }
      // Claude Code's own messages, asked for only by a tools probe: its init lists its MCP servers.
      if (e.method === "_claude/sdkMessage") {
        const m = p.message;
        if (m?.type === "system" && m.subtype === "init")
          this.initWaits.get(p.sessionId)?.(m.mcp_servers);
      }
    }
  }

  /** Start the agent once; later calls wait for the same start. */
  async connect(agent: AgentId): Promise<boolean> {
    if (!this.env.adapters[agent]) {
      const reason = AGENTS[agent].why ?? `${AGENTS[agent].name} can't run threads yet.`;
      this.reasons.set(agent, reason);
      this.send({ type: "status", id: agent, connected: false, reason, agent: null });
      return false;
    }
    return this.agents.start(agent).then(
      () => true,
      () => false,
    );
  }

  /**
   * A session opened ahead for a thread that doesn't exist yet: the thread's
   * first message then skips the session's start (about a third of a second).
   * Main reserves the thread's ID and sends its spec; nothing runs in it.
   */
  private async warm(spec: SessionSpec): Promise<void> {
    if (this.live.has(spec.thread) || this.opening.has(spec.thread)) return;
    if (!(await this.connect(spec.agent))) return;
    // The thread's first message opens its session if this can't.
    await this.open(spec, true).catch(() => undefined);
  }

  private async close(thread: string): Promise<void> {
    await this.opening.get(thread)?.catch(() => undefined);
    const l = this.live.get(thread);
    this.live.delete(thread);
    this.contextSaid.delete(thread);
    this.compactedIdle.delete(thread);
    // A spare never used has nothing in it to keep: it leaves the agent's own list of chats too.
    await l?.session.close({ delete: l.spare });
  }

  /** Open a thread's session, new or resumed, with its chosen mode and model. */
  private open(spec: SessionSpec, spare: boolean): Promise<Live> {
    const opening = (async () => {
      const held: Held = { spec };
      const session = await this.agents.open({
        agent: spec.agent,
        cwd: spec.cwd,
        mcpServers: serversOf(spec),
        context: held,
        ...(spec.resume ? { resume: spec.resume } : {}),
      });
      const l: Live = { agent: spec.agent, session, mcp: mcpKey(spec), held, spare };
      this.live.set(spec.thread, l);
      for (const [id, value] of this.chosen.get(spec.thread) ?? [])
        // Only a choice this agent offers: a chat moved from Claude Code to Kiro keeps none of Claude's.
        if (offers(rawChoices(session), id, value))
          await session.set({ [id]: value }).catch(() => undefined);
      session.on((e) => {
        this.onEvent(spec.thread, l, e);
      });
      if (session.commands.length > 0) this.sayCommands(l);
      return l;
    })().finally(() => this.opening.delete(spec.thread));
    this.opening.set(spec.thread, opening);
    return opening;
  }

  private sayOptions(thread: string, session: Session): void {
    this.send({ type: "options", thread, options: optionsOf(rawChoices(session)) });
  }

  /** What the session's agent offers, for its folder. A bare session has none of the person's own. */
  private sayCommands(l: Live): void {
    if (!("spec" in l.held) || l.held.spec.bare) return;
    const { cwd } = l.held.spec;
    this.send({
      type: "agent-commands",
      agent: l.agent,
      cwd,
      commands: commandsOf(l.session.commands),
    });
  }

  private sayOpened(thread: string, l: Live, resumed: boolean): void {
    this.send({
      type: "session",
      thread,
      session: l.session.id,
      agent: l.agent,
      event: resumed ? "resumed" : "started",
    });
  }

  /** The thread's session, open for this message. */
  private async session(spec: SessionSpec): Promise<Live> {
    // A spare still opening: wait for it rather than open a second session.
    await this.opening.get(spec.thread)?.catch(() => undefined);
    const kept = this.live.get(spec.thread);
    // Opened with other tools than this message brings: Anur Connect gives each message its
    // own pass to the map, and the kept session would call with one it no longer takes.
    // So it ends, and resumes here with this message's tools.
    if (kept && mustReopen(kept, spec, kept.spare)) {
      this.live.delete(spec.thread);
      await kept.session.close();
      spec = { ...spec, resume: spec.resume ?? kept.session.id };
    }
    const now = this.live.get(spec.thread);
    if (now) {
      now.held = Object.assign(now.held, { spec });
      if (now.spare) {
        // The spare is this thread's now: main records its session, as for a new one.
        now.spare = false;
        this.sayOpened(spec.thread, now, false);
      }
      this.sayOptions(spec.thread, now.session);
      return now;
    }
    const l = await this.open(spec, false);
    this.sayOptions(spec.thread, l.session);
    this.sayOpened(spec.thread, l, spec.resume !== null);
    return l;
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
    // None read (not connected, or not signed in yet): said, so the next ask reads again.
    const choices = (await this.connect(agent))
      ? await this.agents
          // Kiro offers effort only once a model other than auto is set: the picks are set first.
          .choices(agent, { cwd, set: Object.fromEntries(picks.map((p) => [p.id, p.value])) })
          .catch(() => [])
      : [];
    this.send({
      type: "agent-options",
      agent,
      options: optionsOf(rawOf(choices)),
      ...(request ? { request } : {}),
    });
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
    if ((!kiro && agent !== "claude-code") || !(await this.connect(agent))) {
      answer([]);
      return;
    }
    let session: Session | null = null;
    try {
      const context: Held = { tools: true };
      session = await this.agents.open({ agent, cwd, context });
      const { id } = session;
      if (kiro) {
        // Its servers connect in the background: wait for those still connecting, a while.
        for (let i = 0; i < 60; i++) {
          const states = this.mcpStates.get(id);
          if (states && states.size > 0 && ![...states.values()].includes("connecting")) break;
          await new Promise((r) => setTimeout(r, 100));
        }
        answer(kiroTools(this.mcpStates.get(id)));
        return;
      }
      const probe = session;
      const ask = async (): Promise<unknown> => {
        const init = new Promise<unknown>((resolve) => {
          this.initWaits.set(id, resolve);
        });
        // Its init comes before the turn ends; a turn that ends without one, or fails, waits no more.
        const ended = probe
          .send("/mcp")
          .result.then(
            () => new Promise((r) => setTimeout(r, 300)),
            () => undefined,
          )
          .then(() => null);
        const servers = await Promise.race([init, ended, new Promise((r) => setTimeout(r, 8000))]);
        // One turn at a time: the next ask waits for this one's end.
        await ended;
        return servers;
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
      if (session) {
        this.initWaits.delete(session.id);
        this.mcpStates.delete(session.id);
        await session.close({ delete: true });
      }
    }
  }

  /** The commands and skills the agent offers in a folder, from a throwaway session with nothing sent. */
  private async commands(agent: AgentId, cwd: string, request: string): Promise<void> {
    const listed = (await this.connect(agent))
      ? await this.agents.commands(agent, { cwd }).catch(() => [])
      : [];
    this.send({ type: "agent-commands", agent, cwd, commands: commandsOf(listed), request });
  }

  /** Whether the agent is signed in, with the sign-ins it offers. */
  private async auth(agent: AgentId): Promise<void> {
    if (!(await this.connect(agent))) return;
    const auth = await this.agents.auth(agent).catch(() => null);
    if (auth) this.sendAuth(agent, auth);
  }

  private sendAuth(agent: AgentId, { state, account, methods }: Auth): void {
    this.send({
      type: "auth",
      agent,
      auth: {
        state,
        account,
        methods: methods
          .filter((m) => m.by === "command")
          .map(({ id, name, description }) => ({
            id,
            name,
            description: description?.trim() ?? null,
          })),
      },
    });
  }

  /**
   * Run one of the agent's sign-ins, its own command, here without a terminal. It opens
   * the browser; the page is passed on too, in case it doesn't open. Once it
   * finishes, the agent restarts, so new sessions use the new sign-in.
   */
  private async signIn(agent: AgentId, method: string): Promise<void> {
    if (this.signingIn.has(agent)) return;
    const stop = new AbortController();
    this.signingIn.set(agent, stop);
    const say = (phase: "waiting" | "failed", url: string | null, message: string | null) => {
      this.send({ type: "sign-in", agent, phase, url, message });
    };
    say("waiting", null, null);
    try {
      const auth = await this.agents.signIn(agent, method, {
        signal: stop.signal,
        onUrl: (url) => {
          say("waiting", url, null);
        },
      });
      this.sendAuth(agent, auth);
    } catch (e) {
      say("failed", null, stop.signal.aborted ? "Sign-in stopped." : messageOf(e));
      void this.auth(agent);
    } finally {
      this.signingIn.delete(agent);
    }
  }

  /** The person picked a mode or model for the thread. */
  private async setOption(thread: string, id: string, value: string): Promise<void> {
    const mine = this.chosen.get(thread) ?? new Map<string, string>();
    mine.set(id, value);
    this.chosen.set(thread, mine);
    // What it came to is said as the session's choices change.
    await this.live
      .get(thread)
      ?.session.set({ [id]: value })
      .catch(() => undefined);
  }

  /** Each thread's turn as the library has it, to cancel. */
  private readonly turns = new Map<string, LibraryTurn>();

  private async prompt(
    spec: SessionSpec,
    turn: string,
    text: string,
    command?: { invoke: string; input: string },
  ): Promise<void> {
    const { thread, agent } = spec;
    const fail = (message: string) => {
      this.send({ type: "error", thread, turn, message });
    };
    // A thread moved to another agent leaves its old session; its choices were that agent's.
    const before = this.live.get(thread);
    if (before && before.agent !== agent) {
      this.chosen.delete(thread);
      await this.close(thread);
    }
    if (!(await this.connect(agent))) {
      fail(this.reasons.get(agent) ?? "The agent isn't connected.");
      return;
    }
    // An app eval's usage limit (38.25): ANUR_CHECK_LIMIT seconds to its reset, the first turn only.
    const checkLimit = process.env.ANUR_SCREENSHOT ? Number(process.env.ANUR_CHECK_LIMIT) : NaN;
    if (checkLimit > 0 && !checkLimitHit) {
      checkLimitHit = true;
      fail(usageLimit.reason(new Date(Date.now() + checkLimit * 1000).toISOString()));
      return;
    }
    const t: Turn = { thread, turn };
    try {
      const l = await this.session(spec);
      this.running.set(thread, t);
      // What the session said of its context while no turn ran, as Kiro does on opening.
      const said = this.contextSaid.get(thread);
      if (said) this.send({ type: "context", ...t, ...said });
      // A compaction while no turn ran, as when idle: said with this turn, before its prompt is read.
      if (this.compactedIdle.delete(thread)) this.send({ type: "compacted", ...t });
      // The agent reads a command from the start of its own part: what it is told goes before it.
      const sent = command
        ? l.session.run(command.invoke, {
            input: command.input,
            ...(text ? { context: text } : {}),
          })
        : l.session.send(text);
      this.turns.set(thread, sent);
      const { stopReason, usage } = await sent.result;
      if (this.running.get(thread) === t) this.send({ type: "turn-end", ...t, stopReason, usage });
    } catch (e) {
      // Ended by the thread check: main has its reason already.
      if (this.running.get(thread) !== t && this.turns.has(thread)) return;
      const check = checkFailure(e);
      if (check) {
        fail(check.message);
        await this.agents.stop(agent, { reason: check.message });
        return;
      }
      const error = e instanceof AgentError ? e : null;
      switch (error?.code) {
        case "sign-in-required":
          fail("sign-in-required");
          void this.auth(agent);
          return;
        case "resume-failed":
          // Main rebuilds the thread, in a session of its own.
          this.live.delete(thread);
          fail("resume-failed");
          return;
        case "usage-limit":
          fail(usageLimit.reason(e instanceof AgentError ? e.resetsAt : null));
          return;
        case "stopped":
          fail("The agent stopped.");
          return;
        default:
          fail(
            this.live.has(thread)
              ? messageOf(e)
              : `The agent couldn't start this thread: ${messageOf(e)}`,
          );
      }
    } finally {
      if (this.running.get(thread) === t) this.running.delete(thread);
      this.turns.delete(thread);
    }
  }

  private onEvent(thread: string, l: Live, e: SessionEvent): void {
    if (this.live.get(thread) !== l) return;
    const t = this.running.get(thread);
    const agent = l.agent;
    switch (e.type) {
      case "opened":
        // It had closed for being idle, or with its agent.
        if (!l.spare) this.sayOpened(thread, l, e.resumed);
        return;
      case "choices":
        this.sayOptions(thread, l.session);
        return;
      case "commands":
        this.sayCommands(l);
        return;
      case "compaction": {
        // A step in the chat, and the bundle again next turn.
        const { messages, idle } = compactionReport(e.raw, t ?? null);
        for (const m of messages) this.send(m);
        if (idle) this.compactedIdle.add(thread);
        return;
      }
      case "context":
        if (agent === "kiro") this.contextSaid.set(thread, { used: e.used, size: e.size });
        if (t) this.send({ type: "context", ...t, used: e.used, size: e.size });
        return;
      case "text":
        // An adapter's own notice, such as Codex's of a call the hook refused, isn't the agent's reply.
        if (!t || this.env.adapters[agent]?.ownNotice?.(e.text, e.messageId)) return;
        this.send({ type: "text", ...t, text: e.text });
        return;
      case "tool":
        if (t && e.raw) this.onTool(agent, l, t, e.raw as unknown as acp.ToolCallUpdate);
        return;
      default:
        return;
    }
  }

  private onTool(agent: AgentId, l: Live, t: Turn, u: acp.ToolCallUpdate): void {
    const partial = partialOf(u);
    if (partial !== null) {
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
      return;
    }
    const names = this.env.adapters[agent];
    this.send({
      type: "tool",
      ...t,
      toolUse: u.toolCallId,
      title: u.title
        ? (mcpName(u) ??
          names?.toolTitle?.(
            u.title,
            u.rawInput,
            u.locations?.map((at) => at.path),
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
    if (names?.hooked?.(u)) this.hookedCalls.add(u.toolCallId);
    const ended = u.status === "completed" || u.status === "failed";
    const must = !names?.hooked || this.hookedCalls.has(u.toolCallId);
    if (ended) this.hookedCalls.delete(u.toolCallId);
    if (u.status === "completed" && must) void this.matchCall(agent, l, t, u.toolCallId);
    // An adapter that reports a compaction as a tool call instead, as Claude's does without the capability.
    if (u.status === "completed" && u.title === "Compact conversation")
      this.send({ type: "compacted", ...t });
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
  private async matchCall(agent: AgentId, l: Live, t: Turn, toolUse: string): Promise<void> {
    if (!("spec" in l.held)) return;
    const log = l.held.spec.hookLog;
    const sessionId = l.session.id;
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
    this.send({ type: "error", thread: t.thread, turn: t.turn, message: reason });
    if (this.running.get(t.thread) === t) this.running.delete(t.thread);
    for (const [thread, other] of this.live) if (other.agent === agent) this.live.delete(thread);
    await this.agents.stop(agent, { reason });
  }

  private askPermission(request: PermissionRequest): Promise<PermissionAnswer> | PermissionAnswer {
    const [thread, l] = [...this.live].find(([, x]) => x.session === request.session) ?? [];
    const t = thread === undefined ? undefined : this.running.get(thread);
    if (!t || !l) return "cancel";
    const { toolCall } = request.raw as unknown as acp.RequestPermissionRequest;
    // Anur's own tools are the thread talking to Anur, never something to ask
    // the person about, in any mode (plan mode asks for every MCP tool).
    const own = isOwnTool(toolCall);
    const allow =
      request.options.find((o) => o.kind === "allow_once") ??
      request.options.find((o) => o.kind.startsWith("allow"));
    // An edit only of this thread's working copies lands through Anur, with Undo: an
    // agent whose threads run in its auto mode isn't held up by its own ask (Copilot asks
    // even when Anur's hook allows it).
    const onlyCopies =
      copiesNeverAsk(l.agent) &&
      "spec" in l.held &&
      onlyIn(l.held.spec.guard.copies, touched(toolCall));
    if ((own || onlyCopies) && allow) return { option: allow.id };
    const id = `${t.thread}:${randomBytes(6).toString("hex")}`;
    return new Promise((resolve) => {
      this.permissions.set(id, (option) => {
        resolve(option ? { option } : "cancel");
      });
      request.signal.addEventListener("abort", () => this.permissions.delete(id), { once: true });
      this.send({
        type: "permission",
        thread: t.thread,
        request: id,
        title: toolCall.title ?? "The agent asks to continue",
        options: [...request.options],
        plan: (() => {
          const raw = toolCall.rawInput as { plan?: unknown } | null | undefined;
          return typeof raw?.plan === "string" ? raw.plan : null;
        })(),
      });
    });
  }
}

/** A session's choices as ACP has them, which `optionsOf` reads: only the models its agent runs. */
const rawOf = (choices: readonly Choice[]) =>
  choices.map((c) => ({ ...c.raw, options: c.values.map((v) => v.raw) }));
const rawChoices = (session: Session) => rawOf(session.choices);

/** How each agent's list reads, where it has its own way: the library's own definitions know. */
const readCommand = new Map<AgentId, NonNullable<AgentDefinition["readCommand"]>>(
  [claudeCode(), codex(), kiro()].flatMap((d) => (d.readCommand ? [[d.id, d.readCommand]] : [])),
);

const commandsOf = (commands: readonly Command[]): AgentCommand[] =>
  commands.map(({ name, invoke, description, hint, kind, from }) => ({
    name,
    invoke,
    description,
    hint,
    kind,
    from,
  }));

/** Anur's own MCP server for the session, as the library takes one. */
const serversOf = ({ mcp }: SessionSpec): McpServer[] => {
  if (!mcp) return [];
  const record = (pairs: { name: string; value: string }[]) =>
    Object.fromEntries(pairs.map((p) => [p.name, p.value]));
  return "url" in mcp
    ? [{ name: "anur", url: mcp.url, headers: record(mcp.headers) }]
    : [{ name: "anur", command: mcp.command, args: mcp.args, env: record(mcp.env) }];
};

/** The thread check's own failure, as the library passes it on. */
const checkFailure = (e: unknown): CheckFailed | null =>
  e instanceof CheckFailed
    ? e
    : e instanceof Error && e.cause instanceof CheckFailed
      ? e.cause
      : null;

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
