import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lockFileFor } from "../main/folder/folder-lock.ts";
import { CommittedDecisions } from "../main/committed-decisions.ts";
import { peopleIn } from "../main/folder/people.ts";
import { markSpace } from "../main/folder/spaces.ts";
import { FOLDER_DOC, folderDocText } from "@anur/core";
import { spaceHost, type FromSpaceHost, type SpaceHost } from "./space-host.ts";
import type { AgentHub } from "../main/threads/hub.ts";
import type { ToHost, ToMain } from "./protocol.ts";

let root: string;
let trip: string;
let other: string;
let locks: string;
let got: FromSpaceHost[];
let host: SpaceHost;
let n = 0;

/** A page's request, answered. */
async function call(channel: string, request: unknown, client = 1) {
  const id = `r${String(++n)}`;
  await host.handle({ type: "space-call", client, id, channel, request });
  const reply = got.find((m) => m.type === "space-reply" && m.id === id);
  if (!reply || reply.type !== "space-reply") throw new Error("no reply");
  return reply as { response?: unknown; error?: string };
}
async function choose(picked: string | null, client = 1) {
  const id = `c${String(++n)}`;
  await host.handle({ type: "space-chosen", client, id, path: picked });
  const reply = got.find((m) => m.type === "space-reply" && m.id === id);
  return reply && "response" in reply ? reply.response : reply;
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), "anur-space-host-")));
  trip = path.join(root, "Trip");
  other = path.join(root, "Other");
  locks = path.join(root, "locks");
  mkdirSync(trip);
  mkdirSync(other);
  writeFileSync(path.join(trip, "Plan.md"), "# Plan\n");
  writeFileSync(path.join(other, "Secret.md"), "# Secret\n");
  // Claude Code's own folder, of this test's: never the person's, with its thousands of sessions.
  vi.stubEnv("CLAUDE_CONFIG_DIR", path.join(root, "claude"));
  got = [];
  host = spaceHost({
    dataDir: path.join(root, "connect"),
    lockDir: locks,
    home: root,
    out: (m) => got.push(m),
  });
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await host.stopAll();
  // The host may still be finishing a write into the folder: try again rather than fail.
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("folders the person chose", () => {
  it("opens a folder Connect's picker chose, lists it, and serves its docs", async () => {
    expect(await choose(trip)).toMatchObject({ kind: "opened", folder: { name: "Trip" } });
    expect(got.some((m) => m.type === "space-event" && m.event === "folder:changed")).toBe(true);
    expect((await call("spaces:list", {})).response).toEqual({
      spaces: [{ path: trip, name: "Trip", github: false, open: true }],
    });
    expect((await call("doc:open", { path: "Plan.md" })).response).toMatchObject({
      kind: "doc",
      text: "# Plan\n",
    });
  });

  it("refuses to open a folder the picker never chose", async () => {
    expect((await call("spaces:open", { path: other })).response).toEqual({
      error: "Choose this folder in Anur Connect first.",
    });
    expect((await call("folder:current", {})).response).toBeNull();
  });

  it("opens a chosen folder again by its path, after the page went", async () => {
    await choose(trip);
    await host.handle({ type: "space-close", client: 1 });
    expect((await call("spaces:open", { path: trip }, 2)).response).toEqual({ error: null });
    expect((await call("folder:current", {}, 2)).response).toMatchObject({ path: trip });
  });

  it("never opens the wider space a chosen folder is part of", async () => {
    await markSpace(root);
    expect(await choose(trip)).toEqual({
      kind: "refused",
      reason: `Trip is part of the ${path.basename(root)} space. Choose ${path.basename(root)} to open it.`,
    });
  });

  it("refuses a folder the Mac app has open, by the lock the two share", async () => {
    // The Mac app's lock names its own process; launchd's pid 1 is always alive.
    const file = lockFileFor(locks, trip);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ pid: 1, host: "mac", folder: trip, since: "now" }));
    expect(await choose(trip)).toMatchObject({ kind: "refused" });
    expect((await call("folder:current", {})).response).toBeNull();
  });
});

