/**
 * Anur Connect's helper, the Swift binary itself, driven as the page drives it,
 * with a fake `claude`. macOS only: it's skipped elsewhere.
 */
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { SUBPROTOCOL, ToPage, notUnderstood, type Ask } from "./protocol.ts";
import { shared } from "./shared.ts";

const mac = process.platform === "darwin";
const origin = "http://localhost:4390";
const pkg = path.resolve(import.meta.dirname, "..");
let build = "";
let binary = "";

beforeAll(() => {
  if (!mac) return;
  build = mkdtempSync(path.join(os.tmpdir(), "anur-connect-build-"));
  binary = path.join(build, "AnurConnect");
  const swift = readdirSync(path.join(pkg, "mac", "Helper")).map((f) =>
    path.join(pkg, "mac", "Helper", f),
  );
  execFileSync("xcrun", [
    "swiftc",
    "-o",
    binary,
    path.join(pkg, "mac", "main.swift"),
    path.join(pkg, "mac", "AnurConnect.swift"),
    path.join(pkg, "mac", "Updater.swift"),
    ...swift,
  ]);
  writeFileSync(path.join(build, "shared.json"), JSON.stringify(shared()));
  writeFileSync(
    path.join(build, "claude"),
    `#!${process.execPath}\nimport(${JSON.stringify(path.join(pkg, "src", "fake-claude.mjs"))});\n`,
  );
  chmodSync(path.join(build, "claude"), 0o755);
  // Kiro's CLI, at a version Anur runs and at one too old (34.1).
  const kiros: [string, string][] = [
    ["kiro-cli", "3.8.2"],
    ["kiro-cli-old", "2.9.0"],
  ];
  for (const [name, version] of kiros) {
    writeFileSync(path.join(build, name), `#!/bin/sh\necho "kiro-cli ${version}"\n`);
    chmodSync(path.join(build, name), 0o755);
  }
  // A stand-in for the login shell too: the helper starts $SHELL before every
  // agent step, and the person's own takes as long as their dotfiles do.
  writeFileSync(path.join(build, "shell"), `#!/bin/sh\nexec /bin/sh -c "$2"\n`);
  chmodSync(path.join(build, "shell"), 0o755);
  // macOS checks a new executable on its first run, and on a slow network that
  // takes about a round trip each. Run both once here so the first pairing
  // doesn't miss its wait.
  execFileSync(path.join(build, "shell"), ["-ilc", "true"]);
  execFileSync(path.join(build, "claude"), ["auth", "status"], {
    env: { ...process.env, ANUR_FAKE: build },
  });
}, 300_000);
afterAll(() => {
  if (build) rmSync(build, { recursive: true, force: true });
});

const undo: (() => void)[] = [];
afterEach(() => {
  for (const f of undo.splice(0).reverse()) f();
  // Every fake `claude` this run started, by its own path: killing the helper
  // leaves its agents running, and a test that hangs one never ends it.
  if (build) spawnSync("pkill", ["-KILL", "-f", path.join(build, "claude")]);
});

type Event = { event: string; [k: string]: unknown };

