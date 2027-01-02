import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { applyPart } from "@anur/core";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentStatus } from "../../shared/ipc-contract.ts";
import { claudeCode, type AgentAdapter } from "../../agent/adapters.ts";
import { AgentHost } from "../../agent/host.ts";
import type { ToHost, ToMain } from "../../agent/protocol.ts";
import { SectionVersions } from "../folder/versions.ts";
import type { AgentHub } from "./hub.ts";
import { Threads } from "./threads.ts";
import { CommittedDecisions } from "../committed-decisions.ts";

const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, ...args]);

/**
 * "The app works end to end" (group 3), without the window: the main loop
 * from a doc to an applied preview, through the real agent host, the real
 * hook and its thread check, a working copy, the merge and the preview.
 * The agent is a fake that speaks ACP and runs Anur's hook as Claude Code
 * does; the window's part is checked in the running app.
 */

const DOC = `# Plan

Ship in March.

## Risks

The host is untested.

## Budget

Two people.
`;

const agentDir = path.join(import.meta.dirname, "..", "..", "agent");
const hook = path.join(agentDir, "hook.ts");

let threads: Threads | null = null;
afterEach(async () => {
  await threads?.close();
  threads = null;
});

async function loop(edit: {
  from: string;
  to: string;
  target?: (folder: string) => string;
  /** More of the fake agent's switches, such as FAKE_ENDS. */
  env?: Record<string, string>;
  /** The folder to use, made already; a new one when not given. */
  folder?: string;
  /** The decisions store the app gives threads, for that folder. */
  committed?: (
    folder: string,
  ) => NonNullable<ConstructorParameters<typeof Threads>[0]["committed"]>;
}) {
  const folder = edit.folder ?? (await realpath(await mkdtemp(path.join(tmpdir(), "anur-e2e-"))));
  const support = await realpath(await mkdtemp(path.join(tmpdir(), "anur-e2e-support-")));
  await writeFile(path.join(folder, "plan.md"), DOC);
  await mkdir(path.join(folder, ".anur", "docs", "other"), { recursive: true });
  await writeFile(path.join(folder, ".anur", "docs", "other", "dev.jsonl"), "another thread\n");
  const real = claudeCode({
    node: process.execPath,
    nodeEnv: {},
    adapter: "",
    adapterVersion: "",
    locate: () => Promise.resolve({ claude: null, version: null, path: "" }),
  });
  const fake: AgentAdapter = {
    ...real,
    adapterVersion: "test",
    // The fake agent in place of Claude Code; Anur's guard reaches it the way it reaches Claude Code.
    launch: () =>
      Promise.resolve({
        command: process.execPath,
        args: [path.join(agentDir, "testing", "fake-agent.ts")],
        env: {
          FAKE_EDIT_FROM: edit.from,
          FAKE_EDIT_TO: edit.to,
          ...(edit.target ? { FAKE_TARGET: edit.target(folder) } : {}),
          ...edit.env,
        },
        version: "test",
      }),
  };
  const statuses = new Map<string, AgentStatus>();
  const routes = new Map<string, (m: ToMain) => void>();
  /** Each session the host opened for a thread, in order. */
  const sessions: { session: string; event: "started" | "resumed" }[] = [];
  const host = new AgentHost(
    (m) => {
      if (m.type === "session") sessions.push({ session: m.session, event: m.event });
      if (m.type === "status")
        statuses.set(m.id, { id: m.id, connected: m.connected, reason: m.reason, agent: m.agent });
      else if ("thread" in m) routes.get(m.thread)?.(m);
    },
    { node: process.execPath, nodeEnv: {}, hook, adapters: { "claude-code": fake } },
  );
  const hub = {
    commands: () => null,
    onCommands: () => undefined,
    status: (id: "claude-code") =>
      statuses.get(id) ?? { id, connected: null, reason: null, agent: null },
    route: (t: string, fn: (m: ToMain) => void) => routes.set(t, fn),
    drop: () => undefined,
    send: (m: ToHost) => {
      host.handle(m);
    },
  } as unknown as AgentHub;
  const versions = new SectionVersions(folder, "dev1");
  threads = new Threads({
    folder,
    device: "dev1",
    appSupport: support,
    hub,
    hookScript: hook,
    node: process.execPath,
    locate: (rel, text) => versions.locate(rel, text),
    emit: () => undefined,
    previewsChanged: () => undefined,
    defaultAgent: () => "claude-code",
    ...(edit.committed ? { committed: edit.committed(folder) } : {}),
  });
  return { folder, threads, statuses, sessions };
}