describe("where a chat runs its agent (37.7)", () => {
  const turn = async (client = 1, thread = "t1") => {
    const id = `t${String(++n)}`;
    await host.handle({ type: "space-turn", client, id, thread });
    const reply = got.find((m) => m.type === "space-reply" && m.id === id);
    return (reply && "response" in reply ? reply.response : reply) as Record<string, unknown>;
  };
  it("runs it in the folder its page has open, guarded as on the Mac", async () => {
    await choose(trip);
    mkdirSync(path.join(trip, "repo", ".git"), { recursive: true });
    const t = await turn();
    expect(t.folder).toBe(trip);
    const config = JSON.parse(readFileSync(t.config as string, "utf8")) as Record<string, unknown>;
    expect(config).toMatchObject({
      folder: trip,
      anurDirs: [path.join(trip, ".anur"), path.join(trip, "repo", ".anur")],
      redirect: false,
    });
    // Nothing of the thread's is written in the person's folder.
    expect(String(t.copies).startsWith(path.join(root, "connect"))).toBe(true);
    expect(existsSync(path.join(trip, ".anur", "copies"))).toBe(false);
  });
  it("refuses a page with no folder open, and never another page's", async () => {
    expect(await turn()).toEqual({ error: "Open this doc's folder in Anur Connect first." });
    await choose(trip, 1);
    expect(await turn(2)).toEqual({ error: "Open this doc's folder in Anur Connect first." });
  });
  it("refuses a thread that isn't a name", async () => {
    await choose(trip);
    expect(await turn(1, "../x")).toEqual({ error: "That isn't a thread." });
  });
});

describe("an agent's tools for a plan's check (38.26)", () => {
  it("reads them in the page's folder, and none with no folder open", async () => {
    await host.stopAll();
    const asked: { agent: string; cwd: string }[] = [];
    const hub = {
      commands: () => null,
      onCommands: () => undefined,
      status: () => ({ id: "claude-code", connected: true, reason: null, agent: null }),
      route: () => undefined,
      drop: () => undefined,
      connect: () => Promise.resolve(),
      send: () => undefined,
      tools: (agent: string, cwd: string) => {
        asked.push({ agent, cwd });
        return Promise.resolve([{ name: "Sentry", state: "sign-in" }]);
      },
    } as unknown as AgentHub;
    host = spaceHost({
      dataDir: path.join(root, "connect-tools"),
      lockDir: locks,
      home: root,
      out: (m) => got.push(m),
      chats: { hub, hookScript: "/C/hook.js", node: "/C/host", asNode: {}, mcp: null },
    });
    expect((await call("agent:tools", { agent: "claude-code" })).response).toEqual({ tools: [] });
    expect(asked).toEqual([]);
    await choose(trip);
    expect((await call("agent:tools", { agent: "claude-code" })).response).toEqual({
      tools: [{ name: "Sentry", state: "sign-in" }],
    });
    expect(asked).toEqual([{ agent: "claude-code", cwd: trip }]);
  });
});

describe("an agent's models on the web", () => {
  it("are asked for again, so a model its update brought shows with no chat started", async () => {
    await host.stopAll();
    const models = (...names: string[]) => [
      {
        id: "model",
        name: "Model",
        current: "opus",
        choices: names.map((name) => ({ value: name, name, description: null })),
      },
    ];
    const dataDir = path.join(root, "connect-models");
    mkdirSync(path.join(dataDir, "agent"), { recursive: true });
    const old = models("Opus 5.5", "Sonnet 5.5");
    writeFileSync(
      path.join(dataDir, "agent", "choices.json"),
      JSON.stringify({ "claude-code": old }),
    );
    const now = models("Opus 5.6", "Sonnet 5.6");
    const choicesWith = vi.fn(() => Promise.resolve(now));
    host = spaceHost({
      dataDir,
      lockDir: locks,
      home: root,
      out: (m) => got.push(m),
      chats: {
        hub: { choicesWith, onCommands: () => undefined } as unknown as AgentHub,
        hookScript: "/C/hook.js",
        node: "/C/host",
        asNode: {},
        mcp: null,
      },
    });
    await choose(trip);
    const ask = async () => (await call("agent:options", { agent: "claude-code" })).response;
    // What's known at once; the newer list follows.
    expect(await ask()).toEqual({ options: old });
    await vi.waitFor(() => {
      expect(
        got.find((m) => m.type === "space-event" && m.event === "agent:options"),
      ).toMatchObject({
        client: 1,
        payload: { agent: "claude-code", options: now },
      });
    });
    expect(await ask()).toEqual({ options: now });
    expect(choicesWith).toHaveBeenCalledTimes(1);
  });
});

