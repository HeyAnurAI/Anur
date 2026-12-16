import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { THREAD_SESSION_ENV } from "@anur/system";
import { readFile } from "node:fs/promises";
import {
  atLeast,
  BARE_SYSTEM,
  claudeCode,
  grok,
  grokToolTitle,
  hookCommand,
  kiro,
  kiroToolTitle,
  ruleDir,
} from "./adapters.ts";

describe("the Claude Code adapter", () => {
  it("marks a thread's session in its environment, so the person's task hooks leave it out", async () => {
    const adapter = claudeCode({
      node: "/x/node",
      adapter: "/x/adapter.js",
      adapterVersion: "0.0.0",
      nodeEnv: { ELECTRON_RUN_AS_NODE: "1" },
      locate: () => Promise.resolve({ claude: "/x/claude", version: "2.1.0", path: "/usr/bin" }),
      platform: "darwin",
    });
    const launch = await adapter.launch();
    if ("fail" in launch) throw new Error(launch.fail);
    expect(launch.env[THREAD_SESSION_ENV]).toBe("1");
    expect(launch.env.CLAUDE_CODE_EXECUTABLE).toBe("/x/claude");
    // So the Claude Code app's /resume lists the chat's session.
    expect(launch.env.CLAUDE_CODE_ENTRYPOINT).toBe("anur");
    expect(launch.env.CLAUDE_CODE_USE_POWERSHELL_TOOL).toBeUndefined();
  });

  const onWindows = (bash: string | null) =>
    claudeCode({
      node: "C:\\Anur\\Anur.exe",
      adapter: "C:\\Anur\\adapter.js",
      adapterVersion: "0.0.0",
      nodeEnv: { ELECTRON_RUN_AS_NODE: "1" },
      locate: () =>
        Promise.resolve({ claude: "C:\\x\\claude.exe", version: "2.1.0", path: "C:\\Windows" }),
      gitBash: () => Promise.resolve(bash),
      platform: "win32",
    });

  it("on Windows runs a thread's commands in Git's bash, with PowerShell off", async () => {
    const launch = await onWindows("C:\\Git\\bin\\bash.exe").launch();
    if ("fail" in launch) throw new Error(launch.fail);
    expect(launch.env.CLAUDE_CODE_GIT_BASH_PATH).toBe("C:\\Git\\bin\\bash.exe");
    expect(launch.env.CLAUDE_CODE_USE_POWERSHELL_TOOL).toBe("0");
  });

  it("on Windows says Git for Windows is missing instead of starting unguarded", async () => {
    expect(await onWindows(null).launch()).toMatchObject({
      fail: expect.stringMatching(/Git for Windows isn't installed/) as unknown,
    });
  });

  it("names .anur/ in a deny rule the way Claude Code reads a Windows path", () => {
    expect(ruleDir("C:\\Users\\ana\\Vault\\.anur", "win32")).toBe("/c/Users/ana/Vault/.anur");
    expect(ruleDir("/Users/ana/Vault/.anur", "darwin")).toBe("/Users/ana/Vault/.anur");
    const guard = {
      hook: { command: "x", args: [] },
      config: "c",
      anurDir: "C:\\Users\\ana\\Vault\\.anur",
      copies: "C:\\copies\\t1",
    };
    const meta = onWindows("b").sessionMeta(guard) as {
      claudeCode: { options: { settings: { permissions: { deny: string[] } } } };
    };
    expect(meta.claudeCode.options.settings.permissions.deny[0]).toBe(
      "Read(//c/Users/ana/Vault/.anur/**)",
    );
  });

  it("limits a session to the tools it's given, and leaves them all otherwise", () => {
    const adapter = claudeCode({
      node: "/x/node",
      adapter: "/x/adapter.js",
      adapterVersion: "0.0.0",
      nodeEnv: {},
      locate: () => Promise.resolve({ claude: "/x/claude", version: "2.1.0", path: "/usr/bin" }),
    });
    const guard = {
      hook: { command: "/usr/bin/env", args: [] },
      config: "/x/c.json",
      anurDir: "/v/.anur",
      copies: "/x/copies",
    };
    const options = (tools?: readonly string[] | null) =>
      (adapter.sessionMeta(guard, tools) as { claudeCode: { options: Record<string, unknown> } })
        .claudeCode.options;
    expect(options(["Read", "Edit"]).tools).toEqual(["Read", "Edit"]);
    expect(options(null)).not.toHaveProperty("tools");
    expect(options()).not.toHaveProperty("tools");
  });

  it("runs a bare question on its own system prompt, without the person's settings or MCP servers, hook kept", () => {
    const adapter = claudeCode({
      node: "/x/node",
      adapter: "/x/adapter.js",
      adapterVersion: "0.0.0",
      nodeEnv: {},
      locate: () => Promise.resolve({ claude: "/x/claude", version: "2.1.0", path: "/usr/bin" }),
    });
    const guard = {
      hook: { command: "/usr/bin/env", args: [] },
      config: "/x/c.json",
      anurDir: "/v/.anur",
      copies: "/x/copies",
    };
    type Meta = {
      systemPrompt?: unknown;
      claudeCode: { options: Record<string, unknown> & { settings: { hooks: object } } };
    };
    const bare = adapter.sessionMeta(guard, [], { bare: true }) as Meta;
    expect(bare.systemPrompt).toBe(BARE_SYSTEM);
    expect(bare.claudeCode.options).toMatchObject({
      tools: [],
      settingSources: [],
      strictMcpConfig: true,
    });
    expect(bare.claudeCode.options.settings.hooks).toHaveProperty("SessionStart");
    const own = adapter.sessionMeta(guard, [], { bare: true, system: "Name it." }) as Meta;
    expect(own.systemPrompt).toBe("Name it.");
    const plain = adapter.sessionMeta(guard, null) as Meta;
    expect(plain.claudeCode.options).not.toHaveProperty("settingSources");
    expect(plain.claudeCode.options).not.toHaveProperty("strictMcpConfig");
  });

  it("appends a session's system prompt and lets its own tools run without asking (34.11)", () => {
    const adapter = claudeCode({
      node: "/x/node",
      adapter: "/x/adapter.js",
      adapterVersion: "0.0.0",
      nodeEnv: {},
      locate: () => Promise.resolve({ claude: "/x/claude", version: "2.1.0", path: "/usr/bin" }),
    });
    const guard = {
      hook: { command: "/usr/bin/env", args: [] },
      config: "/x/c.json",
      anurDir: "/v/.anur",
      copies: "/x/copies",
    };
    const meta = adapter.sessionMeta(guard, null, {
      system: "You are working on a map.",
      allow: ["mcp__map__read_map"],
    }) as {
      systemPrompt?: unknown;
      claudeCode: { options: { settings: { permissions: Record<string, unknown> } } };
    };
    expect(meta.systemPrompt).toEqual({ append: "You are working on a map." });
    expect(meta.claudeCode.options.settings.permissions.allow).toEqual(["mcp__map__read_map"]);
    const plain = adapter.sessionMeta(guard, null) as typeof meta;
    expect(plain).not.toHaveProperty("systemPrompt");
    expect(plain.claudeCode.options.settings.permissions).not.toHaveProperty("allow");
  });
});

describe("the Kiro adapter", () => {
  const dir = path.join(tmpdir(), `anur-kiro-${String(process.pid)}`);
  const make = (version: string | null, installed = true) =>
    kiro({
      dir,
      locate: () =>
        Promise.resolve({ kiro: version ? "/x/kiro-cli" : null, version, path: "/usr/bin" }),
      hookInstalled: () => Promise.resolve(installed),
    });

  it("needs Kiro CLI 3.0 or later, and Anur's hook in it", async () => {
    expect(await make(null).launch()).toMatchObject({
      fail: expect.stringMatching(/isn't installed/) as unknown,
    });
    expect(await make("2.34.0").launch()).toMatchObject({
      fail: expect.stringMatching(/3\.0\.0 or later/) as unknown,
    });
    expect(await make("3.5.0", false).launch()).toMatchObject({
      fail: expect.stringMatching(/hook isn't in Kiro/) as unknown,
    });
    expect(atLeast("3.0.0", "3.0.0")).toBe(true);
    expect(atLeast("2.99.9", "3.0.0")).toBe(false);
    expect(atLeast("10.0.0", "3.0.0")).toBe(true);
  });

  it("starts V3 on the person's sign-in, marked so only its sessions meet Anur's hook", async () => {
    const launch = await make("3.5.0").launch();
    if ("fail" in launch) throw new Error(launch.fail);
    expect(launch.args).toEqual(["acp", "--agent-engine", "v3", "--auth-method", "cli"]);
    expect(launch.env.ANUR_KIRO).toBe(dir);
    expect(make("3.5.0").clientMeta).toEqual({ kiro: { hooks: { enabled: true, v2: true } } });
  });
});

describe("the Grok adapter", () => {
  const make = (version: string | null) =>
    grok({
      locate: () =>
        Promise.resolve({ grok: version ? "/x/grok" : null, version, path: "/usr/bin" }),
    });

  it("needs Grok 2.0.15 or later, and runs its own agent over stdio", async () => {
    expect(await make(null).launch()).toMatchObject({
      fail: expect.stringMatching(/isn't installed/) as unknown,
    });
    expect(await make("2.0.14").launch()).toMatchObject({
      fail: expect.stringMatching(/2\.0\.15 or later/) as unknown,
    });
    const launch = await make("2.0.15").launch();
    if ("fail" in launch) throw new Error(launch.fail);
    expect(launch.args).toEqual(["agent", "--no-leader", "stdio"]);
    expect(launch.env.GROK_CLAUDE_SKILLS_ENABLED).toBe("0");
  });

  it("guards each session with a plugin of its own that runs the hook in Grok's form", async () => {
    const config = path.join(tmpdir(), `anur-grok-${String(process.pid)}.json`);
    const guard = {
      hook: { command: "/usr/bin/env", args: ["node", "hook.js", config] },
      config,
      anurDir: "/f/.anur",
      copies: "/c/t1",
    };
    const meta = make("2.0.15").sessionMeta(guard, null, { system: "Be brief." });
    expect(meta).toEqual({ pluginDirs: [`${config}.grok`], autoMode: true, rules: "Be brief." });
    const hooks = JSON.parse(
      await readFile(path.join(`${config}.grok`, "hooks", "hooks.json"), "utf8"),
    ) as { hooks: Record<string, [{ hooks: [{ args: string[]; failClosed?: boolean }] }]> };
    expect(hooks.hooks.PreToolUse?.[0].hooks[0]).toMatchObject({
      args: ["node", "hook.js", config, "--grok"],
      failClosed: true,
    });
    expect(hooks.hooks.SessionStart?.[0].hooks[0].args.at(-1)).toBe("--grok");
  });
});

describe("Grok's step titles", () => {
  it("reads as Claude Code's", () => {
    expect(grokToolTitle("Read `notes.md`", { target_file: "notes.md" })).toBe("Read notes.md");
    expect(grokToolTitle("Edit `a.ts`", {})).toBe("Edit a.ts");
    expect(grokToolTitle("Execute `rg retry`", { command: "rg retry" })).toBe("rg retry");
    expect(grokToolTitle("anur__anur_name_thread", {})).toBe("mcp__anur__anur_name_thread");
    expect(grokToolTitle("Something New", {})).toBe("Something New");
  });
});

describe("Kiro's step titles", () => {
  it("read as Claude Code's, so steps say what they did", () => {
    expect(kiroToolTitle("Read File", { path: "notes.md" })).toBe("Read notes.md");
    expect(kiroToolTitle("Replace in File", { path: "a.ts" })).toBe("Edit a.ts");
    expect(kiroToolTitle("Run Command", { command: "rg retry" })).toBe("rg retry");
    expect(kiroToolTitle("Tool Load", { id: "tool::anur::x" })).toBe("ToolSearch");
    expect(kiroToolTitle("@anur/anur_name_thread", {})).toBe("mcp__anur__anur_name_thread");
    expect(kiroToolTitle("Something New", {})).toBe("Something New");
  });
});

describe("how an agent starts Anur's hook", () => {
  it("is Electron run as Node: through env on a Mac, and on Windows as the program itself", () => {
    expect(hookCommand("/A/Anur", "/A/hook.js", "/c.json", "darwin")).toEqual({
      command: "/usr/bin/env",
      args: ["ELECTRON_RUN_AS_NODE=1", "/A/Anur", "/A/hook.js", "/c.json"],
    });
    expect(hookCommand("C:\\A\\Anur.exe", "C:\\A\\hook.js", "C:\\c.json", "win32")).toEqual({
      command: "C:\\A\\Anur.exe",
      args: ["C:\\A\\hook.js", "C:\\c.json"],
    });
    // Anur Connect's host is a Bun program: Bun's own setting runs it as Node.
    expect(hookCommand("/C/host", "/C/hook.js", "/c.json", "darwin", { BUN_BE_BUN: "1" })).toEqual({
      command: "/usr/bin/env",
      args: ["BUN_BE_BUN=1", "/C/host", "/C/hook.js", "/c.json"],
    });
  });
});
