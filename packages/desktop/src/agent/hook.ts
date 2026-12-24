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
  agyAsClaude,
  agyRedirected,
  asClaudeCall,
  copilotAsClaude,
  copilotRedirected,
  copyAllowed,
  decide,
  grokAsClaude,
  grokRedirected,
  opencodeAsClaude,
  opencodeRedirected,
  MESSAGES,
  patchFiles,
  patchRedirected,
  redirected,
  startOf,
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
 *
 * Codex runs it from its start-up flags, given `--codex` and Anur's folder for
 * it: Claude Code's fields, its edit a patch in `command` (codex-hooks.ts).
 *
 * Antigravity runs it from Anur's plugin, given `--agy`: its own fields in and
 * out, and a refusal said on stdout, as it lets a call run when its hook fails.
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
  /** The session that started this one, where the agent says (Antigravity's sub-agents). */
  root_session_id?: string;
};

/** Antigravity's hook input (agy 1.6.4), as far as Anur reads it. */
type AgyInput = {
  hookEventName?: string;
  conversationId?: string;
  rootConversationId?: string;
  toolCall?: { id?: string; name?: string; args?: Record<string, unknown> };
  cwd?: string;
};

/** Antigravity's input in the fields the rest of the hook reads. */
const fromAgy = (a: AgyInput): HookInput => ({
  ...(a.hookEventName ? { hook_event_name: a.hookEventName } : {}),
  ...(a.conversationId ? { session_id: a.conversationId } : {}),
  ...(a.rootConversationId ? { root_session_id: a.rootConversationId } : {}),
  ...(a.toolCall?.name ? { tool_name: a.toolCall.name } : {}),
  ...(a.toolCall?.args ? { tool_input: a.toolCall.args } : {}),
  ...(a.toolCall?.id ? { tool_use_id: a.toolCall.id } : {}),
  ...(a.cwd ? { cwd: a.cwd } : {}),
});