async function setup(mode: string, env: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "anur-connect-test-"));
  undo.push(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const child: ChildProcess = spawn(binary, ["--serve", "--json"], {
    env: {
      ...process.env,
      SHELL: path.join(build, "shell"),
      ANUR_SHARED: path.join(build, "shared.json"),
      ANUR_CLAUDE: path.join(build, "claude"),
      ANUR_KIRO_CLI: path.join(build, "kiro-cli"),
      ANUR_FAKE: dir,
      ANUR_FAKE_MODE: mode,
      ANUR_MAP_DIR: path.join(dir, "data"),
      ANUR_MAP_PORT: "0",
      ANUR_MAP_OPEN: "0",
      ANUR_MAP_URL: origin,
      ...env,
    },
    stdio: ["pipe", "pipe", "inherit"],
  });
  undo.push(() => child.kill("SIGKILL"));
  const events: Event[] = [];
  if (!child.stdout) throw new Error("no stdout");
  createInterface({ input: child.stdout }).on("line", (line) =>
    events.push(JSON.parse(line) as Event),
  );
  await vi.waitFor(() => {
    expect(events.find((e) => e.event === "ready")).toBeTruthy();
  }, 10_000);
  const ready = events.find((e) => e.event === "ready") as unknown as {
    port: number;
    link: string;
  };
  const token = () => readFileSync(path.join(dir, "data", "token"), "utf8");
  const turns = () =>
    existsSync(path.join(dir, "turns.jsonl"))
      ? readFileSync(path.join(dir, "turns.jsonl"), "utf8")
          .trim()
          .split("\n")
          .map(
            (l) =>
              JSON.parse(l) as {
                args: string[];
                prompt: string;
                env: Record<string, string>;
                pid: number;
              },
          )
      : [];
  const open = (secret: string, from = origin, headers: Record<string, string> = {}) =>
    new Promise<{ socket: WebSocket; got: ToPage[] } | null>((resolve) => {
      const socket = new WebSocket(`ws://127.0.0.1:${String(ready.port)}`, [SUBPROTOCOL, secret], {
        origin: from,
        headers,
      });
      const got: ToPage[] = [];
      socket.on("message", (data: Buffer) => {
        const raw: unknown = JSON.parse(data.toString());
        const answer = notUnderstood(raw);
        if (answer) socket.send(JSON.stringify(answer));
        else got.push(ToPage.parse(raw));
      });
      socket.on("open", () => {
        undo.push(() => {
          socket.terminate();
        });
        resolve({ socket, got });
      });
      socket.on("error", () => {
        resolve(null);
      });
    });
  const paired = async () => {
    const page = await open(`token.${token()}`);
    if (!page) throw new Error("not paired");
    await vi.waitFor(() => {
      expect(page.got[0]?.type).toBe("ready");
    });
    return page;
  };
  return { dir, child, events, ready, token, turns, open, paired };
}

const ask = (over: Partial<Ask> = {}): Ask => ({
  type: "ask",
  turn: randomUUID(),
  message: "Plan it",
  map: "# Trip\n",
  changed: false,
  selected: null,
  about: null,
  session: null,
  history: [{ who: "person", text: "Somewhere warm" }],
  mode: "auto",
  model: null,
  effort: "high",
  ...over,
});

const doneOf = (got: ToPage[]) => got.filter((m) => m.type === "done");

