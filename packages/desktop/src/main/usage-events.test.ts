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
      {
        name: "perf.turn",
        props: {
          ms: 3_500,
          outcome: "done",
          first_ms: 800,
          purpose: "ask",
          tools: 0,
          tool_ms: 0,
          think_ms: 3_500,
        },
      },
    ]);
    expect(usage("thread:event", thread(false), 5_000)).toBeNull();
    // A turn with no words says so by leaving first_ms out.
    expect(usage("thread:event", thread(true), 6_000)).toBeNull();
    expect(usage("thread:event", thread(false), 7_000)).toEqual([
      { name: "thread.replied", props: { ok: true, ms: 6_000 } },
      {
        name: "perf.turn",
        props: {
          ms: 6_000,
          outcome: "done",
          purpose: "ask",
          tools: 0,
          tool_ms: 0,
          think_ms: 6_000,
        },
      },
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

  it("says how a turn ended and the tokens it used: done, an error, or stopped", () => {
    const usage = eventUsage();
    const view = (busy: boolean, used: number, last?: object) => ({
      kind: "thread",
      thread: {
        id: "t1",
        busy,
        busySince: 0,
        items: last ? [last] : [],
        tokens: { used, cached: used / 2, context: used, first: 0, window: null },
      },
    });
    const turn = (end: ReturnType<typeof view>) =>
      (usage("thread:event", end, 1_000) as { name: string; props: object }[] | null)?.[1]?.props;
    usage("thread:event", view(true, 100), 0);
    expect(turn(view(false, 400))).toMatchObject({
      outcome: "done",
      tokens: 300,
      cached_tokens: 150,
      context_tokens: 400,
    });
    usage("thread:event", view(true, 400), 0);
    expect(turn(view(false, 400, { kind: "error", turn: "x", text: "boom" }))).toMatchObject({
      outcome: "error",
    });
    usage("thread:event", view(true, 400), 0);
    usage.stop("t1");
    expect(turn(view(false, 450))).toMatchObject({ outcome: "stopped", tokens: 50 });
    // A stop for a thread that isn't running is nothing.
    usage.stop("t1");
    usage("thread:event", view(true, 450), 0);
    expect(turn(view(false, 450))).toMatchObject({ outcome: "done" });
    expect(turn(view(false, 450))).toBeUndefined();
  });

  it("counts websites opened in tabs and sign-ins brought in or signed out, never which sites", () => {
    expect(ipcUsage("link:open", { url: "https://a.com" }, { tab: true })).toEqual({
      name: "web_tab.opened",
      props: { from: "link" },
    });
    expect(ipcUsage("link:open", { url: "https://a.com" }, { tab: false })).toBeNull();
    expect(eventUsage()("web:open", { url: "https://a.com" })).toEqual({
      name: "web_tab.opened",
      props: { from: "site" },
    });
    expect(
      ipcUsage(
        "web:bring-in",
        { profile: "Default", sites: ["a.com"] },
        { kind: "done", sites: 4 },
      ),
    ).toEqual({ name: "web_tab.signins_brought", props: { sites: 4 } });
    expect(ipcUsage("web:bring-in", {}, { kind: "denied" })).toBeNull();
    expect(ipcUsage("web:sign-out", { site: "a.com" }, { sites: [] })).toEqual({
      name: "web_tab.signed_out",
      props: { all: false },
    });
    expect(ipcUsage("web:sign-out", {}, { sites: [] })?.props).toEqual({ all: true });
  });

  it("times a turn's tool calls and keeps the context it started from, through repeated busy views", () => {
    const usage = eventUsage();
    const view = (busy: boolean, context: number) => ({
      kind: "thread",
      thread: {
        id: "t1",
        busy,
        busySince: 1_000,
        items: [],
        tokens: { used: context, cached: 0, context, first: 0, window: null },
      },
    });
    const tool = (toolUse: string, status: string, at: number) =>
      usage(
        "thread:event",
        { kind: "tool", thread: "t1", turn: "u", toolUse, title: "Read", status },
        at,
      );
    usage("thread:event", view(true, 40_000), 1_000);
    tool("a", "in_progress", 2_000);
    usage("thread:event", view(true, 40_000), 2_100);
    tool("a", "completed", 3_000);
    tool("b", "pending", 3_500);
    tool("b", "completed", 4_000);
    const end = usage("thread:event", view(false, 52_000), 6_000) as { props: object }[];
    expect(end[1]?.props).toMatchObject({
      ms: 5_000,
      tools: 2,
      tool_ms: 1_500,
      first_tool_ms: 1_000,
      think_ms: 3_500,
      context_start_tokens: 40_000,
      context_tokens: 52_000,
    });
  });
});