describe("a doc's chats, as the Mac app runs them (thread-requests.ts)", () => {
  /** The agent host, played by the test: what it is sent, and the thread's way back. */
  const opened: string[] = [];
  function chatHost() {
    const sent: ToHost[] = [];
    const routes = new Map<string, (m: ToMain) => void>();
    const hub = {
      commands: () => null,
      onCommands: () => undefined,
      status: () => ({ id: "claude-code", connected: true, reason: null, agent: null }),
      route: (t: string, fn: (m: ToMain) => void) => routes.set(t, fn),
      drop: () => undefined,
      connect: () => Promise.resolve(),
      send: (m: ToHost) => sent.push(m),
    } as unknown as AgentHub;
    host = spaceHost({
      dataDir: path.join(root, "connect-chats"),
      lockDir: locks,
      home: root,
      out: (m) => got.push(m),
      openExternal: (url) => {
        opened.push(url);
        return Promise.resolve();
      },
      chats: {
        hub,
        hookScript: "/C/hook.js",
        node: "/C/host",
        asNode: { BUN_BE_BUN: "1" },
        mcp: null,
      },
    });
    return { sent, routes };
  }

  it("runs a chat in the page's folder and tells that page what the agent says", async () => {
    await host.stopAll();
    const { sent, routes } = chatHost();
    // The device ID is read as the host starts.
    await new Promise((r) => setTimeout(r, 50));
    await choose(trip);
    const started = await call("thread:start", {
      path: "Plan.md",
      text: "# Plan\n",
      section: { index: 0, path: ["Plan"] },
      message: "Is this a plan?",
      agent: "claude-code",
      options: [],
    });
    expect(started).toMatchObject({ response: { kind: "started" } });
    await vi.waitFor(() => {
      expect(sent.some((m) => m.type === "prompt")).toBe(true);
    });
    const prompt = sent.find((m) => m.type === "prompt");
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    expect(prompt.spec.cwd).toBe(trip);
    // Anur's guard runs as this host runs it: Bun's setting, never Electron's.
    expect(prompt.spec.guard.hook.args.slice(0, 2)).toEqual(["BUN_BE_BUN=1", "/C/host"]);
    const thread = prompt.spec.thread;
    routes.get(thread)?.({ type: "text", thread, turn: prompt.turn, text: "Yes." });
    await vi.waitFor(() => {
      expect(
        got.some(
          (m) =>
            m.type === "space-event" &&
            m.client === 1 &&
            m.event === "thread:event" &&
            JSON.stringify(m.payload).includes("Yes."),
        ),
      ).toBe(true);
    });
  });

  it("runs a chat about the whole space in its folder", async () => {
    await host.stopAll();
    const { sent } = chatHost();
    await new Promise((r) => setTimeout(r, 50));
    await choose(trip);
    const started = await call("thread:start", {
      path: FOLDER_DOC,
      text: folderDocText("Trip", ["Plan.md"]),
      section: { index: 0, path: ["Trip"] },
      message: "What's in this space?",
      agent: "claude-code",
      options: [],
    });
    expect(started).toMatchObject({ response: { kind: "started" } });
    await vi.waitFor(() => {
      expect(sent.some((m) => m.type === "prompt" && m.spec.cwd === trip)).toBe(true);
    });
  });

  it("opens a chat in the Claude app, resuming its session in its folder", async () => {
    await host.stopAll();
    const { sent, routes } = chatHost();
    await new Promise((r) => setTimeout(r, 50));
    await choose(trip);
    await call("thread:start", {
      path: "Plan.md",
      text: "# Plan\n",
      section: { index: 0, path: ["Plan"] },
      message: "Hi",
      agent: "claude-code",
      options: [],
    });
    await vi.waitFor(() => {
      expect(sent.some((m) => m.type === "prompt")).toBe(true);
    });
    const prompt = sent.find((m) => m.type === "prompt");
    if (prompt?.type !== "prompt") throw new Error("nothing was asked");
    const thread = prompt.spec.thread;
    const route = routes.get(thread);
    route?.({ type: "session", thread, session: "s-42", agent: "claude-code", event: "started" });
    route?.({ type: "turn-end", thread, turn: prompt.turn, stopReason: "end_turn", usage: null });
    await vi.waitFor(async () => {
      expect((await call("thread:open-in-claude", { thread })).response).toEqual({ ok: true });
    });
    expect(opened.at(-1)).toBe(
      `claude://code/new?folder=${encodeURIComponent(trip)}&q=%2Fresume%20s-42`,
    );
  });

  it("answers an Undo with no folder open as the Mac app does", async () => {
    expect((await call("thread:undo-created", { thread: "t1", id: "x" })).response).toMatchObject({
      kind: "refused",
    });
  });

  it("refuses a chat with no folder open, and without chats in Connect", async () => {
    expect((await call("thread:list", { path: "Plan.md", text: "" })).response).toEqual({
      threads: [],
    });
    await choose(trip);
    expect(
      (
        await call("thread:start", {
          path: "Plan.md",
          text: "",
          section: { index: 0, path: ["Plan"] },
          message: "Hi",
        })
      ).response,
    ).toMatchObject({ kind: "refused" });
  });
});

