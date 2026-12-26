import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

/**
 * A stand-in for Claude Code's ACP adapter, for the end-to-end test of the
 * main loop. It speaks enough ACP for one thread, and behaves as Claude Code
 * does where Anur depends on it: it runs the session's start hook, runs the
 * PreToolUse hook before its one tool call and honours a refusal, edits the
 * working copy the bundle names, and reports the call with its tool-use ID.
 *
 * FAKE_EDIT_FROM and FAKE_EDIT_TO say which line to change; FAKE_TARGET, if
 * set, is the file it tries to edit instead of the working copy.
 *
 * FAKE_ENDS=1 ends each session after its first turn without saying so, as
 * when its Claude Code process dies; a prompt to a session it doesn't have is
 * answered "Resource not found", as the adapter answers. FAKE_SAVED=1 lets a
 * session be loaded again, as one Claude Code saved. FAKE_SIGNED_OUT=1 refuses
 * every new session, as an agent not signed in yet does. FAKE_KIRO_MODELS=1
 * offers Kiro's model menu, its effort only once a model other than auto is set;
 * FAKE_KIRO_MODELS=late answers a new session first with a lone "Auto", the
 * list following as an update, as Kiro just started does. FAKE_DELETES=1
 * says it deletes sessions, as Kiro does; FAKE_CALLS names a file each
 * session/close and session/delete is written to, one line each.
 * FAKE_PROMPTS names a file each prompt's text is added to, as sent.
 */

type Hook = { command: string; args?: string[] };
type Rpc = { id?: number; method?: string; params?: Record<string, unknown> };

const from = process.env.FAKE_EDIT_FROM ?? "";
const to = process.env.FAKE_EDIT_TO ?? "";
const sessions = new Map<string, { start: Hook[]; pre: Hook[] }>();
/** Sessions FAKE_ENDS has ended once: loaded again, they stay. */
const ended = new Set<string>();
let n = 0;

const write = (m: object) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
/** ACP's answer for a session the agent doesn't have. */
const notFound = (id: number | undefined, sessionId: string) => {
  write({ id, error: { code: -32002, message: "Resource not found", data: { sessionId } } });
};
const notify = (sessionId: string, update: object) => {
  write({ method: "session/update", params: { sessionId, update } });
};

/** What a hook said: a refusal, or the tool's input rewritten, as Claude Code reads its answer. */
type HookSaid = { refused: string | null; input: Record<string, unknown> | null };

/** Run a command hook as Claude Code does: the event as JSON on stdin; a deny refuses, updatedInput rewrites. */
function runHook(hook: Hook, input: object): HookSaid {
  const r = spawnSync(hook.command, hook.args ?? [], {
    input: JSON.stringify(input),
    encoding: "utf8",
  });
  if (r.status === 2) return { refused: "the hook failed", input: null };
  try {
    const out = JSON.parse(r.stdout || "{}") as {
      hookSpecificOutput?: {
        permissionDecision?: string;
        permissionDecisionReason?: string;
        updatedInput?: Record<string, unknown>;
      };
    };
    const o = out.hookSpecificOutput;
    return {
      refused: o?.permissionDecision === "deny" ? (o.permissionDecisionReason ?? "denied") : null,
      input: o?.updatedInput ?? null,
    };
  } catch {
    return { refused: null, input: null };
  }
}

function hooksOf(params: Record<string, unknown>) {
  const meta = params._meta as
    | { claudeCode?: { options?: { settings?: { hooks?: Record<string, { hooks: Hook[] }[]> } } } }
    | undefined;
  const hooks = meta?.claudeCode?.options?.settings?.hooks ?? {};
  return {
    start: (hooks.SessionStart ?? []).flatMap((h) => h.hooks),
    pre: (hooks.PreToolUse ?? []).flatMap((h) => h.hooks),
  };
}

/** Kiro's choices with this model set: effort only for a model other than auto, as Kiro 3.5. */
function kiroOptions(model: string) {
  const select = (id: string, category: string, current: string, values: string[]) => ({
    type: "select",
    id,
    name: id,
    category,
    currentValue: current,
    options: values.map((value) => ({ value, name: value })),
  });
  return {
    configOptions: [
      select("model", "model", model, ["auto", "claude-opus-5.5", "gpt-5.6-terra"]),
      ...(model === "auto"
        ? []
        : [
            select(
              "effortLevel",
              "thought_level",
              "medium",
              model.startsWith("gpt") ? ["none", "low", "medium"] : ["low", "medium"],
            ),
          ]),
    ],
  };
}

let limitHit = false;

