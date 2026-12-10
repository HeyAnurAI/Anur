import { describe, expect, it } from "vitest";
import { turnLabels, eventUsage, ipcUsage } from "./usage-events.ts";

describe("ipcUsage", () => {
  it("names what a call did, from labels in its request and response only", () => {
    const text = "# Plan\n## A\n## B\nprivate words";
    expect(ipcUsage("doc:open", { path: "/secret/plan.md" }, { kind: "doc", text })).toEqual({
      name: "doc.opened",
      props: { source: "file", sections: "1-5" },
    });
    expect(
      ipcUsage("thread:start", { message: "hi", purpose: "build" }, { kind: "started" }),
    ).toEqual({
      name: "thread.started",
      props: { purpose: "build" },
    });
    expect(ipcUsage("thread:start", { message: "hi" }, { kind: "started" })?.props).toEqual({
      purpose: "ask",
    });
    expect(ipcUsage("thread:skip-option", { skip: false }, { ok: true })?.props).toEqual({
      act: "unskip",
    });
    expect(ipcUsage("thread:permission", { option: null }, {})?.props).toEqual({ act: "decline" });
    expect(ipcUsage("thread:permission", { option: "allow" }, {})?.props).toEqual({
      act: "approve",
    });
  });

  it("counts nothing that failed or was refused, and nothing it doesn't know", () => {
    expect(ipcUsage("doc:open", {}, { kind: "failed", reason: "x" })).toBeNull();
    expect(ipcUsage("thread:start", {}, { kind: "refused", reason: "x" })).toBeNull();
    expect(ipcUsage("thread:use-option", {}, { ok: false })).toBeNull();
    expect(ipcUsage("doc:save", {}, { kind: "saved" })).toBeNull();
    expect(ipcUsage("usage:track", {}, {})).toBeNull();
  });
});

describe("eventUsage", () => {
  it("counts a sign-in change once, however many windows are told", () => {
    const usage = eventUsage();
    const signedIn = { agent: "claude-code", auth: { state: "authenticated" } };
    expect(usage("agent:auth", signedIn)).toEqual({
      name: "agent.connected",
      props: { agent: "claude-code", ok: true },
    });
    expect(usage("agent:auth", signedIn)).toBeNull();
    expect(usage("agent:auth", { agent: "claude-code", auth: { state: "unknown" } })).toBeNull();
    expect(
      usage("agent:auth", { agent: "claude-code", auth: { state: "unauthenticated" } }),
    ).toMatchObject({ props: { agent: "claude-code", ok: false } });
  });

  it("times a thread's turn from busy to idle, once", () => {
    const usage = eventUsage();
    const thread = (busy: boolean) => ({
      kind: "thread",
      thread: { id: "t1", busy, busySince: 1_000 },
    });
    expect(usage("thread:event", thread(true), 1_000)).toBeNull();
    expect(usage("thread:event", { kind: "text", thread: "t1", text: "x" }, 1_800)).toBeNull();
    expect(usage("thread:event", { kind: "text", thread: "t1", text: "y" }, 2_500)).toBeNull();
    expect(usage("thread:event", thread(false), 4_500)).toEqual([
      { name: "thread.replied", props: { ok: true, ms: 3_500 } },
      { name: "perf.turn", props: { ms: 3_500, first_ms: 800, purpose: "ask" } },
    ]);
    expect(usage("thread:event", thread(false), 5_000)).toBeNull();
    // A turn with no words says so by leaving first_ms out.
    expect(usage("thread:event", thread(true), 6_000)).toBeNull();
    expect(usage("thread:event", thread(false), 7_000)).toEqual([
      { name: "thread.replied", props: { ok: true, ms: 6_000 } },
      { name: "perf.turn", props: { ms: 6_000, purpose: "ask" } },
    ]);
  });

  it("labels a turn with its agent, model, mode, effort and purpose, from its thread", () => {
    const opt = (id: string, current: string) => ({ id, name: id, current, choices: [] });
    expect(
      turnLabels({
        agent: "claude-code",
        purpose: null,
        options: [opt("mode", "default"), opt("model", "opus"), opt("thought_level", "high")],
      }),
    ).toEqual({
      agent: "claude-code",
      model: "opus",
      mode: "default",
      effort: "high",
      purpose: "ask",
    });
    expect(turnLabels({ agent: "codex", purpose: "build", options: [] })).toEqual({
      agent: "codex",
      purpose: "build",
    });
  });
});
