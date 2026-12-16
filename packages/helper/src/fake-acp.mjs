// A stand-in for Claude Code's ACP adapter in Anur Connect's tests (34.11):
// the real agent host runs it as `acp-adapter.js`, as it runs the real one.
// It speaks enough ACP for Connect's turns, runs Anur's hook as Claude Code
// does, calls the map's tools over the session's MCP URL, and records each
// turn in $ANUR_FAKE/turns.jsonl. ANUR_FAKE_MODE says what a turn does:
//
//   done        says "Done."
//   tools       calls the map's tools, a bad call and two with no token (tools.json)
//   steps       reports a step of its own, running then completed
//   permission  asks permission to run `ls`, recording the answer (permission.json)
//   no-session  can't load a session it made, as one gone from the Mac
//   gate        waits for $ANUR_FAKE/release before ending
//   hang        never ends a turn until it's cancelled
//   draft       writes a change_map call bit by bit, as the patched adapter sends it, then part of an offer_options
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";

const dir = process.env.ANUR_FAKE ?? ".";
const mode = process.env.ANUR_FAKE_MODE ?? "done";
const sessions = new Map();
const cancelled = new Set();
const waitingOn = new Map();
let n = 0;

const write = (m) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
const notify = (sessionId, update) =>
  write({ method: "session/update", params: { sessionId, update } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A command hook, as Claude Code runs one: the event as JSON on stdin. */
const runHook = (hook, input) =>
  spawnSync(hook.command, hook.args ?? [], { input: JSON.stringify(input), encoding: "utf8" });

function sessionFrom(p) {
  const meta = p._meta ?? {};
  const settings = meta.claudeCode?.options?.settings ?? {};
  const hooks = settings.hooks ?? {};
  return {
    start: (hooks.SessionStart ?? []).flatMap((h) => h.hooks),
    pre: (hooks.PreToolUse ?? []).flatMap((h) => h.hooks),
    system: meta.systemPrompt?.append ?? null,
    allow: settings.permissions?.allow ?? [],
    tools: meta.claudeCode?.options?.tools ?? null,
    mcp: (p.mcpServers ?? []).find((s) => s.type === "http") ?? null,
    options: {},
  };
}

/** A tool call as Claude Code makes one: through the hook first, then reported. */
async function step(sessionId, s, toolUse, title, input) {
  for (const hook of s.pre)
    runHook(hook, {
      hook_event_name: "PreToolUse",
      session_id: sessionId,
      tool_name: title,
      tool_input: input,
      tool_use_id: toolUse,
    });
  notify(sessionId, {
    sessionUpdate: "tool_call",
    toolCallId: toolUse,
    title,
    status: "pending",
    rawInput: input,
    _meta: { claudeCode: { toolName: title } },
  });
  await sleep(20);
  notify(sessionId, {
    sessionUpdate: "tool_call_update",
    toolCallId: toolUse,
    status: "completed",
    rawOutput: `${title} done`,
    _meta: { claudeCode: { toolName: title } },
  });
}

/** One call to the map's MCP server, with the session's headers or none. */
async function mcp(server, body, headers = true) {
  const r = await fetch(server.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(headers ? Object.fromEntries(server.headers.map((h) => [h.name, h.value])) : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++n, ...body }),
  });
  return r.status === 200 ? r.json() : r.status;
}

async function prompt(m, sessionId, s, text) {
  appendFileSync(
    path.join(dir, "turns.jsonl"),
    `${JSON.stringify({
      session: sessionId,
      resumed: s.resumed === true,
      prompt: text,
      token: s.mcp?.headers?.[0]?.value ?? null,
      system: s.system,
      allow: s.allow,
      tools: s.tools,
      options: s.options,
      env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith("CLAUDE"))),
    })}\n`,
  );
  const said = (t) =>
    notify(sessionId, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: t } });
  if (mode === "tools" && s.mcp) {
    const refused = [
      await mcp(s.mcp, { method: "tools/list" }, false),
      await mcp(
        { ...s.mcp, headers: [{ name: "Authorization", value: "Bearer nope" }] },
        { method: "tools/list" },
      ),
    ];
    const list = await mcp(s.mcp, { method: "tools/list" });
    const toolsSaid = await mcp(s.mcp, {
      method: "tools/call",
      params: { name: "read_map", arguments: {} },
    });
    const bad = await mcp(s.mcp, {
      method: "tools/call",
      params: { name: "change_map", arguments: { nope: 1 } },
    });
    writeFileSync(
      path.join(dir, "tools.json"),
      JSON.stringify({ url: s.mcp.url, refused, list, said: toolsSaid, bad }),
    );
  }
  if (mode === "draft") {
    // As Anur's patch to the adapter sends a call still being written: its input so far.
    const one = '{"op": "add", "parent": ["Trip"], "name": "Budget"}';
    const two = '{"op": "add", "parent": ["Trip"], "name": "When"}';
    for (const partial of [
      '{"changes": [{"op": "ad',
      `{"changes": [${one}, {"op"`,
      `{"changes": [${one}, ${two}`,
    ])
      notify(sessionId, {
        sessionUpdate: "tool_call_update",
        toolCallId: "toolu_map",
        _meta: { anur: { partialInput: partial, tool: "mcp__anur__change_map" } },
      });
    notify(sessionId, {
      sessionUpdate: "tool_call_update",
      toolCallId: "toolu_offer",
      _meta: {
        anur: {
          partialInput: '{"choice": "Stay", "options": [{"title": "Inn", "text": "Cheap"}, {"ti',
          tool: "mcp__anur__offer_options",
        },
      },
    });
  }
  if (mode === "steps")
    await step(sessionId, s, "s1", "mcp__claude_ai_Gmail__send_email", { to: "a@example.com" });
  if (mode === "permission") {
    const toolUse = "toolu_perm";
    notify(sessionId, {
      sessionUpdate: "tool_call",
      toolCallId: toolUse,
      title: "Bash",
      status: "pending",
      rawInput: { command: "ls" },
      _meta: { claudeCode: { toolName: "Bash" } },
    });
    const id = ++n;
    const answered = new Promise((resolve) => waitingOn.set(id, resolve));
    write({
      id,
      method: "session/request_permission",
      params: {
        sessionId,
        toolCall: { toolCallId: toolUse, title: "Bash", rawInput: { command: "ls" } },
        options: [
          { optionId: "allow", name: "Allow", kind: "allow_once" },
          { optionId: "reject", name: "Deny", kind: "reject_once" },
        ],
      },
    });
    writeFileSync(path.join(dir, "permission.json"), JSON.stringify(await answered));
    await step(sessionId, s, toolUse, "Bash", { command: "ls" });
  }
  if (mode === "gate")
    while (!existsSync(path.join(dir, "release")) && !cancelled.has(sessionId)) await sleep(50);
  if (mode === "hang") while (!cancelled.has(sessionId)) await sleep(50);
  if (cancelled.delete(sessionId)) return write({ id: m.id, result: { stopReason: "cancelled" } });
  said("Done.");
  // The turn's tokens, as Claude Code's adapter reports them.
  write({
    id: m.id,
    result: {
      stopReason: "end_turn",
      usage: { inputTokens: 1200, outputTokens: 80, cachedReadTokens: 1000, cachedWriteTokens: 20 },
    },
  });
}

