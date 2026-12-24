/**
 * Anur Connect's helper, the Swift binary itself, driven as the page drives it,
 * with a fake `claude`. macOS only: it's skipped elsewhere.
 */
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { THINKING_TOOLS } from "../../desktop/src/agent/thinking-tools.ts";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { SUBPROTOCOL, ToPage, VOICE_CALLS, notUnderstood, type Ask } from "./protocol.ts";
import { shared } from "./shared.ts";
import { buildHost } from "../scripts/build-host.mjs";

const mac = process.platform === "darwin";
// "ready" follows seven agent checks run one by one: about 0.5 s, more on a busy run.
const READY_WAIT = { timeout: 10_000 };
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
  // The Mac app's agent host, as Connect ships it (34.11), with a stand-in for
  // Claude Code's ACP adapter where the real one goes.
  buildHost(path.join(build, "host"));
  copyFileSync(path.join(pkg, "src", "fake-acp.mjs"), path.join(build, "host", "acp-adapter.js"));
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
    // Started as Kiro's ACP server (34.5), it leaves a mark and ends.
    writeFileSync(
      path.join(build, name),
      `#!/bin/sh\nif [ "$1" = acp ]; then touch "$ANUR_FAKE/kiro-acp"; exit 1; fi\necho "kiro-cli ${version}"\n`,
    );
    chmodSync(path.join(build, name), 0o755);
  }
  // Grok's CLI, at a version Anur runs and at one too old.
  for (const [name, version] of [
    ["grok", "2.0.20"],
    ["grok-old", "2.0.1"],
  ] as const) {
    writeFileSync(path.join(build, name), `#!/bin/sh\necho "grok ${version} (fake)"\n`);
    chmodSync(path.join(build, name), 0o755);
  }
  // GitHub Copilot CLI, at a version Anur runs.
  writeFileSync(path.join(build, "copilot"), `#!/bin/sh\necho "GitHub Copilot CLI 1.0.130."\n`);
  chmodSync(path.join(build, "copilot"), 0o755);
  // OpenCode, at a version Anur runs.
  writeFileSync(path.join(build, "opencode"), `#!/bin/sh\necho "1.19.9"\n`);
  chmodSync(path.join(build, "opencode"), 0o755);
  // Codex, at a version Anur runs.
  writeFileSync(path.join(build, "codex"), `#!/bin/sh\necho "codex-cli 0.174.0"\n`);
  chmodSync(path.join(build, "codex"), 0o755);
  // Antigravity CLI, at a version Anur runs.
  writeFileSync(path.join(build, "agy"), `#!/bin/sh\necho "1.6.4"\n`);
  chmodSync(path.join(build, "agy"), 0o755);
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
    // Connect's host may still be writing here as the test ends: try again, briefly.
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const child: ChildProcess = spawn(binary, ["--serve", "--json"], {
    env: {
      ...process.env,
      SHELL: path.join(build, "shell"),
      ANUR_SHARED: path.join(build, "shared.json"),
      ANUR_CLAUDE: path.join(build, "claude"),
      ANUR_HOST: path.join(build, "host"),
      // Its own home, so Kiro's guard never lands in the person's ~/.kiro.
      HOME: path.join(dir, "home"),
      ANUR_KIRO_CLI: path.join(build, "kiro-cli"),
      ANUR_GROK_CLI: path.join(build, "grok"),
      ANUR_COPILOT_CLI: path.join(build, "copilot"),
      ANUR_OPENCODE_CLI: path.join(build, "opencode"),
      ANUR_CODEX_CLI: path.join(build, "codex"),
      ANUR_AGY_CLI: path.join(build, "agy"),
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
                session: string;
                resumed: boolean;
                prompt: string;
                token: string | null;
                system: string | null;
                allow: string[];
                tools: string[] | null;
                options: Record<string, string>;
                env: Record<string, string>;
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
    }, READY_WAIT);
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
    }, READY_WAIT);
    expect(await open(code)).toBeNull();
  });

  it("says which of voice mode's calls it answers: all the page may ask", async () => {
    const one = await (await setup("done")).paired();
    expect(one.got[0]).toMatchObject({ voiceCalls: [...VOICE_CALLS].sort() });
  });

  it("lists every agent Anur supports, each with its version, found or not (34.1)", async () => {
    const one = await (await setup("done")).paired();
    expect(one.got[0]).toMatchObject({
      agent: { id: "claude-code", state: "ready", version: "2.1.337" },
      agents: [
        { id: "claude-code", state: "ready", version: "2.1.337" },
        { id: "kiro", name: "Kiro", state: "ready", version: "3.8.2" },
        { id: "grok", name: "Grok", state: "ready", version: "2.0.20" },
        { id: "copilot", name: "Copilot", state: "ready", version: "1.0.130" },
        { id: "opencode", name: "OpenCode", state: "ready", version: "1.19.9" },
        { id: "codex", name: "Codex", state: "ready", version: "0.174.0" },
        { id: "antigravity", name: "Antigravity", state: "ready", version: "1.6.4" },
      ],
    });
    const old = await (
      await setup("done", { ANUR_KIRO_CLI: path.join(build, "kiro-cli-old") })
    ).paired();
    expect(old.got[0]).toMatchObject({
      agents: [{}, { id: "kiro", state: "old", version: "2.9.0" }, {}, {}, {}, {}, {}],
    });
    const none = await (await setup("done", { ANUR_KIRO_CLI: path.join(build, "none") })).paired();
    expect(none.got[0]).toMatchObject({
      agents: [{}, { id: "kiro", state: "missing" }, {}, {}, {}, {}, {}],
    });
    expect((none.got[0] as { agents: object[] }).agents[1]).not.toHaveProperty("version");
    const oldGrok = await (
      await setup("done", { ANUR_GROK_CLI: path.join(build, "grok-old") })
    ).paired();
    expect(oldGrok.got[0]).toMatchObject({
      agents: [{}, {}, { id: "grok", state: "old", version: "2.0.1" }, {}, {}, {}, {}],
    });
  });

  it("keeps which agents are on, Kiro's guard with it, never turning off the last (34.3, 34.5)", async () => {
    const { paired, dir } = await setup("done");
    const page = await paired();
    expect(page.got[0]).toMatchObject({
      default: "claude-code",
      agents: [
        { id: "claude-code", runs: true, on: true },
        { id: "kiro", runs: true, on: false },
        { id: "grok", runs: true, on: false },
        { id: "copilot", runs: true, on: false },
        { id: "opencode", runs: true, on: false },
        { id: "codex", runs: true, on: false },
        { id: "antigravity", runs: true, on: false },
      ],
    });
    const after = async (m: object) => {
      const n = page.got.length;
      page.socket.send(JSON.stringify(m));
      // Connect answers once it has read the agents again (readAgent), as the guards' waits allow
      // for: under a busy machine that took over the 1 s default and the test failed (2026-12-12).
      await vi.waitFor(
        () => {
          expect(page.got.length).toBeGreaterThan(n);
        },
        { timeout: 10_000 },
      );
      return page.got.at(-1) as {
        type: string;
        agents: { id: string; on: boolean }[];
        default: string;
      };
    };
    // Kiro on: its guard goes into Kiro's hooks, in this test's own home.
    expect((await after({ type: "set-agent", id: "kiro", on: true })).agents[1]?.on).toBe(true);
    const guard = path.join(dir, "home", ".kiro", "hooks", "anur.json");
    await vi.waitFor(() => {
      expect(existsSync(guard)).toBe(true);
    }, 10_000);
    expect(readFileSync(guard, "utf8")).toContain(path.join(dir, "data", "kiro", "guard.sh"));
    expect(readFileSync(path.join(dir, "data", "kiro", "guard.sh"), "utf8")).toContain(
      "BUN_BE_BUN=1 exec",
    );
    expect((await after({ type: "set-default", id: "kiro" })).default).toBe("kiro");
    // Kiro off again: its own guard comes out, and the default goes back to one still on.
    expect((await after({ type: "set-agent", id: "kiro", on: false })).default).toBe("claude-code");
    await vi.waitFor(() => {
      expect(existsSync(guard)).toBe(false);
    }, 10_000);
    // Copilot's guard goes into its global hooks the same way, and out again.
    const copilotGuard = path.join(dir, "home", ".copilot", "hooks", "anur.json");
    await after({ type: "set-agent", id: "copilot", on: true });
    await vi.waitFor(() => {
      expect(existsSync(copilotGuard)).toBe(true);
    }, 10_000);
    expect(readFileSync(copilotGuard, "utf8")).toContain(
      path.join(dir, "data", "copilot", "guard.sh"),
    );
    await after({ type: "set-agent", id: "copilot", on: false });
    await vi.waitFor(() => {
      expect(existsSync(copilotGuard)).toBe(false);
    }, 10_000);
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

  it("runs a chat on the agent it names when that one's on, else the default (34.5)", async () => {
    const { paired, turns, dir } = await setup("done");
    const page = await paired();
    // Kiro off: a chat naming it runs on the default, Claude Code.
    page.socket.send(JSON.stringify({ ...ask(), agent: "kiro" }));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    expect(turns()).toHaveLength(1);
    expect(existsSync(path.join(dir, "kiro-acp"))).toBe(false);
    // Kiro on: the chat goes to Kiro's own ACP server.
    page.socket.send(JSON.stringify({ type: "set-agent", id: "kiro", on: true }));
    await vi.waitFor(() => {
      expect(page.got.at(-1)).toMatchObject({
        type: "agent",
        agents: [{}, { id: "kiro", on: true }, {}, {}, {}, {}, {}],
      });
    }, READY_WAIT);
    page.socket.send(JSON.stringify({ ...ask(), agent: "kiro" }));
    await vi.waitFor(() => {
      expect(existsSync(path.join(dir, "kiro-acp"))).toBe(true);
    }, 10_000);
    expect(turns()).toHaveLength(1);
  });

  it("keeps a file the page couldn't read beside the chat, and tells the agent where (35.7)", async () => {
    const { paired, turns, dir } = await setup("done");
    const page = await paired();
    expect(page.got[0]).toMatchObject({ type: "ready", files: true });
    const bytes = Buffer.from("%PDF-1.4 a scanned page, as pictures");
    page.socket.send(
      JSON.stringify({
        ...ask(),
        files: [{ name: "Pegasus.pdf", data: bytes.toString("base64") }],
      }),
    );
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    const said = turns()[0]?.prompt ?? "";
    const kept = /- (\/\S+Pegasus\.pdf)/.exec(said)?.[1];
    expect(said).toContain("They attached these files, saved on this Mac");
    expect(kept?.startsWith(path.join(dir, "data", "map", "files"))).toBe(true);
    expect(kept && readFileSync(kept).equals(bytes)).toBe(true);
    // A name that would leave its folder is no file at all: the message is refused.
    page.socket.send(
      JSON.stringify({
        ...ask(),
        files: [{ name: "../escape.pdf", data: bytes.toString("base64") }],
      }),
    );
    await vi.waitFor(() => {
      expect(page.socket.readyState).toBeGreaterThan(1);
    }, 10_000);
    expect(existsSync(path.join(dir, "data", "map", "escape.pdf"))).toBe(false);
  });

  it("reads an agent's own choices as the Mac app does, with picks set first (34.5)", async () => {
    const page = await (await setup("done")).paired();
    expect(page.got[0]).toMatchObject({ type: "ready", probes: true });
    const probe = async (picks?: { id: string; value: string }[]) => {
      const request = randomUUID();
      page.socket.send(
        JSON.stringify({
          type: "probe",
          agent: "claude-code",
          request,
          ...(picks ? { picks } : {}),
        }),
      );
      await vi.waitFor(() => {
        expect(page.got.some((m) => m.type === "options" && m.request === request)).toBe(true);
      }, 10_000);
      const m = page.got.find((x) => x.type === "options" && x.request === request);
      return m?.type === "options" ? m.options : [];
    };
    expect((await probe()).map((o) => o.id)).toEqual(["mode", "model"]);
    // A model with its own effort levels, picked first: its effort comes with it.
    const opus = await probe([{ id: "model", value: "opus" }]);
    expect(opus.map((o) => o.id)).toEqual(["mode", "model", "effort"]);
    expect(opus.find((o) => o.id === "model")?.current).toBe("opus");
  });

  it("sets the agent's own choices a chat picked, by their IDs (34.5)", async () => {
    const { paired, turns } = await setup("done");
    const page = await paired();
    page.socket.send(
      JSON.stringify({
        ...ask(),
        options: [
          { id: "mode", value: "plan" },
          { id: "model", value: "opus" },
        ],
      }),
    );
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    expect(turns()[0]?.options).toMatchObject({ mode: "plan", model: "opus" });
    // The chat's session, its own choices as they stand, for the chat's own menus.
    const told = page.got.filter((m) => m.type === "session-options").at(-1);
    expect(
      told?.type === "session-options" ? told.options.find((o) => o.id === "model")?.current : null,
    ).toBe("opus");
  });

  it("says it can't update itself when run from the repo, rather than leave the page waiting (34.2)", async () => {
    const page = await (await setup("done")).paired();
    expect(page.got[0]).toMatchObject({ type: "ready", updates: false });
    page.socket.send(JSON.stringify({ type: "update" }));
    await vi.waitFor(() => {
      expect(page.got.at(-1)).toEqual({ type: "update", phase: "unsupported" });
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
    // Signing in, then reading the agents again, runs their checks one by one, as "ready" does.
    await vi.waitFor(() => {
      expect(page.got.at(-1)).toMatchObject({ type: "agent", agent: { state: "ready" } });
    }, READY_WAIT);
    expect(events).toContainEqual({ event: "status", pages: 1, agent: "Connected" });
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
    }, 10_000);
    // The session's own choices come too, for the chat's menus (34.5).
    expect(page.got.map((m) => m.type).filter((t) => t !== "session-options")).toEqual([
      "ready",
      "session",
      "message",
      "text",
      "usage",
      "done",
    ]);
    const [turn] = turns();
    // Through the Mac app's agent host (34.11): the mode and effort picked, the map's
    // instructions added to the agent's own, and only the map's tools never asking.
    expect(turn?.options).toMatchObject({ mode: "auto", effort: "high" });
    expect(turn?.system).toContain("all their tools and connectors");
    expect(turn?.allow).toContain("mcp__anur__anur_report_run");
    expect(turn?.allow).not.toContain("mcp__anur__ask_permission");
    for (const tool of turn?.allow ?? []) expect(tool).toMatch(/^mcp__anur__/);
    // Outside the session Connect was started from.
    expect(turn?.env).not.toHaveProperty("CLAUDECODE");
    expect(turn?.env).not.toHaveProperty("CLAUDE_CODE_OAUTH_TOKEN");
    expect(turn?.env).toMatchObject({ CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" });
    expect(turn?.prompt).toContain("# Trip");
    // An older page says nothing of thinking: all of Claude Code's tools, as a run gets.
    expect(turn?.tools).toBeNull();
  });

  it("opens a session ahead for the next new chat, which takes it; a run opens its own", async () => {
    const { paired, turns, dir } = await setup("done");
    const opened = () =>
      existsSync(path.join(dir, "sessions.jsonl"))
        ? readFileSync(path.join(dir, "sessions.jsonl"), "utf8")
            .trim()
            .split("\n")
            .map((l) => JSON.parse(l) as { session: string; tools: string[] | null })
        : [];
    const page = await paired();
    // Open before anything is asked, with a thinking chat's tools.
    await vi.waitFor(() => {
      expect(opened()).toHaveLength(1);
    }, 10_000);
    const [ahead] = opened();
    expect(ahead?.tools).toEqual([...THINKING_TOOLS]);
    page.socket.send(JSON.stringify(ask({ thinking: true })));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    expect(turns()[0]?.session).toBe(ahead?.session);
    // The next one opens for the chat after.
    await vi.waitFor(() => {
      expect(opened()).toHaveLength(2);
    }, 10_000);
    const next = opened()[1]?.session;
    // A run doesn't take it: it gets every tool, in a session of its own.
    page.socket.send(JSON.stringify(ask({ thinking: false })));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(2);
    }, 10_000);
    expect(turns()[1]?.session).not.toBe(next);
    expect(opened().find((s) => s.session === turns()[1]?.session)?.tools).toBeNull();
  });

  it("gives a thinking chat the Mac's thinking chats' tools, a run all of them", async () => {
    const { paired, turns } = await setup("done");
    const page = await paired();
    page.socket.send(JSON.stringify(ask({ thinking: true })));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    page.socket.send(JSON.stringify(ask({ thinking: false })));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(2);
    }, 10_000);
    const [chat, run] = turns();
    expect(chat?.tools).toEqual([...THINKING_TOOLS]);
    // As the Mac's chats do: a chat can start subagents, as in Claude Code ("Never less able").
    expect(chat?.tools).toContain("Agent");
    expect(run?.tools).toBeNull();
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
      "anur_list_inputs",
      "anur_read_input",
      "anur_run_action",
      "name_thread",
    ]);
    // The ones called on most turns load with the prompt; the rest wait for a tool search.
    const upFront = (
      tools.list.result.tools as { name: string; _meta?: Record<string, unknown> }[]
    ).flatMap((t) => (t._meta?.["anthropic/alwaysLoad"] === true ? [t.name] : []));
    expect(upFront).toEqual(["read_map", "change_map", "offer_options", "name_thread"]);
    expect(tools.said.result).toMatchObject({ isError: false, content: [{ text: "# Trip" }] });
    expect(tools.bad.result.isError).toBe(true);
    expect(tools.bad.result.content[0]?.text).toMatch(/^Not understood/);
    // With the turn over, its tools are gone.
    const rpc = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect((await fetch(tools.url, { method: "POST", body: rpc })).status).toBe(404);
  });

  it("passes calls still being written to the page, each item once it's whole", async () => {
    const { paired } = await setup("draft");
    const page = await paired();
    page.socket.send(JSON.stringify(ask({ thinking: true })));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    const drafts = page.got.flatMap((m) => (m.type === "draft" ? [[m.tool, m.args]] : []));
    const budget = { op: "add", parent: ["Trip"], name: "Budget" };
    expect(drafts).toEqual([
      ["change_map", { changes: [budget] }],
      ["change_map", { changes: [budget, { op: "add", parent: ["Trip"], name: "When" }] }],
      ["offer_options", { choice: "Stay", options: [{ title: "Inn", text: "Cheap" }] }],
    ]);
  });

  it("passes the agent's own steps to the page", async () => {
    const { paired } = await setup("steps");
    const page = await paired();
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    const steps = page.got.filter((m) => m.type === "step");
    expect(steps[0]).toMatchObject({
      id: "s1",
      title: "mcp__claude_ai_Gmail__send_email",
      status: "running",
    });
    // A finished one carries what the page keeps as an input (4.3).
    expect(steps.at(-1)).toMatchObject({
      id: "s1",
      status: "completed",
      name: "mcp__claude_ai_Gmail__send_email",
      input: { to: "a@example.com" },
      output: "mcp__claude_ai_Gmail__send_email done",
    });
    expect(steps[0]).not.toHaveProperty("output");
    // The turn's tokens reach the page before its end, for its timings.
    const usage = page.got.findIndex((m) => m.type === "usage");
    expect(page.got[usage]).toMatchObject({
      input: 1200,
      output: 80,
      cacheRead: 1000,
      cacheWrite: 20,
    });
    expect(usage).toBeLessThan(page.got.findIndex((m) => m.type === "done"));
  });

  it("asks the page before a tool runs, and passes its answer back (32.6)", async () => {
    const { paired, dir } = await setup("permission");
    const page = await paired();
    let asked: unknown = null;
    page.socket.on("message", (data: Buffer) => {
      const m = JSON.parse(data.toString()) as ToPage;
      if (m.type === "tool" && m.tool.name === "ask_permission") {
        asked = m.tool.args;
        page.socket.send(
          JSON.stringify({
            type: "tool-result",
            call: m.call,
            ok: true,
            text: JSON.stringify({ behavior: "allow", updatedInput: m.tool.args.input }),
          }),
        );
      }
    });
    page.socket.send(JSON.stringify(ask({ mode: "default" })));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    expect(asked).toEqual({ tool_name: "Bash", input: { command: "ls" } });
    // The person's yes, as the agent's own allow option.
    expect(JSON.parse(readFileSync(path.join(dir, "permission.json"), "utf8"))).toMatchObject({
      outcome: { outcome: "selected", optionId: "allow" },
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
    }, 10_000);
    expect(turns()[0]?.resumed).toBe(false);
    expect(turns()[0]?.session).not.toBe(theirs);
  });

  it(
    "resumes its own session, the earlier chat left out of the prompt",
    { timeout: 20_000 },
    async () => {
      const { paired, turns } = await setup("done");
      const page = await paired();
      page.socket.send(JSON.stringify(ask()));
      await vi.waitFor(() => {
        expect(doneOf(page.got)).toHaveLength(1);
      }, 10_000);
      const session = page.got.find((m) => m.type === "session");
      page.socket.send(
        JSON.stringify(
          ask({
            session: session?.type === "session" ? session.session : null,
            used: "USED-LIST",
            inputs: "INPUTS-LIST",
            inputsChanged: false,
          }),
        ),
      );
      await vi.waitFor(() => {
        expect(doneOf(page.got)).toHaveLength(2);
      }, 10_000);
      const [, resumed] = turns();
      // A resumed session has them already; inputs go again only when they changed.
      expect(resumed?.prompt).not.toContain("USED-LIST");
      expect(resumed?.prompt).not.toContain("INPUTS-LIST");
      expect(resumed?.resumed).toBe(true);
      expect(resumed?.session).toBe(session?.type === "session" ? session.session : "");
      expect(resumed?.prompt).not.toContain("Somewhere warm");
    },
  );

  it("starts again from what was said when its session is gone", { timeout: 20_000 }, async () => {
    const { paired, turns } = await setup("no-session");
    const page = await paired();
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(1);
    }, 10_000);
    const session = page.got.find((m) => m.type === "session");
    page.socket.send(
      JSON.stringify(
        ask({
          session: session?.type === "session" ? session.session : null,
          used: "USED-LIST",
          inputs: "INPUTS-LIST",
          inputsChanged: false,
        }),
      ),
    );
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(2);
    }, 10_000);
    const [, again] = turns();
    // Rebuilt, as on the Mac: what it used and the inputs carried to it.
    expect(again?.prompt).toContain("USED-LIST");
    expect(again?.prompt).toContain("INPUTS-LIST");
    expect(again?.resumed).toBe(false);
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
    }, 10_000);
    const [a, b] = turns();
    expect(a?.session).not.toBe(b?.session);
    expect(a?.token).not.toBe(b?.token);
    writeFileSync(path.join(dir, "release"), "");
    await vi.waitFor(() => {
      expect(doneOf(page.got)).toHaveLength(2);
    }, 10_000);
  });

  it("stops one thread and leaves the other running", async () => {
    const { paired, turns, dir } = await setup("hang");
    const page = await paired();
    const first = ask();
    page.socket.send(JSON.stringify(first));
    page.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(turns()).toHaveLength(2);
    }, 10_000);
    page.socket.send(JSON.stringify({ type: "stop", turn: first.turn }));
    await vi.waitFor(() => {
      expect(page.got.at(-1)).toMatchObject({ type: "done", turn: first.turn, stopped: true });
    });
    const session = page.got.find((m) => m.type === "session" && m.turn === first.turn);
    const stopped = (t: { session: string }) => existsSync(path.join(dir, `stopped-${t.session}`));
    const all = turns();
    expect(all.filter(stopped).map((t) => t.session)).toEqual([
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
    }, 10_000);
    page.socket.close();
    await vi.waitFor(() => {
      expect(existsSync(path.join(dir, `stopped-${String(turns()[0]?.session)}`))).toBe(true);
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

  it("opens a folder its own picker chose and serves it by the Mac app's requests (37.3)", async () => {
    const picked = mkdtempSync(path.join(os.tmpdir(), "anur-connect-space-"));
    undo.push(() => {
      rmSync(picked, { recursive: true, force: true });
    });
    writeFileSync(path.join(picked, "Plan.md"), "# Plan\n");
    const other = mkdtempSync(path.join(os.tmpdir(), "anur-connect-other-"));
    undo.push(() => {
      rmSync(other, { recursive: true, force: true });
    });
    const { paired } = await setup("done", { ANUR_PICK_FOLDER: picked });
    const page = await paired();
    const ready = page.got[0];
    expect(ready?.type === "ready" && ready.calls).toContain("doc:save");
    let n = 0;
    const call = async (channel: string, request: Record<string, unknown> = {}) => {
      const id = `c${String(++n)}`;
      page.socket.send(JSON.stringify({ type: "call", id, channel, request }));
      await vi.waitFor(() => {
        expect(page.got.find((m) => m.type === "reply" && m.id === id)).toBeTruthy();
      }, 10_000);
      return page.got.find((m) => m.type === "reply" && m.id === id) as {
        response?: Record<string, unknown>;
        error?: string;
      };
    };
    const real = realpathSync(picked);
    expect((await call("folder:choose")).response).toMatchObject({
      kind: "opened",
      folder: { path: real, docs: ["Plan.md"] },
    });
    expect(page.got.some((m) => m.type === "event" && m.channel === "folder:changed")).toBe(true);
    expect((await call("spaces:open", { path: other })).response).toEqual({
      error: "Choose this folder in Anur Connect first.",
    });
    const opened = (await call("doc:open", { path: "Plan.md" })).response;
    expect(opened).toMatchObject({ kind: "doc", text: "# Plan\n" });
    expect(
      (await call("doc:save", { path: "Plan.md", text: "# Plan\n\nLisbon.\n", base: opened?.hash }))
        .response,
    ).toMatchObject({ kind: "saved" });
    expect(readFileSync(path.join(picked, "Plan.md"), "utf8")).toBe("# Plan\n\nLisbon.\n");
    writeFileSync(path.join(picked, "Plan.md"), "# Plan\n\nFrom another editor.\n");
    await vi.waitFor(() => {
      expect(page.got.find((m) => m.type === "event" && m.channel === "doc:changed")).toMatchObject(
        {
          payload: { kind: "changed", path: "Plan.md" },
        },
      );
    }, 10_000);
  });

  it("makes a new space where its New folder panel says, and opens it", async () => {
    const parent = mkdtempSync(path.join(os.tmpdir(), "anur-connect-new-"));
    undo.push(() => {
      rmSync(parent, { recursive: true, force: true });
    });
    const made = path.join(parent, "Docs");
    const { paired } = await setup("done", { ANUR_NEW_FOLDER: made });
    const page = await paired();
    page.socket.send(
      JSON.stringify({ type: "call", id: "n1", channel: "folder:new", request: {} }),
    );
    await vi.waitFor(() => {
      expect(page.got.find((m) => m.type === "reply" && m.id === "n1")).toMatchObject({
        response: { kind: "opened", folder: { name: "Docs", path: realpathSync(made) } },
      });
    }, 10_000);
    expect(existsSync(path.join(made, ".anur", "space.json"))).toBe(true);
  });

  it("runs a doc's chat in the folder its page has open, and nowhere else (37.7)", async () => {
    const picked = mkdtempSync(path.join(os.tmpdir(), "anur-connect-space-"));
    const other = mkdtempSync(path.join(os.tmpdir(), "anur-connect-other-"));
    undo.push(() => {
      rmSync(picked, { recursive: true, force: true });
      rmSync(other, { recursive: true, force: true });
    });
    writeFileSync(path.join(picked, "Plan.md"), "# Plan\n");
    const { paired, dir } = await setup("done", { ANUR_PICK_FOLDER: picked });
    const page = await paired();
    const real = realpathSync(picked);
    page.socket.send(
      JSON.stringify({ type: "call", id: "c1", channel: "folder:choose", request: {} }),
    );
    await vi.waitFor(() => {
      expect(page.got.find((m) => m.type === "reply" && m.id === "c1")).toBeTruthy();
    }, 10_000);
    const sessions = () =>
      existsSync(path.join(dir, "sessions.jsonl"))
        ? readFileSync(path.join(dir, "sessions.jsonl"), "utf8")
            .trim()
            .split("\n")
            .map((l) => JSON.parse(l) as { cwd?: string })
        : [];
    const inFolder = ask({ space: real, doc: "Plan.md", thinking: true });
    page.socket.send(JSON.stringify(inFolder));
    await vi.waitFor(() => {
      expect(doneOf(page.got).find((d) => d.turn === inFolder.turn)).toMatchObject({ error: null });
    }, 10_000);
    expect(sessions().some((s) => s.cwd === real)).toBe(true);
    // The thread's guard and copies stay in Connect's own folder, never the person's.
    expect(existsSync(path.join(real, ".anur", "copies"))).toBe(false);
    // Any folder but the one this page has open: refused, and nothing is written there.
    const before = sessions().length;
    const elsewhere = ask({ space: realpathSync(other), doc: "Plan.md" });
    page.socket.send(JSON.stringify(elsewhere));
    await vi.waitFor(() => {
      expect(doneOf(page.got).find((d) => d.turn === elsewhere.turn)).toMatchObject({
        error: "This doc's folder isn't open in this tab. Open it again from Folders.",
      });
    }, 10_000);
    expect(sessions().length).toBe(before);
    expect(existsSync(path.join(other, ".anur"))).toBe(false);
    // A session made in Connect's own folder never resumes in this one: it starts afresh.
    const inMap = ask();
    page.socket.send(JSON.stringify(inMap));
    await vi.waitFor(() => {
      expect(doneOf(page.got).find((d) => d.turn === inMap.turn)).toBeTruthy();
    }, 10_000);
    const made = page.got.find((m) => m.type === "session" && m.turn === inMap.turn);
    if (made?.type !== "session") throw new Error("no session");
    const moved = ask({ space: real, doc: "Plan.md", session: made.session });
    page.socket.send(JSON.stringify(moved));
    await vi.waitFor(() => {
      expect(doneOf(page.got).find((d) => d.turn === moved.turn)).toMatchObject({ error: null });
    }, 10_000);
    expect(page.got.find((m) => m.type === "session" && m.turn === moved.turn)).toMatchObject({
      resumed: false,
    });
    expect(sessions().at(-1)?.cwd).toBe(real);
  });

  it("closes on a message it can't read", async () => {
    const { paired } = await setup("done");
    const page = await paired();
    const closed = new Promise<number>((resolve) => page.socket.on("close", resolve));
    page.socket.send(JSON.stringify({ type: "ask", turn: "nope" }));
    expect(await closed).toBe(1008);
  });
});
