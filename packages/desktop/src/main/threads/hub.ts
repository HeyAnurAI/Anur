import path from "node:path";
import type { AgentCommand } from "@anur/core";
import type { AgentId } from "../../shared/agents.ts";
import type { AgentStatus } from "../../shared/ipc-contract.ts";
import type { AgentAuth, SessionOption, ToHost, ToMain, ToolState } from "../../agent/protocol.ts";

export type SignIn = { phase: "waiting" | "failed"; url: string | null; message: string | null };
export type AuthEvent = { agent: AgentId; auth: AgentAuth; signIn: SignIn | null };

/**
 * The way to the agent host: a message each way, and its end. In the Mac app, an
 * Electron utilityProcess (hub-electron.ts); in Anur Connect, the host itself, in
 * the same process (Design - Web Spaces).
 */
export type HostLink = {
  post: (m: ToHost) => void;
  onMessage: (listen: (m: ToMain) => void) => void;
  onExit: (listen: (code: number | null) => void) => void;
  kill: () => void;
  pid: number | null;
};

/**
 * The link to the agent host (Architecture, "Processes"), started the first time a
 * thread needs it and again after it stops; it routes the host's messages to each thread.
 */
export class AgentHub {
  /** Each agent's status, once Anur has tried to connect it. */
  private readonly statuses = new Map<AgentId, AgentStatus>();
  private proc: HostLink | null = null;
  private readonly routes = new Map<string, (m: ToMain) => void>();
  private readonly waiting = new Map<AgentId, ((s: AgentStatus) => void)[]>();

  status(agent: AgentId): AgentStatus {
    return this.statuses.get(agent) ?? { id: agent, connected: null, reason: null, agent: null };
  }

  constructor(
    /** Starts the agent host and links to it. */
    private readonly start: () => HostLink,
    private readonly onStatus: (s: AgentStatus) => void,
    /** An agent's choices, read before any thread of it had a session. */
    private readonly onChoices: (agent: AgentId, options: SessionOption[]) => void = () =>
      undefined,
    /** An agent's sign-in changed, or a sign-in moved on. */
    private readonly onAuth: (e: AuthEvent) => void = () => undefined,
  ) {}

  /** What each agent offers in each folder, as last listed. */
  private readonly offers = new Map<string, AgentCommand[]>();
  private readonly commandsAsked = new Map<string, () => void>();
  private heardCommands: (agent: AgentId, cwd: string, commands: AgentCommand[]) => void = () =>
    undefined;

  /** Hear what an agent offers in a folder as it is listed, and whenever it changes. */
  onCommands(heard: (agent: AgentId, cwd: string, commands: AgentCommand[]) => void): void {
    this.heardCommands = heard;
  }

  /** The commands and skills the agent offers in this folder; null until it has listed them. */
  commands(agent: AgentId, cwd: string): AgentCommand[] | null {
    return this.offers.get(`${agent}\u0000${cwd}`) ?? null;
  }