async function settled(t: Threads, text: string) {
  for (let i = 0; i < 200; i++) {
    const [listed] = await t.list("plan.md", text);
    if (listed && !listed.busy) return listed;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("the turn never ended");
}

// Each test starts real agent processes and waits up to 10 s a turn (`settled`), two
// turns at most: about 2 s alone, but well past vitest's 5 s with the whole suite running.
describe("The app works end to end", { timeout: 30_000 }, () => {
  it("opens a doc, starts a thread, previews the agent's edit, and applies only that section", async () => {
    const {
      folder,
      threads: t,
      statuses,
    } = await loop({
      from: "The host is untested.",
      to: "The host has no tests yet.",
    });
    const r = await t.start(
      "plan.md",
      DOC,
      { index: 1, path: ["Plan", "Risks"] },
      "Tighten the risk.",
    );
    if (r.kind !== "started") throw new Error(r.reason);
    const done = await settled(t, DOC);

    // The thread check passed: the agent connected, and its edit was a call the hook saw.
    expect(statuses.get("claude-code")?.connected).toBe(true);
    expect(done.items.filter((i) => i.kind === "error")).toEqual([]);
    expect(done.items.at(-1)).toMatchObject({ kind: "message", role: "agent", text: "Done." });

    // The doc is untouched until a person applies.
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toBe(DOC);
    const [preview] = await t.listPreviews("plan.md", DOC);
    const part = preview?.parts[0];
    expect(preview?.parts.map((p) => p.path.at(-1))).toEqual(["Risks"]);
    if (!part) throw new Error("no preview");

    // Apply: only that section's bytes change.
    const from = DOC.indexOf("## Risks");
    const to = DOC.indexOf("## Budget");
    const made = applyPart(DOC.slice(from, to), part);
    if (made.kind !== "ok") throw new Error("conflict");
    const applied = DOC.slice(0, from) + made.text + DOC.slice(to);
    expect(applied).toBe(DOC.replace("The host is untested.", "The host has no tests yet."));
  });

  it("keeps the agent out of .anur/, where other threads live", async () => {
    const { folder, threads: t } = await loop({
      from: "another thread",
      to: "overwritten",
      target: (f) => path.join(f, ".anur", "docs", "other", "dev.jsonl"),
    });
    const r = await t.start("plan.md", DOC, { index: 1, path: ["Plan", "Risks"] }, "Edit it.");
    if (r.kind !== "started") throw new Error(r.reason);
    const done = await settled(t, DOC);
    expect(done.items.at(-1)).toMatchObject({ kind: "message", role: "agent" });
    const said = done.items.at(-1);
    expect(said?.kind === "message" && said.text).toMatch(
      /^Refused: Anur: \.anur\/ holds every other thread/,
    );
    expect(await readFile(path.join(folder, ".anur", "docs", "other", "dev.jsonl"), "utf8")).toBe(
      "another thread\n",
    );
  });

  // A refusal cost the agent a turn to try again at the working copy (found 2026-12-05).
  it("points an edit of the doc itself at the working copy, on the first try", async () => {
    const { folder, threads: t } = await loop({
      from: "Two people.",
      to: "Ten people.",
      target: (f) => path.join(f, "plan.md"),
    });
    const r = await t.start("plan.md", DOC, { index: 2, path: ["Plan", "Budget"] }, "Edit it.");
    if (r.kind !== "started") throw new Error(r.reason);
    const done = await settled(t, DOC);
    expect(done.items.at(-1)).toMatchObject({ kind: "message", role: "agent", text: "Done." });
    // The doc is untouched; the edit waits as the thread's preview.
    expect(await readFile(path.join(folder, "plan.md"), "utf8")).toBe(DOC);
    const [preview] = await t.listPreviews("plan.md", DOC);
    expect(preview?.parts.map((p) => p.path.at(-1))).toEqual(["Budget"]);
  });

  it("carries on in the same session when the agent ended it unseen and had saved it", async () => {
    const {
      threads: t,
      sessions,
      folder,
    } = await loop({
      from: "The host is untested.",
      to: "The host has no tests yet.",
      env: { FAKE_ENDS: "1", FAKE_SAVED: "1" },
    });
    const r = await t.start("plan.md", DOC, { index: 1, path: ["Plan", "Risks"] }, "Tighten it.");
    if (r.kind !== "started") throw new Error(r.reason);
    await settled(t, DOC);
    // The agent has dropped the session by now; the host still holds it.
    expect(await t.send(r.thread.id, "plan.md", DOC, "And again.")).toEqual({ kind: "sent" });
    const done = await settled(t, DOC);

    expect(done.items.filter((i) => i.kind === "error")).toEqual([]);
    expect(done.items.filter((i) => i.kind === "message" && i.role === "agent")).toHaveLength(2);
    const first = sessions[0]?.session;
    expect(sessions).toEqual([
      { session: first, event: "started" },
      { session: first, event: "resumed" },
    ]);
    // The chat's menu shows the session, and Open in Claude Code resumes it in the chat's folder.
    expect(done.session).toBe(first);
    expect(await t.claudeSession(r.thread.id)).toEqual({ cwd: folder, session: first });
  });

  it("keeps a usage limit and when it resets, and a burst of requests stays an ordinary failure (38.25)", async () => {
    const at = "2030-01-02T08:30:00.000Z";
    for (const [limit, said] of [
      ["reset", `Usage limit · resets ${at}`],
      ["monthly", "Usage limit · reset unknown"],
      ["busy", "Too many requests have been sent recently, please wait and try again later"],
    ] as const) {
      const { threads: t } = await loop({
        from: "The host is untested.",
        to: "The host has no tests yet.",
        env: { FAKE_LIMIT: limit, FAKE_LIMIT_AT: at },
      });
      const r = await t.start("plan.md", DOC, { index: 1, path: ["Plan", "Risks"] }, "Tighten it.");
      if (r.kind !== "started") throw new Error(r.reason);
      const done = await settled(t, DOC);
      expect(done.items.filter((i) => i.kind === "error").map((i) => i.text)).toEqual([said]);
      await t.close();
      threads = null;
    }
  });

  it("rebuilds the thread in a new session when the ended one wasn't saved", async () => {
    const { threads: t, sessions } = await loop({
      from: "The host is untested.",
      to: "The host has no tests yet.",
      env: { FAKE_ENDS: "1" },
    });
    const r = await t.start("plan.md", DOC, { index: 1, path: ["Plan", "Risks"] }, "Tighten it.");
    if (r.kind !== "started") throw new Error(r.reason);
    await settled(t, DOC);
    expect(await t.send(r.thread.id, "plan.md", DOC, "And again.")).toEqual({ kind: "sent" });
    const done = await settled(t, DOC);

    expect(done.items.filter((i) => i.kind === "error")).toEqual([]);
    expect(done.items.filter((i) => i.kind === "message" && i.role === "agent")).toHaveLength(2);
    expect(sessions.map((s) => s.event)).toEqual(["started", "started"]);
    expect(sessions[1]?.session).not.toBe(sessions[0]?.session);
  });

  it("sends a person's own rule and their private chat's decision in their next chat, and not on another Mac (2026-12-11)", async () => {
    const make = async () => {
      const folder = await realpath(await mkdtemp(path.join(tmpdir(), "anur-e2e-")));
      git(folder, "init", "-q");
      return folder;
    };
    const store = (folder: string) =>
      new CommittedDecisions(
        folder,
        "dev1",
        () => Promise.resolve("sam"),
        () => undefined,
        () => undefined,
      );
    const committed = (folder: string) => {
      const s = store(folder);
      return {
        keep: s.keep.bind(s),
        drop: s.drop.bind(s),
        collected: () => s.all([]),
      };
    };
    const kept = { instead: null, until: null, who: "Sam" };
    const mine = await make();
    await writeFile(path.join(mine, "plan.md"), DOC);
    const s = store(mine);
    await s.keep(
      "plan.md",
      "",
      "r-team",
      { kind: "decision", decision: "Two people, no more.", quote: "two people, no more", ...kept },
      "doc",
    );
    await s.keep(
      "plan.md",
      "",
      "r-work",
      {
        kind: "decision",
        decision: "Pnpm check runs before reporting.",
        quote: "always run pnpm check before you report",
        concerns: "work",
        ...kept,
      },
      "doc",
    );
    await s.keep(
      "plan.md",
      "",
      "r-private",
      {
        kind: "decision",
        decision: "Launch date stays secret.",
        quote: "keep the launch date secret",
        private: true,
        ...kept,
      },
      "doc",
    );
    git(mine, "add", "-A");
    git(mine, "-c", "user.email=sam@example.com", "-c", "user.name=Sam", "commit", "-qm", "kept");
    // Another of Sam's Macs: a clone, with what git took.
    const other = await realpath(await mkdtemp(path.join(tmpdir(), "anur-e2e-clone-")));
    git(other, "clone", "-q", mine, ".");

    const sent = async (folder: string) => {
      const prompts = path.join(
        await mkdtemp(path.join(tmpdir(), "anur-e2e-prompts-")),
        "sent.txt",
      );
      const { threads: t } = await loop({
        from: "Two people.",
        to: "Two people.",
        folder,
        committed,
        env: { FAKE_PROMPTS: prompts },
      });
      const r = await t.start("plan.md", DOC, { index: 2, path: ["Plan", "Budget"] }, "Anything?");
      if (r.kind !== "started") throw new Error(r.reason);
      await settled(t, DOC);
      await t.close();
      threads = null;
      return readFile(prompts, "utf8");
    };
    const here = await sent(mine);
    expect(here).toContain("Two people, no more.");
    // The rule under its own heading, as the agent's way of working, not the doc's.
    expect(here.slice(here.indexOf("## How you work here"))).toContain(
      "Pnpm check runs before reporting.",
    );
    expect(here).toContain("Launch date stays secret.");
    const there = await sent(other);
    expect(there).toContain("Two people, no more.");
    expect(there).not.toContain("Pnpm check runs before reporting.");
    expect(there).not.toContain("Launch date stays secret.");
  });
});
