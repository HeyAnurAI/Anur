import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import path from "node:path";
import {
  asClaudeCall,
  copyAllowed,
  decide,
  grokAsClaude,
  grokRedirected,
  MESSAGES,
  redirected,
  type HookConfig,
} from "./hook-rules.ts";

/**
 * Anur's hook program. Claude Code runs it for SessionStart and before every
 * tool call, with the call as JSON on stdin, as a command hook in the
 * session's settings: the only kind that crosses ACP (spike, 2026-11-17).
 *
 * It logs every call, so the agent host can check that each completed tool
 * call passed through it (3.2), and refuses what `hook-rules.ts` refuses.
 * A read or edit of a doc runs on the thread's working copy instead, made
 * first from the doc as it is on disk (3.6): Claude Code's call is pointed
 * there, and Kiro, which can't be, is told to use that path.
 *
 * Grok runs it from a plugin loaded for its session only, given `--grok`
 * after the config: its tool names, and its calls pointed in its own fields.
 */

type HookInput = {
  hook_event_name?: string;
  session_id?: string;
  source?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  tool_use_id?: string;
  cwd?: string;
  permission_mode?: string;
};

function resolveReal(p: string, cwd: string): string {
  const abs = path.resolve(cwd, p);
  try {
    return realpathSync(abs);
  } catch {
    try {
      return path.join(realpathSync(path.dirname(abs)), path.basename(abs));
    } catch {
      return abs;
    }
  }
}

/**
 * Kiro runs one global hook for every session (its V3 hooks in ~/.kiro/hooks/),
 * so Anur's thread is found by the session: the agent host writes each
 * session's config path under `$ANUR_KIRO/sessions/` once Kiro names it.
 */
function kiroConfig(dir: string, session: string | undefined): string | null {
  if (!session || !/^[\w.-]+$/.test(session)) return null;
  const file = path.join(dir, "sessions", `${session}.json`);
  if (!existsSync(file)) return null;
  return (JSON.parse(readFileSync(file, "utf8")) as { config: string }).config;
}

function main(): void {
  const kiro = process.argv[2] === "--kiro";
  const grok = process.argv[3] === "--grok";
  const raw = JSON.parse(readFileSync(0, "utf8")) as HookInput;
  const kiroDir = process.env.ANUR_KIRO;
  if (kiro) {
    // Not one of Anur's sessions: the person's own Kiro, left alone.
    if (!kiroDir) return;
    if (raw.hook_event_name === "SessionStart" && raw.session_id) {
      appendFileSync(
        path.join(kiroDir, "start.jsonl"),
        `${JSON.stringify({ at: new Date().toISOString(), session: raw.session_id, event: "start" })}\n`,
      );
      return;
    }
  }
  const configPath = kiro && kiroDir ? kiroConfig(kiroDir, raw.session_id) : process.argv[2];
  if (!configPath) {
    if (raw.hook_event_name !== "PreToolUse") return;
    // A session Anur can't place, such as a sub-agent's: refused rather than unguarded.
    process.stderr.write("Anur: this session isn't a thread Anur knows, so its tools are off.\n");
    process.exit(2);
  }
  const config = JSON.parse(readFileSync(configPath, "utf8")) as HookConfig;
  const call = { tool_name: raw.tool_name ?? "", tool_input: raw.tool_input ?? {} };
  const input: HookInput = kiro
    ? { ...raw, ...asClaudeCall(call) }
    : grok
      ? {
          ...raw,
          ...grokAsClaude(call),
          // Grok's id is the ACP call's, then its own on a second line.
          ...(raw.tool_use_id ? { tool_use_id: raw.tool_use_id.split("\n")[0] ?? "" } : {}),
        }
      : raw;
  const log = (entry: Record<string, unknown>) => {
    appendFileSync(
      config.log,
      `${JSON.stringify({ at: new Date().toISOString(), session: input.session_id ?? null, ...entry })}\n`,
    );
  };

  if (input.hook_event_name === "SessionStart") {
    log({ event: "start", source: input.source ?? null });
    return;
  }
  if (input.hook_event_name !== "PreToolUse" || !input.tool_name) return;

  const decided = decide(
    {
      tool_name: input.tool_name,
      tool_input: input.tool_input ?? {},
      cwd: input.cwd ?? config.folder,
    },
    config,
    resolveReal,
  );
  const decision =
    grok && raw.tool_name === "grep" && decided?.reason === MESSAGES.recursive
      ? { ...decided, reason: MESSAGES.grokGrep }
      : decided;
  // Claude Code's call on a doc is pointed at the working copy; anything else decided is refused.
  const redirect = decision?.copy && !kiro ? decision.copy.to : null;
  log({
    event: "tool",
    toolUse: input.tool_use_id ?? null,
    tool: input.tool_name,
    refused: redirect ? null : (decision?.reason ?? null),
    ...(redirect ? { redirected: redirect } : {}),
  });
  if (decision?.copy && !existsSync(decision.copy.to)) {
    mkdirSync(path.dirname(decision.copy.to), { recursive: true });
    // A doc that doesn't exist yet is a new one: there's nothing to copy, and
    // what the agent writes there is added to the folder (15.6).
    if (existsSync(decision.copy.from)) copyFileSync(decision.copy.from, decision.copy.to);
  }
  if (decision && kiro) {
    // Kiro blocks a call on exit code 2 and hands stderr to the agent.
    process.stderr.write(`${decision.reason}\n`);
    process.exit(2);
  }
  if (redirect) {
    // Auto: allowed here, as its copy lands only through Anur. Other modes decide themselves.
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          updatedInput: grok
            ? grokRedirected(raw.tool_input ?? {}, redirect)
            : redirected(input.tool_input ?? {}, redirect),
          ...(copyAllowed(input.permission_mode) ? { permissionDecision: "allow" } : {}),
        },
      }),
    );
    return;
  }
  if (decision) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: decision.reason,
        },
      }),
    );
  }
}

try {
  main();
} catch (e) {
  // A hook that can't decide refuses: the session's settings mark it onFailure "block".
  process.stderr.write(`Anur's hook failed: ${String(e)}\n`);
  process.exit(2);
}