describe.skipIf(!mac)("Anur Connect's helper", () => {
  it("pairs by its link, once, and never echoes the secret", async () => {
    const { ready, open, token } = await setup("done");
    expect(Number(/until=(\d+)/.exec(ready.link)?.[1]) - Date.now()).toBeGreaterThan(9 * 60 * 1000);
    const code = `code.${/pair=([0-9a-f]+)/.exec(ready.link)?.[1] ?? ""}`;
    const page = await open(code);
    expect(page?.socket.protocol).toBe(SUBPROTOCOL);
    await vi.waitFor(() => {
      expect(page?.got[0]).toMatchObject({
        type: "ready",
        token: token(),
        version: 3,
        agent: { name: "Claude Code", state: "ready" },
      });
    });
    expect(await open(code)).toBeNull();
  });

  it("lists every agent Anur supports, each with its version, found or not (34.1)", async () => {
    const one = await (await setup("done")).paired();
    expect(one.got[0]).toMatchObject({
      agent: { id: "claude-code", state: "ready", version: "2.1.337" },
      agents: [
        { id: "claude-code", state: "ready", version: "2.1.337" },
        { id: "kiro", name: "Kiro", state: "ready", version: "3.8.2" },
      ],
    });
    const old = await (
      await setup("done", { ANUR_KIRO_CLI: path.join(build, "kiro-cli-old") })
    ).paired();
    expect(old.got[0]).toMatchObject({
      agents: [{}, { id: "kiro", state: "old", version: "2.9.0" }],
    });
    const none = await (await setup("done", { ANUR_KIRO_CLI: path.join(build, "none") })).paired();
    expect(none.got[0]).toMatchObject({ agents: [{}, { id: "kiro", state: "missing" }] });
    expect((none.got[0] as { agents: object[] }).agents[1]).not.toHaveProperty("version");
  });

  it("keeps which agents are on, only ones it can run, never turning off the last (34.3)", async () => {
    const { paired, dir } = await setup("done");
    const page = await paired();
    expect(page.got[0]).toMatchObject({
      default: "claude-code",
      agents: [
        { id: "claude-code", runs: true, on: true },
        { id: "kiro", runs: false, on: false },
      ],
    });
    const after = async (m: object) => {
      const n = page.got.length;
      page.socket.send(JSON.stringify(m));
      await vi.waitFor(() => {
        expect(page.got.length).toBeGreaterThan(n);
      });
      return page.got.at(-1) as {
        type: string;
        agents: { id: string; on: boolean }[];
        default: string;
      };
    };
    // Kiro can't run chats from Connect yet: its switch doesn't take.
    expect((await after({ type: "set-agent", id: "kiro", on: true })).agents[1]?.on).toBe(false);
    expect((await after({ type: "set-default", id: "kiro" })).default).toBe("claude-code");
    // The last one on stays on.
    expect((await after({ type: "set-agent", id: "claude-code", on: false })).agents[0]?.on).toBe(
      true,
    );
    // Kept by Connect, on this Mac.
    expect(JSON.parse(readFileSync(path.join(dir, "data", "agents.json"), "utf8"))).toEqual({
      on: ["claude-code"],
      default: "claude-code",
    });
  });

  it("says it can't update itself when run from the repo, rather than leave the page waiting (34.2)", async () => {
    const page = await (await setup("done")).paired();
    expect(page.got[0]).toMatchObject({ type: "ready", updates: false });
    page.socket.send(JSON.stringify({ type: "update" }));
    await vi.waitFor(() => {
      expect(page.got.at(-1)).toEqual({ type: "update", phase: "unsupported" });
    });
  });

  it("names Claude Code's own models and default mode, its older models left out", async () => {
    const { ready, open } = await setup("done");
    const page = await open(`code.${/pair=([0-9a-f]+)/.exec(ready.link)?.[1] ?? ""}`);
    await vi.waitFor(() => {
      expect(page?.got[0]).toMatchObject({
        agent: {
          mode: "auto",
          models: [
            {
              value: "default",
              name: "Default (recommended)",
              description: "Opus 5.5",
              efforts: ["low", "medium", "high"],
            },
            { value: "opus", name: "Opus 5.5", description: "Complex tasks" },
          ],
        },
      });
    });
  });

  it("pairs Chrome, which sends its subprotocols with spaces", async () => {
    const { ready, token } = await setup("done");
    // Raw, as Chrome sends it: ws's own client leaves out the space.
    const { createConnection } = await import("node:net");
    const said = await new Promise<string>((resolve) => {
      const socket = createConnection(ready.port, "127.0.0.1", () => {
        socket.write(
          [
            "GET / HTTP/1.1",
            `Host: 127.0.0.1:${String(ready.port)}`,
            "Upgrade: websocket",
            "Connection: Upgrade",
            `Origin: ${origin}`,
            "Sec-WebSocket-Version: 13",
            "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
            `Sec-WebSocket-Protocol: ${SUBPROTOCOL}, token.${token()}`,
            "",
            "",
          ].join("\r\n"),
        );
      });
      socket.once("data", (d) => {
        resolve(d.toString());
        socket.destroy();
      });
    });
    expect(said).toMatch(/^HTTP\/1\.1 101/);
  });

  it("refuses another site, a rebound name and a wrong secret", async () => {
    const { open, token } = await setup("done");
    expect(await open(`token.${token()}`, "https://evil.example")).toBeNull();
    expect(await open(`token.${token()}`, origin, { Host: "evil.example:4388" })).toBeNull();
    expect(await open("token.nope")).toBeNull();
  });

  it("runs the agent's own sign-in, then says how the agent stands", async () => {
    const { paired, events } = await setup("signed-out");
    const page = await paired();
    expect(page.got[0]).toMatchObject({ agent: { state: "signed-out" } });
    page.socket.send(JSON.stringify({ type: "sign-in" }));
    await vi.waitFor(() => {
      expect(page.got.at(-1)).toMatchObject({ type: "agent", agent: { state: "ready" } });
    });
    expect(events).toContainEqual({ event: "status", pages: 1, agent: "Claude Code connected" });
  });

  it("runs the agent at full power, in the mode picked, outside the session it came from", async () => {
    const { paired, turns } = await setup("done", {
      CLAUDECODE: "1",
      CLAUDE_CODE_OAUTH_TOKEN: "x",
    });
    const page = await paired();
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    });
    expect(page.got.map((m) => m.type)).toEqual(["ready", "session", "message", "text", "done"]);
    const [turn] = turns();
    const value = (flag: string) => turn?.args[turn.args.indexOf(flag) + 1];
    // The person's own tools, connectors and settings: none of them are cut (32.5).
    for (const cut of ["--tools", "--setting-sources", "--strict-mcp-config", "--system-prompt"])
      expect(turn?.args).not.toContain(cut);
    expect(value("--permission-mode")).toBe("auto");
    expect(value("--effort")).toBe("high");
    expect(value("--permission-prompt-tool")).toBe("mcp__map__ask_permission");
    expect(value("--append-system-prompt")).toContain("all their tools and connectors");
    expect(turn?.args.join(" ")).not.toMatch(/skip-permissions|bypassPermissions/);
    const allowed = (value("--allowedTools") ?? "").split(",");
    expect(allowed).toContain("mcp__map__anur_report_run");
    expect(allowed).not.toContain("mcp__map__ask_permission");
    for (const tool of allowed) expect(tool).toMatch(/^mcp__map__/);
    expect(turn?.env).toEqual({ CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" });
    expect(turn?.prompt).toContain("# Trip");
  });

  it("serves the tools to this turn's agent only, and passes a bad call back", async () => {
    const { paired, dir } = await setup("tools");
    const page = await paired();
    page.socket.on("message", (data: Buffer) => {
      const m = JSON.parse(data.toString()) as ToPage;
      if (m.type === "tool" && m.tool.name === "read_map")
        page.socket.send(
          JSON.stringify({ type: "tool-result", call: m.call, ok: true, text: "# Trip" }),
        );
    });
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    const tools = JSON.parse(readFileSync(path.join(dir, "tools.json"), "utf8")) as {
      url: string;
      refused: number[];
      list: { result: { tools: { name: string }[] } };
      said: { result: { content: { text: string }[]; isError: boolean } };
      bad: { result: { content: { text: string }[]; isError: boolean } };
    };
    expect(tools.refused).toEqual([404, 404]);
    expect(tools.list.result.tools.map((t) => t.name)).toEqual([
      "read_map",
      "change_map",
      "offer_options",
      "anur_report_run",
      "ask_permission",
      "name_thread",
    ]);
    expect(tools.said.result).toMatchObject({ isError: false, content: [{ text: "# Trip" }] });
    expect(tools.bad.result.isError).toBe(true);
    expect(tools.bad.result.content[0]?.text).toMatch(/^Not understood/);
    // With the turn over, its tools are gone.
    const rpc = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect((await fetch(tools.url, { method: "POST", body: rpc })).status).toBe(404);
  });

  it("passes the agent's own steps to the page, and not a subagent's", async () => {
    const { paired } = await setup("steps");
    const page = await paired();
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    });
    expect(page.got.filter((m) => m.type === "step")).toMatchObject([
      { id: "s1", title: "mcp__claude_ai_Gmail__send_email", status: "running" },
      { id: "s1", status: "completed" },
    ]);
  });

  it("asks the page before a tool runs, and passes its answer back (32.6)", async () => {
    const { paired, dir } = await setup("permission");
    const page = await paired();
    page.socket.on("message", (data: Buffer) => {
      const m = JSON.parse(data.toString()) as ToPage;
      if (m.type === "tool" && m.tool.name === "ask_permission")
        page.socket.send(
          JSON.stringify({
            type: "tool-result",
            call: m.call,
            ok: true,
            text: JSON.stringify({ behavior: "allow", updatedInput: m.tool.args.input }),
          }),
        );
    });
    page.socket.send(JSON.stringify(ask({ mode: "default" })));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    const said = JSON.parse(readFileSync(path.join(dir, "permission.json"), "utf8")) as {
      result: { content: { text: string }[] };
    };
    expect(JSON.parse(said.result.content[0]?.text ?? "")).toEqual({
      behavior: "allow",
      updatedInput: { command: "ls" },
    });
  });

  it("refuses a mode Claude Code doesn't have", async () => {
    const { paired } = await setup("done");
    const page = await paired();
    page.socket.send(JSON.stringify({ ...ask(), mode: "yolo" }));
    await new Promise((resolve) => page.socket.once("close", resolve));
  });

  it("never resumes a session it didn't make", async () => {
    const { paired, turns } = await setup("done");
    const page = await paired();
    const theirs = randomUUID();
    page.socket.send(JSON.stringify(ask({ session: theirs })));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    });
    expect(turns()[0]?.args).not.toContain("--resume");
    expect(turns()[0]?.args).not.toContain(theirs);
  });

  it("resumes its own, and starts again from what was said when it's gone", async () => {
    const { paired, turns } = await setup("no-session");
    const page = await paired();
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    });
    const session = page.got.find((m) => m.type === "session");
    page.socket.send(
      JSON.stringify(ask({ session: session?.type === "session" ? session.session : null })),
    );
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(2);
    });
    const [, resumed, again] = turns();
    expect(resumed?.args).toContain("--resume");
    expect(resumed?.prompt).not.toContain("Somewhere warm");
    expect(again?.args).not.toContain("--resume");
    expect(again?.prompt).toContain("Somewhere warm");
    expect(again?.prompt).toContain("# Trip");
    expect(doneOf(page.got)[1]).toMatchObject({ error: null });
  });

  it("runs threads side by side, each with its own session and tools", async () => {
    const { paired, turns, dir } = await setup("gate");
    const page = await paired();
    page.socket.send(JSON.stringify(ask()));
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(turns()).toHaveLength(2);
    });
    const [a, b] = turns();
    const flag = (t: typeof a, f: string) => t?.args[t.args.indexOf(f) + 1];
    expect(flag(a, "--session-id")).not.toBe(flag(b, "--session-id"));
    expect(flag(a, "--mcp-config")).not.toBe(flag(b, "--mcp-config"));
    writeFileSync(path.join(dir, "release"), "");
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(2);
    });
  });

  it("stops one thread and leaves the other running", async () => {
    const { paired, turns, dir } = await setup("hang");
    const page = await paired();
    const first = ask();
    page.socket.send(JSON.stringify(first));
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(turns()).toHaveLength(2);
    });
    page.socket.send(JSON.stringify({ type: "stop", turn: first.turn }));
    await vi.waitFor(() => {
      expect(page.got.at(-1)).toMatchObject({ type: "done", turn: first.turn, stopped: true });
    });
    const session = page.got.find((m) => m.type === "session" && m.turn === first.turn);
    const sessionOf = (t: { args: string[] }) => t.args[t.args.indexOf("--session-id") + 1];
    const stopped = (t: { pid: number }) => existsSync(path.join(dir, `stopped-${String(t.pid)}`));
    const all = turns();
    expect(all.filter(stopped).map(sessionOf)).toEqual([
      session?.type === "session" ? session.session : "",
    ]);
    expect(all.filter((t) => !stopped(t))).toHaveLength(1);
  });

  it("stops the turn when the page goes", async () => {
    const { paired, turns, dir } = await setup("hang");
    const page = await paired();
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(turns()).toHaveLength(1);
    });
    page.socket.close();
    await vi.waitFor(() => {
      expect(existsSync(path.join(dir, `stopped-${String(turns()[0]?.pid)}`))).toBe(true);
    });
  });

  it("says when its port is taken, rather than waiting for good", async () => {
    const { createServer } = await import("node:net");
    const held = createServer();
    await new Promise<void>((resolve) => held.listen(0, "127.0.0.1", resolve));
    undo.push(() => held.close());
    const port = (held.address() as { port: number }).port;
    const child = spawn(binary, ["--serve", "--json"], {
      env: {
        ...process.env,
        ANUR_SHARED: path.join(build, "shared.json"),
        ANUR_MAP_PORT: String(port),
        ANUR_MAP_OPEN: "0",
        ANUR_MAP_DIR: mkdtempSync(path.join(os.tmpdir(), "anur-connect-test-")),
      },
      stdio: ["pipe", "pipe", "ignore"],
    });
    undo.push(() => child.kill("SIGKILL"));
    let said = "";
    child.stdout.on("data", (d: Buffer) => (said += d.toString()));
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    expect(code).toBe(1);
    expect(said).toContain('"in-use"');
  });

  it("closes on a message it can't read", async () => {
    const { paired } = await setup("done");
    const page = await paired();
    const closed = new Promise<number>((resolve) => page.socket.on("close", resolve));
    page.socket.send(JSON.stringify({ type: "ask", turn: "nope" }));
    expect(await closed).toBe(1008);
  });
});