function handle(m: Rpc): void {
  const p = m.params ?? {};
  if ((m.method === "session/close" || m.method === "session/delete") && process.env.FAKE_CALLS)
    writeFileSync(process.env.FAKE_CALLS, `${m.method} ${String(p.sessionId)}\n`, { flag: "a" });
  switch (m.method) {
    case "initialize":
      write({
        id: m.id,
        result: {
          protocolVersion: 1,
          agentCapabilities: {
            loadSession: process.env.FAKE_SAVED === "1",
            ...(process.env.FAKE_DELETES === "1" ? { sessionCapabilities: { delete: {} } } : {}),
          },
          agentInfo: { name: "fake-agent", version: "0.0.0" },
          authMethods: [],
        },
      });
      return;
    case "session/new": {
      if (process.env.FAKE_SIGNED_OUT === "1") {
        write({ id: m.id, error: { code: -32000, message: "Authentication required." } });
        return;
      }
      const sessionId = `fake-${String(++n)}`;
      const h = hooksOf(p);
      sessions.set(sessionId, h);
      for (const hook of h.start)
        runHook(hook, {
          hook_event_name: "SessionStart",
          session_id: sessionId,
          source: "startup",
        });
      const kiroModels = process.env.FAKE_KIRO_MODELS;
      if (kiroModels === "late") {
        const lone = kiroOptions("auto");
        const model = lone.configOptions[0];
        if (model) model.options = [{ value: "auto", name: "Auto" }];
        write({ id: m.id, result: { sessionId, ...lone } });
        setTimeout(() => {
          write({
            method: "session/update",
            params: {
              sessionId,
              update: { sessionUpdate: "config_option_update", ...kiroOptions("auto") },
            },
          });
        }, 300);
        return;
      }
      write({
        id: m.id,
        result: { sessionId, ...(kiroModels === "1" ? kiroOptions("auto") : {}) },
      });
      return;
    }
    case "session/set_config_option":
      write({ id: m.id, result: kiroOptions(p.configId === "model" ? String(p.value) : "auto") });
      return;
    case "session/load": {
      const sessionId = String(p.sessionId);
      if (process.env.FAKE_SAVED !== "1") {
        notFound(m.id, sessionId);
        return;
      }
      const h = hooksOf(p);
      sessions.set(sessionId, h);
      for (const hook of h.start)
        runHook(hook, { hook_event_name: "SessionStart", session_id: sessionId, source: "resume" });
      write({ id: m.id, result: {} });
      return;
    }
    case "session/prompt": {
      const sessionId = String(p.sessionId);
      const s = sessions.get(sessionId);
      if (!s) {
        notFound(m.id, sessionId);
        return;
      }
      // FAKE_MCP: its MCP servers, as Claude Code's init lists them on a turn; `/mcp` is
      // answered by the adapter itself, with no model call.
      if (process.env.FAKE_MCP) {
        write({
          method: "_claude/sdkMessage",
          params: {
            sessionId,
            message: {
              type: "system",
              subtype: "init",
              mcp_servers: JSON.parse(process.env.FAKE_MCP) as unknown,
            },
          },
        });
        if (
          /^\s*\/mcp\s*$/.test(((p.prompt as { text?: string }[] | undefined) ?? [])[0]?.text ?? "")
        ) {
          write({ id: m.id, result: { stopReason: "end_turn" } });
          return;
        }
      }
      // FAKE_LIMIT: the turn hits a usage limit, as Claude Code ("reset") or Kiro ("monthly")
      // say it, or Kiro's too many requests ("busy"); FAKE_LIMIT_ONCE: only the first turn.
      const limit = process.env.FAKE_LIMIT;
      if (limit && !(process.env.FAKE_LIMIT_ONCE === "1" && limitHit)) {
        limitHit = true;
        write({
          id: m.id,
          error:
            limit === "reset"
              ? {
                  code: -32003,
                  message: "Quota exceeded",
                  data: {
                    resetsAt:
                      process.env.FAKE_LIMIT_AT ?? new Date(Date.now() + 3_600_000).toISOString(),
                    errorKind: "rate_limit",
                    meterId: "five_hour",
                  },
                }
              : limit === "monthly"
                ? { code: -32603, message: "The monthly usage limit has been reached" }
                : {
                    code: -32603,
                    message:
                      "Too many requests have been sent recently, please wait and try again later",
                  },
        });
        return;
      }
      const prompt = ((p.prompt as { text?: string }[] | undefined) ?? [])
        .map((c) => c.text ?? "")
        .join("\n");
      if (process.env.FAKE_PROMPTS)
        writeFileSync(process.env.FAKE_PROMPTS, `${prompt}\n---\n`, { flag: "a" });
      // FAKE_TARGET aims the edit elsewhere, as an agent that ignores the bundle might.
      const copy = process.env.FAKE_TARGET ?? /is at `([^`]+)`/.exec(prompt)?.[1];
      let said = "I had nothing to edit.";
      if (copy) {
        const toolUse = `toolu_fake_${String(++n)}`;
        const answers = s.pre.map((hook) =>
          runHook(hook, {
            hook_event_name: "PreToolUse",
            session_id: sessionId,
            tool_name: "Edit",
            tool_input: { file_path: copy },
            tool_use_id: toolUse,
          }),
        );
        const refused = answers.find((x) => x.refused !== null)?.refused ?? null;
        // A path rewritten by the hook is where the edit runs, as in Claude Code.
        const rewritten = answers.find((x) => x.input !== null)?.input?.file_path;
        const target = typeof rewritten === "string" ? rewritten : copy;
        notify(sessionId, {
          sessionUpdate: "tool_call",
          toolCallId: toolUse,
          title: `Edit ${copy}`,
          kind: "edit",
          status: "pending",
        });
        if (refused) {
          notify(sessionId, {
            sessionUpdate: "tool_call_update",
            toolCallId: toolUse,
            status: "failed",
          });
          said = `Refused: ${refused}`;
        } else {
          writeFileSync(target, readFileSync(target, "utf8").replace(from, to));
          notify(sessionId, {
            sessionUpdate: "tool_call_update",
            toolCallId: toolUse,
            status: "completed",
          });
          said = "Done.";
        }
      }
      notify(sessionId, {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: said },
      });
      write({ id: m.id, result: { stopReason: "end_turn" } });
      if (process.env.FAKE_ENDS === "1" && !ended.has(sessionId)) {
        ended.add(sessionId);
        sessions.delete(sessionId);
      }
      return;
    }
    default:
      if (m.id !== undefined) write({ id: m.id, result: {} });
  }
}

createInterface({ input: process.stdin }).on("line", (line) => {
  if (line.trim()) handle(JSON.parse(line) as Rpc);
});
