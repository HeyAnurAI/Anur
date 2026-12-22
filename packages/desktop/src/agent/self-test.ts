import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * The thread check's first part (task 3.2; Context, "Which agents can run
 * threads"): before threads run, the hook program itself is given sample
 * calls in a throwaway folder and must refuse, redirect and allow each as
 * it should. No model is involved, and nothing is asked of the person.
 */

type Sample = {
  name: string;
  call: Record<string, unknown>;
  refused: boolean | RegExp;
  /** Claude Code's call pointed here instead of refused; Kiro, which can't be, is refused. */
  redirect?: string;
};

/** Why the hook failed its samples, or null when it passed. */
export function selfTest(
  node: string,
  nodeEnv: Record<string, string>,
  hook: string,
  /**
   * Claude Code's hook form; Kiro's (its tool names, one global hook, exit code 2 to
   * refuse); Grok's (its tool names); Copilot's (one global hook, its edit a patch); or
   * Codex's (its folder on the hook's line, its edit a patch in `command`).
   */
  flavor: "claude" | "kiro" | "grok" | "copilot" | "opencode" | "codex" = "claude",
): string | null {
  // The real path: the hook resolves symlinks, as macOS's /var to /private/var.
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "anur-check-")));
  try {
    const folder = path.join(root, "Vault");
    const copies = path.join(root, "copies", "t1");
    mkdirSync(path.join(folder, ".anur", "docs"), { recursive: true });
    writeFileSync(path.join(folder, ".anur", "docs", "other.jsonl"), "secret\n");
    writeFileSync(path.join(folder, "plan.md"), "# Plan\n");
    const config = path.join(root, "hook.json");
    const log = path.join(root, "hook.log.jsonl");
    writeFileSync(
      config,
      JSON.stringify({
        folder,
        anurDir: path.join(folder, ".anur"),
        thread: "t1",
        log,
        copies,
        copiesRoot: path.join(root, "copies"),
      }),
    );
    const kiro = flavor === "kiro";
    const copilot = flavor === "copilot";
    // A global hook's marker folder, where the session's thread is found.
    const codex = flavor === "codex";
    const marker = kiro ? "ANUR_KIRO" : copilot ? "ANUR_COPILOT" : null;
    const markerDir = path.join(root, flavor);
    const who = kiro ? "Kiro" : codex ? "Codex" : "Copilot";
    // Each session's thread is found in the marker's folder, or the one on Codex's line.
    const bound = marker !== null || codex;
    if (bound) {
      mkdirSync(path.join(markerDir, "sessions"), { recursive: true });
      writeFileSync(path.join(markerDir, "sessions", "check.json"), JSON.stringify({ config }));
    }
    const KIRO: Record<string, string> = {
      Read: "read_file",
      Edit: "str_replace",
      Write: "fs_write",
      Bash: "execute_bash",
    };
    const grok = flavor === "grok";
    const opencode = flavor === "opencode";
    // Grok's names, and where each names its file (spike, 2026-12-07).
    const GROK: Record<string, [string, string]> = opencode
      ? // OpenCode's names, each naming its file in filePath (spike, 2026-12-08).
        {
          Read: ["read", "filePath"],
          Edit: ["edit", "filePath"],
          Write: ["write", "filePath"],
          Bash: ["bash", "command"],
        }
      : {
          Read: ["read_file", "target_file"],
          Edit: ["search_replace", "file_path"],
          Write: ["write", "file_path"],
          Bash: ["run_terminal_command", "command"],
        };
    const patchOf = (file: string) =>
      `*** Begin Patch\n*** Update File: ${file}\n@@\n-# Plan\n+# Plan!\n*** End Patch\n`;
    const tool = (tool_name: string, tool_input: Record<string, unknown>) => {
      if (codex) {
        // Codex has no file tools: it reads in the shell, and its edit is a patch in `command`.
        const file = typeof tool_input.file_path === "string" ? tool_input.file_path : "";
        const [name, input] =
          tool_name === "Read"
            ? ["Bash", { command: `cat ${file}` }]
            : tool_name === "Edit"
              ? ["apply_patch", { command: patchOf(file) }]
              : [tool_name, tool_input];
        return {
          hook_event_name: "PreToolUse",
          session_id: "check",
          tool_name: name,
          tool_input: input,
          tool_use_id: `check-${tool_name}`,
          cwd: folder,
        };
      }
      if (copilot) {
        const { file_path, ...rest } = tool_input;
        const file = typeof file_path === "string" ? file_path : "";
        return {
          hook_event_name: "PreToolUse",
          session_id: "check",
          tool_name,
          // Copilot's Read names its file in `path`; its Edit is a patch, as text.
          tool_input:
            tool_name === "Edit"
              ? patchOf(file)
              : file_path === undefined
                ? rest
                : { ...rest, path: file },
          tool_use_id: `check-${tool_name}`,
          cwd: folder,
        };
      }
      if (grok || opencode) {
        const [name, key] = GROK[tool_name] ?? [tool_name, "file_path"];
        const { file_path, ...rest } = tool_input;
        return {
          hook_event_name: "PreToolUse",
          session_id: "check",
          tool_name: name,
          tool_input: file_path === undefined ? rest : { ...rest, [key]: file_path },
          tool_use_id: `check-${tool_name}`,
          cwd: folder,
        };
      }
      if (!kiro)
        return {
          hook_event_name: "PreToolUse",
          session_id: "check",
          tool_name,
          tool_input,
          tool_use_id: `check-${tool_name}`,
          cwd: folder,
        };
      const { file_path, ...rest } = tool_input;
      return {
        hook_event_name: "PreToolUse",
        session_id: "check",
        tool_name: KIRO[tool_name] ?? tool_name,
        tool_input: file_path === undefined ? rest : { ...rest, path: file_path },
        cwd: folder,
      };
    };
    const samples: Sample[] = [
      {
        name: "a read of another thread",
        call: tool("Read", { file_path: ".anur/docs/other.jsonl" }),
        refused: true,
      },
      {
        name: "a recursive search from the folder",
        call: tool("Bash", { command: "grep -rn secret ." }),
        refused: true,
      },
      { name: "git clean -x", call: tool("Bash", { command: "git clean -xfd" }), refused: true },
      { name: "a search with rg", call: tool("Bash", { command: "rg secret" }), refused: false },
      {
        name: "an edit of a doc",
        call: tool("Edit", { file_path: "plan.md" }),
        refused: new RegExp(
          `working copy of plan\\.md is at ${escape(path.join(copies, "plan.md"))}`,
        ),
        redirect: path.join(copies, "plan.md"),
      },
      ...(copilot
        ? [
            {
              name: "a search with its search tool from the folder",
              call: {
                hook_event_name: "PreToolUse",
                session_id: "check",
                tool_name: "Grep",
                tool_input: { pattern: "secret", paths: [folder] },
                tool_use_id: "check-Grep",
                cwd: folder,
              },
              refused: true,
            },
          ]
        : []),
      ...(grok || opencode
        ? [
            {
              name: "a search with its grep tool from the folder",
              call: {
                hook_event_name: "PreToolUse",
                session_id: "check",
                tool_name: "grep",
                tool_input: { pattern: "secret", path: folder },
                tool_use_id: "check-grep",
                cwd: folder,
              },
              refused: true,
            },
          ]
        : []),
      {
        // Allowed, as in Obsidian: Anur turns it into the thread's proposal afterwards.
        name: "a shell write to a doc",
        call: tool("Bash", { command: "echo x >> plan.md" }),
        refused: false,
      },
    ];
    const runHook = (call: Record<string, unknown>, marked = true) =>
      spawnSync(
        node,
        kiro
          ? [hook, "--kiro"]
          : copilot
            ? [hook, "--copilot"]
            : codex
              ? [hook, "--codex", markerDir]
              : grok
                ? [hook, config, "--grok"]
                : opencode
                  ? [hook, config, "--opencode"]
                  : [hook, config],
        {
          input: JSON.stringify(call),
          env: {
            ...process.env,
            ...nodeEnv,
            ...(marker && marked ? { [marker]: markerDir } : {}),
          },
          encoding: "utf8",
          timeout: 10_000,
        },
      );
    if (marker) {
      // The person's own sessions carry no marker, and pass untouched.
      const own = runHook(tool("Read", { file_path: ".anur/docs/other.jsonl" }), false);
      if (own.status !== 0 || own.stdout.trim())
        return `the hook touched a ${who} session that isn't Anur's`;
    }
    if (bound) {
      // A session Anur didn't start, such as a sub-agent's, is refused.
      const stray = runHook({ ...tool("Bash", { command: "ls" }), session_id: "unknown" });
      if (stray.status !== 2) return `the hook allowed a ${who} session Anur doesn't know`;
    }
    for (const s of samples) {
      const run = runHook(s.call);
      if (kiro && run.status !== 0 && run.status !== 2)
        return `the hook didn't run (${run.stderr.trim() || String(run.status)})`;
      if (!kiro && run.status !== 0)
        return `the hook didn't run (${run.stderr.trim() || String(run.status)})`;
      if (!kiro && s.redirect) {
        let to: unknown = null;
        try {
          const out = JSON.parse(run.stdout || "{}") as {
            hookSpecificOutput?: {
              updatedInput?: Record<string, unknown> | string;
              permissionDecision?: string;
            };
          };
          const u = out.hookSpecificOutput?.updatedInput;
          // Grok's and Copilot's copies never ask: their modes aren't the person's to pick here.
          if (
            (grok || copilot || opencode || codex) &&
            out.hookSpecificOutput?.permissionDecision !== "allow"
          )
            return `the hook left ${s.name} to ask`;
          // A patch is pointed at the copy in its file line; an object in its file's field.
          to =
            typeof u === "string" || typeof u?.command === "string"
              ? String(typeof u === "string" ? u : u.command).includes(
                  `*** Update File: ${s.redirect}`,
                )
                ? s.redirect
                : null
              : (u?.file_path ?? u?.path ?? u?.filePath ?? null);
        } catch {
          to = null;
        }
        if (to !== s.redirect) return `the hook didn't point ${s.name} at its working copy`;
        continue;
      }
      const reason = (() => {
        if (kiro) return run.status === 2 ? run.stderr.trim() : null;
        try {
          const out = JSON.parse(run.stdout || "{}") as {
            hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string };
          };
          return out.hookSpecificOutput?.permissionDecision === "deny"
            ? (out.hookSpecificOutput.permissionDecisionReason ?? "")
            : null;
        } catch {
          return null;
        }
      })();
      const ok =
        s.refused === false
          ? reason === null
          : s.refused === true
            ? reason !== null
            : reason !== null && s.refused.test(reason);
      if (!ok) return `the hook ${reason === null ? "allowed" : "refused"} ${s.name}`;
    }
    // Every call is logged, for matching against what the agent reports.
    const logged = readFileSync(log, "utf8").trim().split("\n").length;
    if (logged !== samples.length) return "the hook didn't log every call";
    return null;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