  /** List them again, from a session opened for it. What was known stays when it can't say within 20 s. */
  readCommands(agent: AgentId, cwd: string): Promise<AgentCommand[]> {
    const request = `commands-${String(++this.nextAsk)}`;
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.commandsAsked.delete(request);
        resolve(this.commands(agent, cwd) ?? []);
      };
      const timer = setTimeout(done, 20_000);
      this.commandsAsked.set(request, done);
      this.send({ type: "commands", agent, cwd, request });
    });
  }

  /** Sessions live in the agents, as the host last said (13.4). */
  private live = 0;
  /** Past this many, the host closes idle sessions (13.3). */
  private limit = 8;

  liveSessions(): number {
    return this.proc ? this.live : 0;
  }

  /** The host's process, whose children are the agents, for their memory. */
  hostPid(): number | null {
    return this.proc?.pid ?? null;
  }

  setLimit(max: number): void {
    this.limit = max;
    this.proc?.post({ type: "limit", max } satisfies ToHost);
  }

  private readonly auths = new Map<AgentId, AgentAuth>();
  private readonly signIns = new Map<AgentId, SignIn>();

  /** Whether the agent is signed in, as last read; unknown until asked. */
  auth(agent: AgentId): AgentAuth {
    return this.auths.get(agent) ?? { state: "unknown", account: null, methods: [] };
  }

  signIn(agent: AgentId): SignIn | null {
    return this.signIns.get(agent) ?? null;
  }

  /** A sign-in finished, failed or was cancelled: nothing is under way. */
  clearSignIn(agent: AgentId): void {
    this.signIns.delete(agent);
  }

  /** Messages for this thread go to `fn` until the thread is dropped. */
  route(thread: string, fn: (m: ToMain) => void): void {
    this.routes.set(thread, fn);
  }

  drop(thread: string): void {
    this.routes.delete(thread);
    this.send({ type: "close", thread });
  }

  /** Choices asked for with picks, waiting for their answer. */
  private readonly asked = new Map<string, (options: SessionOption[]) => void>();
  private readonly toolsAsked = new Map<string, (tools: ToolState[]) => void>();
  private nextAsk = 0;

  /** The agent's MCP servers' states (38.26); null when it can't say within 15 s. */
  tools(agent: AgentId, cwd: string): Promise<ToolState[] | null> {
    const request = `tools-${String(++this.nextAsk)}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.toolsAsked.delete(request);
        resolve(null);
      }, 15_000);
      this.toolsAsked.set(request, (tools) => {
        clearTimeout(timer);
        resolve(tools);
      });
      this.send({ type: "tools", agent, cwd, request });
    });
  }

  /**
   * The agent's choices with these picks set first, as a model of Kiro's
   * brings its own efforts. Not kept: they answer this ask. None after 30 s.
   */
  choicesWith(
    agent: AgentId,
    cwd: string,
    picks: { id: string; value: string }[],
  ): Promise<SessionOption[]> {
    const request = `ask-${String(++this.nextAsk)}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.asked.delete(request);
        resolve([]);
      }, 30_000);
      this.asked.set(request, (options) => {
        clearTimeout(timer);
        resolve(options);
      });
      this.send({ type: "probe", agent, cwd, picks, request });
    });
  }

  send(m: ToHost): void {
    this.process().post(m);
  }

  /** Connect the agent once; resolves with the status that follows. */
  connect(agent: AgentId): Promise<AgentStatus> {
    const now = this.status(agent);
    if (now.connected === true) return Promise.resolve(now);
    return new Promise((resolve) => {
      this.waiting.set(agent, [...(this.waiting.get(agent) ?? []), resolve]);
      this.send({ type: "connect", agent });
    });
  }

  stop(): void {
    this.proc?.kill();
    this.proc = null;
  }

  private process(): HostLink {
    if (this.proc) return this.proc;
    const proc = this.start();
    proc.onMessage((m) => {
      this.receive(m);
    });
    proc.onExit((code) => {
      if (this.proc !== proc) return;
      this.proc = null;
      this.live = 0;
      for (const id of this.statuses.keys())
        this.setStatus({
          id,
          connected: false,
          reason: `The agent host stopped (exit ${String(code)}); it starts again with the next message.`,
          agent: null,
        });
    });
    this.proc = proc;
    proc.post({ type: "limit", max: this.limit } satisfies ToHost);
    return proc;
  }

  private receive(m: ToMain): void {
    if (m.type === "agent-tools") {
      this.toolsAsked.get(m.request)?.(m.tools);
      this.toolsAsked.delete(m.request);
      return;
    }
    if (m.type === "agent-commands") {
      const key = `${m.agent}\u0000${m.cwd}`;
      // None, as from an agent that couldn't start, never replaces what is known.
      if (m.commands.length > 0) {
        const was = JSON.stringify(this.offers.get(key));
        this.offers.set(key, m.commands);
        if (was !== JSON.stringify(m.commands)) this.heardCommands(m.agent, m.cwd, m.commands);
      }
      if (m.request) this.commandsAsked.get(m.request)?.();
      return;
    }
    if (m.type === "agent-options") {
      if (m.request) {
        this.asked.get(m.request)?.(m.options);
        this.asked.delete(m.request);
      } else this.onChoices(m.agent, m.options);
      return;
    }
    if (m.type === "auth") {
      this.auths.set(m.agent, m.auth);
      // Signed in: whatever sign-in was showing is over.
      if (m.auth.state === "authenticated") this.signIns.delete(m.agent);
      this.onAuth({ agent: m.agent, auth: m.auth, signIn: this.signIns.get(m.agent) ?? null });
      return;
    }
    if (m.type === "sign-in") {
      const now = { phase: m.phase, url: m.url, message: m.message };
      this.signIns.set(m.agent, now);
      this.onAuth({ agent: m.agent, auth: this.auth(m.agent), signIn: now });
      return;
    }
    if (m.type === "status") {
      this.setStatus({ id: m.id, connected: m.connected, reason: m.reason, agent: m.agent });
      return;
    }
    if (m.type === "sessions") {
      this.live = m.live;
      return;
    }
    this.routes.get(m.thread)?.(m);
  }

  private setStatus(s: AgentStatus): void {
    this.statuses.set(s.id, s);
    this.onStatus(s);
    for (const w of this.waiting.get(s.id) ?? []) w(s);
    this.waiting.delete(s.id);
  }
}

/** The host's entry, built beside main's own. */
export const hostEntry = (mainDir: string) => path.join(mainDir, "agent-host.js");
export const hookEntry = (mainDir: string) => path.join(mainDir, "hook.js");