const modes = {
  currentModeId: "default",
  availableModes: ["default", "acceptEdits", "plan", "auto", "bypassPermissions"].map((id) => ({
    id,
    name: id,
  })),
};

/** Its own choices, as Claude Code's adapter answers a session: mode, model, and effort for a model that has one. */
const select = (id, current, values, category = id) => ({
  type: "select",
  id,
  name: id,
  category,
  currentValue: current,
  options: values.map((value) => ({ value, name: value })),
});
const configOptions = (o = {}) => [
  select("mode", o.mode ?? "default", ["default", "acceptEdits", "plan", "auto"]),
  select("model", o.model ?? "default", ["default", "opus", "sonnet"]),
  ...((o.model ?? "default") === "opus"
    ? [select("effort", o.effort ?? "high", ["low", "high", "max"], "thought_level")]
    : []),
];

createInterface({ input: process.stdin }).on("line", (line) => {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  // An answer to something it asked: the person's permission.
  if (m.id !== undefined && !m.method) return waitingOn.get(m.id)?.(m.result ?? m.error);
  const p = m.params ?? {};
  switch (m.method) {
    case "initialize":
      return write({
        id: m.id,
        result: {
          protocolVersion: 1,
          agentCapabilities: { loadSession: true, mcpCapabilities: { http: true } },
          agentInfo: { name: "fake-acp", version: "0.0.0" },
          authMethods: [],
        },
      });
    case "session/new": {
      const sessionId = `fake-${String(++n)}-${Date.now()}`;
      const s = sessionFrom(p);
      sessions.set(sessionId, s);
      appendFileSync(
        path.join(dir, "sessions.jsonl"),
        `${JSON.stringify({ session: sessionId, tools: s.tools, cwd: p.cwd })}\n`,
      );
      for (const hook of s.start)
        runHook(hook, {
          hook_event_name: "SessionStart",
          session_id: sessionId,
          source: "startup",
        });
      return write({ id: m.id, result: { sessionId, modes, configOptions: configOptions() } });
    }
    case "session/load": {
      const sessionId = String(p.sessionId);
      if (mode === "no-session" || !sessionId.startsWith("fake-"))
        return write({
          id: m.id,
          error: { code: -32002, message: "Resource not found", data: { sessionId } },
        });
      const s = { ...sessionFrom(p), resumed: true };
      sessions.set(sessionId, s);
      for (const hook of s.start)
        runHook(hook, { hook_event_name: "SessionStart", session_id: sessionId, source: "resume" });
      return write({ id: m.id, result: { modes, configOptions: configOptions() } });
    }
    case "session/set_config_option":
    case "session/set_mode": {
      const s = sessions.get(String(p.sessionId));
      if (s) s.options[p.configId ?? "mode"] = p.value ?? p.modeId;
      return write({ id: m.id, result: { configOptions: configOptions(s?.options) } });
    }
    case "session/prompt": {
      const sessionId = String(p.sessionId);
      const s = sessions.get(sessionId);
      if (!s)
        return write({
          id: m.id,
          error: { code: -32002, message: "Resource not found", data: { sessionId } },
        });
      const text = (p.prompt ?? []).map((c) => c.text ?? "").join("\n");
      void prompt(m, sessionId, s, text);
      return;
    }
    case "session/cancel":
      cancelled.add(String(p.sessionId));
      writeFileSync(path.join(dir, `stopped-${String(p.sessionId)}`), "");
      return;
    default:
      if (m.id !== undefined) write({ id: m.id, result: {} });
  }
});