describe("decisions and My tasks, as the Mac app answers them", () => {
  it("notes the person as their folder opens, and lists the tasks they own", async () => {
    execFileSync("git", ["init", "-q"], { cwd: trip });
    execFileSync("git", ["config", "user.email", "sam@acme.com"], { cwd: trip });
    execFileSync("git", ["config", "user.name", "Sam"], { cwd: trip });
    await new Promise((r) => setTimeout(r, 50));
    await choose(trip);
    await vi.waitFor(async () => {
      expect((await peopleIn(trip)).length).toBe(1);
    });
    const [me] = await peopleIn(trip);
    writeFileSync(
      path.join(trip, "Plan.md"),
      `# Plan\n\n## Book flights 🚧 @${me?.key ?? ""}\n\n## Pack ◌ @someone\n`,
    );
    expect((await call("tasks:mine", {})).response).toMatchObject({
      tasks: [{ doc: "Plan.md", path: ["Plan", "Book flights"], status: "in_progress" }],
    });
  });

  it("lists the folder's kept decisions and changes one's words", async () => {
    // Who edits is read from git, as on the Mac: CI has no git email of its own.
    execFileSync("git", ["init", "-q"], { cwd: trip });
    execFileSync("git", ["config", "user.email", "sam@acme.com"], { cwd: trip });
    await new Promise((r) => setTimeout(r, 50));
    await choose(trip);
    // Kept as a chat keeps it, by the store the Mac app writes with.
    await new CommittedDecisions(trip, "mac-a", () => Promise.resolve("sam")).keep(
      "Plan.md",
      "Plan",
      "fnd-00000001",
      {
        kind: "decision",
        decision: "Fly to Lisbon",
        quote: "Lisbon, not Porto",
        instead: "Porto",
        until: null,
        who: "Sam",
      },
    );
    const all = (await call("decisions:all", {})).response as {
      decisions: { id: string; home: string; decision: string; doc?: string }[];
    };
    // The folder's own: this Mac's kept for every space are listed too.
    const ours = all.decisions.filter((d) => d.doc === "Plan.md");
    expect(ours.map((d) => d.decision)).toEqual(["Fly to Lisbon"]);
    const [kept] = ours;
    expect(
      (await call("decision:edit", { home: kept?.home, id: kept?.id, decision: "Fly to Porto" }))
        .response,
    ).toEqual({ ok: true });
    const now = (await call("decisions:all", {})).response as {
      decisions: { decision: string; doc?: string }[];
    };
    expect(now.decisions.filter((d) => d.doc === "Plan.md").map((d) => d.decision)).toEqual([
      "Fly to Porto",
    ]);
  });
});

