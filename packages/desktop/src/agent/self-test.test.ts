import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkedIn, hookSaw, toolsSeen } from "./check-log.ts";
import { selfTest } from "./self-test.ts";

const hook = path.join(import.meta.dirname, "hook.ts");
// Each self-test starts Node up to 14 times in turn, about 0.3 s each, and twice that on a
// busy full run: well past vitest's 5 s.
const HOOK_RUNS = { timeout: 30_000 };

describe("the thread check's self-test", HOOK_RUNS, () => {
  it("passes the real hook program", () => {
    expect(selfTest(process.execPath, {}, hook)).toBeNull();
  });

  it("passes the real hook program in Copilot's form", () => {
    expect(selfTest(process.execPath, {}, hook, "copilot")).toBeNull();
  });

  it("passes the real hook program in Codex's form", () => {
    expect(selfTest(process.execPath, {}, hook, "codex")).toBeNull();
  });

  it("passes the real hook program in OpenCode's form", () => {
    expect(selfTest(process.execPath, {}, hook, "opencode")).toBeNull();
  });

  it("passes the real hook program in Grok's form", () => {
    expect(selfTest(process.execPath, {}, hook, "grok")).toBeNull();
  });

  it("passes the real hook program in Antigravity's form", () => {
    expect(selfTest(process.execPath, {}, hook, "agy")).toBeNull();
  });

  it("passes the real hook program in Kiro's form", () => {
    expect(selfTest(process.execPath, {}, hook, "kiro")).toBeNull();
  });

  it("fails a hook that lets everything through", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "anur-hook-"));
    const lax = path.join(dir, "lax.mjs");
    await writeFile(lax, "process.exit(0);\n");
    expect(selfTest(process.execPath, {}, lax)).toBe("the hook allowed a read of another thread");
    expect(selfTest(process.execPath, {}, lax, "copilot")).toBe(
      "the hook allowed a Copilot session Anur doesn't know",
    );
    expect(selfTest(process.execPath, {}, lax, "codex")).toBe(
      "the hook allowed a Codex session Anur doesn't know",
    );
    // Antigravity lets a call run when its hook says nothing: that must fail the check.
    expect(selfTest(process.execPath, {}, lax, "agy")).toBe(
      "the hook allowed an Antigravity session Anur doesn't know",
    );
    expect(selfTest(process.execPath, {}, lax, "kiro")).toBe(
      "the hook allowed a Kiro session Anur doesn't know",
    );
  });
});

describe("reading the hook's log", () => {
  it("finds a session's check-in and the tool calls the hook saw", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "anur-log-"));
    const log = path.join(dir, "t.log.jsonl");
    await writeFile(
      log,
      [
        JSON.stringify({ session: "s1", event: "start" }),
        JSON.stringify({ session: "s1", event: "tool", toolUse: "toolu_1" }),
        "",
      ].join("\n"),
    );
    expect(await checkedIn(log, "s1", 100)).toBe(true);
    expect(await checkedIn(log, "s2", 100)).toBe(false);
    expect(await hookSaw(log, "toolu_1")).toBe(true);
    expect(await hookSaw(log, "toolu_2")).toBe(false);
    // Kiro's hook input names no call: the check counts the session's calls instead.
    expect(await toolsSeen(log, "s1")).toBe(1);
    expect(await toolsSeen(log, "s2")).toBe(0);
  });
});