/** Antigravity's answer: a decision, and for a call pointed elsewhere, the fields to change. */
const agySay = (out: Record<string, unknown>) => {
  process.stdout.write(JSON.stringify(out));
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
 * Kiro and Copilot run one global hook for every session (global-hook.ts), so
 * Anur's thread is found by the session: the agent host writes each session's
 * config path under the marker's `sessions/` once the agent names it.
 */
function sessionConfig(dir: string, session: string | undefined): string | null {
  if (!session || !/^[\w.-]+$/.test(session)) return null;
  const file = path.join(dir, "sessions", `${session}.json`);
  if (!existsSync(file)) return null;
  return (JSON.parse(readFileSync(file, "utf8")) as { config: string }).config;
}

function main(): void {
  const kiro = process.argv[2] === "--kiro";
  const copilot = process.argv[2] === "--copilot";
  const codex = process.argv[2] === "--codex";
  const grok = process.argv[3] === "--grok";
  // OpenCode's plugin runs this with its own call, as Grok's does (opencode-plugin.ts).
  const opencode = process.argv[3] === "--opencode";
  const agy = process.argv[2] === "--agy";
  const read: unknown = JSON.parse(readFileSync(0, "utf8"));
  const raw = agy ? fromAgy(read as AgyInput) : (read as HookInput);
  // The global hooks' marker: set only in Anur's own agent process, naming Anur's folder for it.
  // Codex's hook is only ever in Anur's own Codex process, so its folder comes on the line.
  const marked = kiro
    ? process.env.ANUR_KIRO
    : copilot
      ? process.env.ANUR_COPILOT
      : codex
        ? process.argv[3]
        : agy
          ? process.env.ANUR_AGY
          : undefined;
  if (kiro || copilot || codex || agy) {
    // Not one of Anur's sessions: the person's own Kiro or Copilot, left alone.
    if (!marked) return;
    if (raw.hook_event_name === "SessionStart" && raw.session_id) {
      appendFileSync(
        path.join(marked, "start.jsonl"),
        `${JSON.stringify({ at: new Date().toISOString(), session: raw.session_id, event: "start" })}\n`,
      );
      if (agy) agySay({});
      return;
    }
  }
  // Antigravity's sub-agent names the session that started it: it works under that thread's guard.
  const configPath = marked
    ? (sessionConfig(marked, raw.session_id) ?? sessionConfig(marked, raw.root_session_id))
    : process.argv[2];
  if (!configPath) {
    if (raw.hook_event_name !== "PreToolUse") return;
    // A session Anur can't place, such as a sub-agent's: refused rather than unguarded.
    const stray = "Anur: this session isn't a thread Anur knows, so its tools are off.";
    if (agy) {
      agySay({ decision: "deny", reason: stray });
      return;
    }
    process.stderr.write(`${stray}\n`);
    process.exit(2);
  }
  const config = JSON.parse(readFileSync(configPath, "utf8")) as HookConfig;
  // Copilot's edit is one patch, as text: each file it names is decided on its own.
  const given: unknown = raw.tool_input;
  if (copilot && raw.hook_event_name === "PreToolUse" && typeof given === "string") {
    patch(raw, given, config, (text) => text);
    return;
  }
  // Codex's too, as the `command` of its apply_patch.
  const codexPatch = codex && raw.tool_name === "apply_patch" ? raw.tool_input?.command : null;
  if (raw.hook_event_name === "PreToolUse" && typeof codexPatch === "string") {
    patch(raw, codexPatch, config, (text) => ({ ...raw.tool_input, command: text }));
    return;
  }
  const call = { tool_name: raw.tool_name ?? "", tool_input: raw.tool_input ?? {} };
  const input: HookInput = kiro
    ? { ...raw, ...asClaudeCall(call) }
    : grok
      ? { ...raw, ...grokAsClaude(call) }
      : copilot
        ? { ...raw, ...copilotAsClaude(call) }
        : opencode
          ? { ...raw, ...opencodeAsClaude(call) }
          : agy
            ? { ...raw, ...agyAsClaude(call) }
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
  if (input.hook_event_name !== "PreToolUse" || !input.tool_name) {
    if (agy) agySay({});
    return;
  }

  const decided = decide(
    {
      tool_name: input.tool_name,
      tool_input: input.tool_input ?? {},
      cwd: input.cwd ?? config.folder,
    },
    config,
    resolveReal,
  );
  // An agent's own search tool, refused where it would read .anur/, is sent to rg.
  const searchTool =
    ((grok || opencode) && raw.tool_name === "grep") || (copilot && raw.tool_name === "Grep");
  const decision =
    searchTool && decided?.reason === MESSAGES.recursive
      ? { ...decided, reason: MESSAGES.searchTool }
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
  if (decision?.copy) makeCopy(decision.copy, config);
  if (decision && kiro) {
    // Kiro blocks a call on exit code 2 and hands stderr to the agent.
    process.stderr.write(`${decision.reason}\n`);
    process.exit(2);
  }
  if (agy) {
    // Its copies never ask: the hook is told no mode, and a changed call needs "allow".
    agySay(
      redirect
        ? { decision: "allow", overwrite: agyRedirected(redirect) }
        : decision
          ? { decision: "deny", reason: decision.reason }
          : {},
    );
    return;
  }
  if (redirect) {
    // Auto: allowed here, as its copy lands only through Anur. Other modes decide themselves.
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          updatedInput: grok
            ? grokRedirected(raw.tool_input ?? {}, redirect)
            : copilot
              ? copilotRedirected(raw.tool_input ?? {}, redirect)
              : opencode
                ? opencodeRedirected(raw.tool_input ?? {}, redirect)
                : redirected(input.tool_input ?? {}, redirect),
          // Grok and Copilot, whose modes the picker can't show, never ask for it (Harshit, 2026-12-08).
          // Codex takes a changed call only with "allow".
          ...(grok || copilot || opencode || codex || copyAllowed(input.permission_mode)
            ? { permissionDecision: "allow" }
            : {}),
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

/**
 * A doc's working copy, made once, and the text it was made from kept beside it: the
 * merge back needs it to tell the agent's edits from changes the doc has had since.
 */
function makeCopy(copy: { from: string; to: string }, config: HookConfig): void {
  if (existsSync(copy.to)) return;
  mkdirSync(path.dirname(copy.to), { recursive: true });
  // A doc that doesn't exist yet is a new one: there's nothing to copy, and
  // what the agent writes there is added to the folder (15.6).
  if (!existsSync(copy.from)) return;
  copyFileSync(copy.from, copy.to);
  const start = startOf(config, copy.to);
  if (!start) return;
  mkdirSync(path.dirname(start), { recursive: true });
  copyFileSync(copy.to, start);
}

/**
 * A patch (Copilot's edit, Codex's): every file it names is decided as an edit,
 * or a write for one it adds. One refused refuses the patch; docs are pointed at
 * their working copies, made first, and the rest of the patch is unchanged.
 * `input` is the call's input with the patch in it, as its agent sends it.
 */
function patch(
  raw: HookInput,
  text: string,
  config: HookConfig,
  input: (patch: string) => unknown,
): void {
  const cwd = raw.cwd ?? config.folder;
  const files = patchFiles(text);
  const decided = files.map((f) =>
    decide(
      {
        tool_name: f.kind === "Add File" ? "Write" : "Edit",
        tool_input: { file_path: f.file },
        cwd,
      },
      config,
      resolveReal,
    ),
  );
  const refused = decided.find((d) => d && !d.copy) ?? null;
  const to = new Map<string, string>();
  if (!refused)
    for (const [i, d] of decided.entries()) {
      const f = files[i];
      if (!d?.copy || !f) continue;
      to.set(f.file, d.copy.to);
      makeCopy(d.copy, config);
    }
  appendFileSync(
    config.log,
    `${JSON.stringify({
      at: new Date().toISOString(),
      session: raw.session_id ?? null,
      event: "tool",
      toolUse: raw.tool_use_id ?? null,
      tool: raw.tool_name ?? "Edit",
      refused: refused?.reason ?? null,
      ...(to.size > 0 ? { redirected: [...to.values()][0] } : {}),
    })}\n`,
  );
  if (refused || to.size > 0)
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          ...(refused
            ? { permissionDecision: "deny", permissionDecisionReason: refused.reason }
            : // Its copies land only through Anur, as any agent's in auto: never asked.
              { permissionDecision: "allow", updatedInput: input(patchRedirected(text, to)) }),
        },
      }),
    );
}

try {
  main();
} catch (e) {
  // A hook that can't decide refuses: the session's settings mark it onFailure "block".
  process.stderr.write(`Anur's hook failed: ${String(e)}\n`);
  // Antigravity lets a call run when its hook fails, so the refusal is said as a decision.
  if (process.argv[2] === "--agy") {
    process.stdout.write(
      JSON.stringify({ decision: "deny", reason: `Anur's hook failed: ${String(e)}` }),
    );
    process.exit(0);
  }
  process.exit(2);
}