describe("a doc's ink, widths, recovery and links, as the Mac app answers them", () => {
  it("keeps ink drawn on a map and the doc's table widths", async () => {
    await new Promise((r) => setTimeout(r, 50));
    await choose(trip);
    const text = "# Plan\n";
    const stroke = {
      id: "s1",
      anchor: null,
      pts: [
        [0, 0],
        [10, 10],
      ],
      color: "#000",
    };
    expect(
      (await call("map:ink-change", { path: "Plan.md", text, add: [stroke], erase: [] })).response,
    ).toEqual({ ok: true });
    expect((await call("map:ink", { path: "Plan.md", text })).response).toMatchObject({
      strokes: [{ id: "s1" }],
    });
    expect(
      (await call("table:set-widths", { path: "Plan.md", text, tables: { t1: [120, 80] } }))
        .response,
    ).toEqual({ ok: true });
    expect((await call("table:widths", { path: "Plan.md", text })).response).toEqual({
      tables: { t1: [120, 80] },
    });
  });

  it("keeps unsaved text for after a crash, in Connect's data folder", async () => {
    await choose(trip);
    await call("recovery:write", { path: "Plan.md", text: "# Plan\n\nTyped", saved: "# Plan\n" });
    expect((await call("recovery:read", { path: "Plan.md" })).response).toMatchObject({
      entry: { text: "# Plan\n\nTyped" },
    });
  });

  it("rewrites links to a moved doc in a doc that isn't open", async () => {
    writeFileSync(path.join(trip, "Links.md"), "# Links\n\nSee [plan](Plan.md).\n");
    await choose(trip);
    mkdirSync(path.join(trip, "Done"));
    const moved = await call("file:move", { from: "Plan.md", to: "Done/Plan.md" });
    expect(moved.error).toBeUndefined();
    expect(
      (await call("links:update", { moves: [{ from: "Plan.md", to: "Done/Plan.md" }] })).response,
    ).toMatchObject({ docs: 1, links: 1 });
    expect(readFileSync(path.join(trip, "Links.md"), "utf8")).toContain("(Done/Plan.md)");
  });
});

describe("task trackers, as the Mac app keeps them", () => {
  it("answers a map's linked issues, and a tracker that isn't installed, as the Mac app does", async () => {
    await choose(trip);
    expect(
      (await call("tracker:view", { urls: ["https://linear.app/acme/issue/ACM-1"] })).response,
    ).toMatchObject({ trackers: [] });
    expect((await call("tracker:sync", {})).response).toEqual({ ok: false });
    expect((await call("tracker:search", { plugin: "linear", query: "x" })).response).toMatchObject(
      { issues: [] },
    );
  });
});

describe("plugins, as the Mac app lists them", () => {
  it("lists the core plugins for the page's folder, and no statuses yet", async () => {
    await choose(trip);
    expect((await call("plugins:list", {})).response).toMatchObject({
      folder: trip,
      plugins: [{ id: "engineering", on: false }],
    });
    expect((await call("plugin:statuses", {})).response).toEqual({ items: [] });
  });
});

describe("paths in the chosen folder", () => {
  it("refuses a doc outside it, by .. or by a symlink", async () => {
    symlinkSync(path.join(other, "Secret.md"), path.join(trip, "Link.md"));
    await choose(trip);
    expect((await call("doc:open", { path: "../Other/Secret.md" })).response).toMatchObject({
      kind: "failed",
    });
    expect((await call("doc:open", { path: "Link.md" })).response).toMatchObject({
      kind: "failed",
    });
    expect(
      (await call("doc:save", { path: "Link.md", text: "x", base: "" })).response,
    ).toMatchObject({ kind: "failed" });
  });

  it("answers a request that doesn't fit its schema, or a channel it doesn't serve, with an error", async () => {
    expect(await call("doc:open", { path: 3 })).toMatchObject({
      error: "doc:open: refused, the request doesn't match its schema",
    });
    expect(await call("tasks:list", {})).toMatchObject({
      error: "Anur Connect doesn't answer tasks:list.",
    });
  });
});
