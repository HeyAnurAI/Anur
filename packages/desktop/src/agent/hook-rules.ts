import { homedir } from "node:os";
import path from "node:path";
import { denies, type DenyRule } from "./deny-rules.ts";

/**
 * What Anur's hook allows a thread's agent to do (Context, "The person's
 * agent, at full power"). The agent keeps everything it normally has; the
 * hook blocks only where other threads live, and sends every read and edit
 * of a doc to this thread's working copy of it, whose difference from the
 * doc becomes the preview (3.6).
 *
 * Pure, so it is tested without an agent; `hook.ts` runs it for Claude Code.
 */

export type HookConfig = {
  /** The opened folder, as a real path. */
  folder: string;
  /** Its `.anur/`. */
  anurDir: string;
  /**
   * Every home's `.anur/` beneath the folder, its own included (18.15.2):
   * threads live in each doc's home, and none is the agent's to touch.
   */
  anurDirs?: string[];
  thread: string;
  /** Where every call is logged, for the call-matching check (3.2). */
  log: string;
  /** This thread's working copies: each doc at its own path inside. */
  copies: string;
  /** Every thread's working copies; the others' are off limits. */
  copiesRoot: string;
  /** Where each working copy's text as it was made is kept, for merging it back; none where unset. */
  starts?: string;
  /** The person's own deny rules for docs, held to apply to their working copies too (3.3). */
  denies?: DenyRule[];
  /**
   * False where nothing lands a working copy (Anur Connect, Design - Web Spaces): docs
   * are read and edited in place, and only `.anur/` and other threads' copies are held.
   */
  redirect?: boolean;
};

/** Every `.anur/` the agent must leave alone. */
const anurDirsOf = (config: HookConfig) => [config.anurDir, ...(config.anurDirs ?? [])];
const inAnur = (abs: string, config: HookConfig) => anurDirsOf(config).some((d) => inside(abs, d));

/** A refusal, and the working copy to make first when it sends the agent to one. */
export type Decision = { reason: string; copy: { from: string; to: string } | null };

export type ToolCall = {
  tool_name: string;
  tool_input: Record<string, unknown>;
  cwd?: string;
};

/** Kiro's built-in tools, as the Claude Code tools the rules know (its search runs in the shell). */
export function asClaudeCall(call: ToolCall): ToolCall {
  const names: Record<string, string> = {
    read_file: "Read",
    fs_read: "Read",
    fs_write: "Write",
    str_replace: "Edit",
    execute_bash: "Bash",
  };
  const name = names[call.tool_name];
  if (!name) return call;
  const input = { ...call.tool_input };
  if (typeof input.path === "string" && input.file_path === undefined) input.file_path = input.path;
  return { ...call, tool_name: name, tool_input: input };
}

/** Where Grok's file tools name their file (spike, 2026-12-07). */
const GROK_FILE_KEYS = ["file_path", "target_file", "path"] as const;

/**
 * Grok's built-in tools as the Claude Code tools the rules know. Its grep
 * reads dot folders, `.anur/` included, so it's held to the shell's rule for a recursive grep.
 */
export function grokAsClaude(call: ToolCall): ToolCall {
  const input = call.tool_input;
  if (call.tool_name === "grep") {
    const at = typeof input.path === "string" && input.path ? input.path : ".";
    const pattern = typeof input.pattern === "string" ? input.pattern : "";
    const command = `grep -r -e ${sh(pattern)} -- ${sh(at)}`;
    return { ...call, tool_name: "Bash", tool_input: { command } };
  }
  const names: Record<string, string> = {
    read_file: "Read",
    search_replace: "Edit",
    hashline_edit: "Edit",
    write: "Write",
    run_terminal_command: "Bash",
  };
  const name = names[call.tool_name];
  if (!name) return call;
  const key = grokFileKey(input);
  return {
    ...call,
    tool_name: name,
    tool_input: name !== "Bash" && key ? { ...input, file_path: input[key] } : input,
  };
}

/** The field a Grok file tool names its file in, or null. */
export const grokFileKey = (input: Record<string, unknown>) =>
  GROK_FILE_KEYS.find((k) => typeof input[k] === "string") ?? null;

/** Grok's own call pointed at the working copy, in the field it named the file in. */
export function grokRedirected(
  input: Record<string, unknown>,
  copy: string,
): Record<string, unknown> {
  const key = grokFileKey(input);
  return key ? { ...input, [key]: copy } : input;
}

/**
 * Copilot's tools as the Claude Code tools the rules know (spike, 2026-12-08):
 * it sends Claude Code's names, but Read names its file in `path`, and Grep
 * takes `paths` and reads dot folders, `.anur/` included, so it's held to the
 * shell's rule for a recursive grep. Its Edit is a patch, read by `patchFiles`.
 */
export function copilotAsClaude(call: ToolCall): ToolCall {
  const input = call.tool_input;
  if (call.tool_name === "Grep") {
    const paths = Array.isArray(input.paths)
      ? input.paths.filter((p): p is string => typeof p === "string")
      : typeof input.path === "string"
        ? [input.path]
        : [];
    const pattern = typeof input.pattern === "string" ? input.pattern : "";
    const command = `grep -r -e ${sh(pattern)} -- ${(paths.length ? paths : ["."]).map(sh).join(" ")}`;
    return { ...call, tool_name: "Bash", tool_input: { command } };
  }
  if (typeof input.path === "string" && input.file_path === undefined)
    return { ...call, tool_input: { ...input, file_path: input.path } };
  return call;
}

/**
 * OpenCode's tools as the Claude Code tools the rules know (spike, 2026-12-08):
 * read, edit and write name their file in `filePath`; its grep reads dot
 * folders, `.anur/` included, so it's held to the shell's rule for a recursive grep.
 */
export function opencodeAsClaude(call: ToolCall): ToolCall {
  const input = call.tool_input;
  if (call.tool_name === "grep") {
    const at = typeof input.path === "string" && input.path ? input.path : ".";
    const pattern = typeof input.pattern === "string" ? input.pattern : "";
    const command = `grep -r -e ${sh(pattern)} -- ${sh(at)}`;
    return { ...call, tool_name: "Bash", tool_input: { command } };
  }
  const names: Record<string, string> = {
    read: "Read",
    edit: "Edit",
    write: "Write",
    multiedit: "Edit",
    bash: "Bash",
  };
  const name = names[call.tool_name];
  if (!name) return call;
  return {
    ...call,
    tool_name: name,
    tool_input:
      name !== "Bash" && typeof input.filePath === "string"
        ? { ...input, file_path: input.filePath }
        : input,
  };
}

/** OpenCode's call pointed at the working copy, in its `filePath`. */
export const opencodeRedirected = (input: Record<string, unknown>, copy: string) =>
  typeof input.filePath === "string" ? { ...input, filePath: copy } : redirected(input, copy);

/** Copilot's call pointed at the working copy, in the field it named the file in. */
export const copilotRedirected = (input: Record<string, unknown>, copy: string) =>
  typeof input.path === "string" ? { ...input, path: copy } : redirected(input, copy);

/**
 * Antigravity's tools as the Claude Code tools the rules know (spike on agy 1.6.4,
 * 2026-12-24): its file tools name their file in `Path`, its shell's command is
 * `CommandLine`. It has no search tool: it searches in the shell.
 */
export function agyAsClaude(call: ToolCall): ToolCall {
  const input = call.tool_input;
  const names: Record<string, string> = {
    read_file: "Read",
    edit_file: "Edit",
    write_file: "Write",
    run_command: "Bash",
  };
  const name = names[call.tool_name];
  if (!name) return call;
  if (name === "Bash")
    return typeof input.CommandLine === "string"
      ? { ...call, tool_name: name, tool_input: { ...input, command: input.CommandLine } }
      : call;
  return typeof input.Path === "string"
    ? { ...call, tool_name: name, tool_input: { ...input, file_path: input.Path } }
    : call;
}

/** What Antigravity's hook hands back to point a call at the working copy: only the field to change. */
export const agyRedirected = (copy: string) => ({ Path: copy });

const PATCH_FILE = /^\*\*\* (Update File|Add File|Delete File|Move to): (.+)$/;

/** The files a patch (Codex's and Copilot's apply_patch) touches, each as written in it. */
export function patchFiles(patch: string): { kind: string; file: string }[] {
  return patch.split("\n").flatMap((line) => {
    const m = PATCH_FILE.exec(line.trimEnd());
    return m?.[1] && m[2] ? [{ kind: m[1], file: m[2].trim() }] : [];
  });
}

/** The patch with each file named in `to` pointed at its new path; nothing else changes. */
export function patchRedirected(patch: string, to: ReadonlyMap<string, string>): string {
  return patch
    .split("\n")
    .map((line) => {
      const m = PATCH_FILE.exec(line.trimEnd());
      const next = m?.[2] ? to.get(m[2].trim()) : undefined;
      return m && next ? `*** ${m[1] ?? ""}: ${next}` : line;
    })
    .join("\n");
}

const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** Resolve a path the way the design asks: absolute, symlinks followed where they exist. */
export type Resolver = (p: string, cwd: string) => string;

const WINDOWS = path.sep === "\\";

/**
 * A path as Windows names it, from the form Git's bash gives it there:
 * `/c/Users/ana` is `C:\Users\ana`. Any other path is returned as it is.
 */
export function fromBash(p: string, windows = WINDOWS): string {
  if (!windows) return p;
  const drive = /^\/([a-zA-Z])(?:\/(.*))?$/.exec(p);
  return drive?.[1] ? `${drive[1].toUpperCase()}:\\${(drive[2] ?? "").replace(/\//g, "\\")}` : p;
}

/**
 * Text in one form to search for a path in: lower case, and on Windows "/"
 * between parts and `c:` for a drive, however bash or Windows wrote it.
 */
export function oneForm(text: string, windows = WINDOWS): string {
  const t = text.toLowerCase();
  if (!windows) return t;
  return t.replace(/\\+/g, "/").replace(/(^|[\s'"=:;(])\/([a-z])(?=\/|[\s'"]|$)/g, "$1$2:");
}

/** Whether a word in a command can be a path: bash writes one with "/", Windows also with a backslash. */
const pathLike = (w: string) => w === "." || w.includes("/") || (WINDOWS && w.includes("\\"));

const lower = (p: string) => p.toLowerCase();
/** Inside `dir`, ignoring letter case, as the default file systems of macOS and Windows do. */
export const inside = (p: string, dir: string) =>
  lower(p) === lower(dir) || lower(p).startsWith(lower(dir) + path.sep);

const INSTRUCTION_FILES = new Set(["claude.md", "claude.local.md", "agents.md", "gemini.md"]);

/** A doc: a Markdown file in the folder, outside dot-folders, other than agent instruction files. */
export function isDoc(abs: string, folder: string): boolean {
  if (!inside(abs, folder) || !lower(abs).endsWith(".md")) return false;
  const rel = path.relative(folder, abs);
  if (rel.split(path.sep).some((part) => part.startsWith("."))) return false;
  return !INSTRUCTION_FILES.has(lower(path.basename(abs)));
}

/** Tools that only read a file; every other file tool edits. */
const READ_TOOLS = new Set(["Read", "NotebookRead"]);

export const MESSAGES = {
  anur: "Anur: .anur/ holds every other thread and is off limits to this one.",
  recursive:
    "Anur: a recursive read from here would read .anur/, where other threads live. Add --exclude-dir=.anur to grep, which works in any shell, or use rg if you have it: it skips .anur/.",
  searchTool:
    "Anur: your search tool reads .anur/ from here, where other threads live. Search in the shell instead, with grep -r --exclude-dir=.anur, or rg if you have it: it skips .anur/.",
  gitClean:
    "Anur: git clean -x would delete .anur/, where every thread lives. Add -e .anur to keep it.",
  otherCopy: "Anur: that is another thread's working copy, and off limits to this one.",
  searchCopies:
    "Anur: a search from there would read other threads' working copies. Search a folder below it, such as the project you're working in.",
  removeDoc: (rel: string) =>
    `Anur: remove ${rel} with Anur's anur_remove_doc tool instead: it goes to the Trash, and the person can bring it back from the thread. Repoint any links to it first.`,
  powershell:
    "Anur: in a thread, run commands with the Bash tool, which Anur checks before they run. PowerShell is off.",
  ownRule: (rule: string, rel: string) =>
    `Your own settings deny this (${rule}), and that holds for the working copy of ${rel} too.`,
} as const;

/**
 * A call on a doc, pointed at this thread's working copy of it instead: the
 * same tool and arguments, only the path changed. Claude Code runs it there
 * on the first try, under the person's mode as before, so no turn is spent
 * on a refusal and a retry (the first rule: never slower).
 */
export function redirected(input: Record<string, unknown>, copy: string): Record<string, unknown> {
  return input.notebook_path !== undefined
    ? { ...input, notebook_path: copy }
    : { ...input, file_path: copy };
}

/**
 * Whether Anur allows a call it pointed at the working copy: in auto mode only.
 * Auto's own check sometimes gives no verdict and blocks it (2026-12-07); the
 * copy reaches the folder only through Anur's preview and Undo. Other modes decide.
 */
export const copyAllowed = (mode: string | undefined): boolean => mode === "auto";

/** The message that sends the agent to a doc's working copy, for agents whose hooks can't redirect (Kiro). */
/** Where the text a working copy was made from is kept; null where the host keeps none. */
export const startOf = (config: Pick<HookConfig, "copies" | "starts">, copy: string) =>
  config.starts ? path.join(config.starts, path.relative(config.copies, copy)) : null;

export const toCopy = (rel: string, copy: string) =>
  `Anur: in a thread, docs are read and edited in your working copy, never in the folder, so the person can review your edits before they land. Your working copy of ${rel} is at ${copy}. Use that path instead, with the same tool. A new doc written there is added to the folder when your turn ends, so name it by its place in the folder.`;

const refuse = (reason: string): Decision => ({ reason, copy: null });

/** Why the call is refused, or null to let it run. */
export function decide(call: ToolCall, config: HookConfig, resolve: Resolver): Decision | null {
  const cwd = call.cwd ?? config.folder;
  const input = call.tool_input;
  const filePath = input.file_path ?? input.notebook_path;

  // The agent's own file tools.
  if (typeof filePath === "string") {
    const abs = resolve(fromBash(filePath), cwd);
    if (inAnur(abs, config)) return refuse(MESSAGES.anur);
    if (inside(abs, config.copiesRoot) && !inside(abs, config.copies))
      return refuse(MESSAGES.otherCopy);
    // A working copy is held to the person's own rules for the doc it copies.
    if (inside(abs, config.copies) && abs !== config.copies) {
      const rel = path.relative(config.copies, abs);
      const kind = READ_TOOLS.has(call.tool_name) ? "read" : "edit";
      const rule = denies(config.denies ?? [], kind, path.join(config.folder, rel));
      if (rule) return refuse(MESSAGES.ownRule(rule.rule, rel));
    }
    if (config.redirect !== false && isDoc(abs, config.folder)) {
      const rel = path.relative(config.folder, abs);
      const copy = path.join(config.copies, rel);
      return { reason: toCopy(rel, copy), copy: { from: abs, to: copy } };
    }
    return null;
  }

  // Shell commands, where every search runs: Claude Code has no Grep or Glob tool.
  if (call.tool_name === "Bash" && typeof input.command === "string") {
    const reason = decideShell(input.command, config, (p) => resolve(fromBash(p), cwd));
    return reason ? refuse(reason) : null;
  }

  // Windows' other shell, which a thread starts with turned off: the rules
  // above read a command as bash does, and would miss what PowerShell means.
  if (call.tool_name === "PowerShell") return refuse(MESSAGES.powershell);

  // Any other tool, MCP tools included: a string argument pointing into .anur/.
  for (const value of strings(input)) {
    if (value.includes(".anur") && inAnur(resolve(value, cwd), config))
      return refuse(MESSAGES.anur);
    if (namesOtherCopy(value, config)) return refuse(MESSAGES.otherCopy);
  }
  return null;
}

function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  if (v && typeof v === "object") return Object.values(v).flatMap(strings);
  return [];
}

const EXCLUDES_ANUR =
  /--exclude-dir[= ]['"]?\.?\/?\.anur|(?:\s-e|--exclude[= ])\s*['"]?\.?\/?\.anur|:!\.anur/;

export function decideShell(
  cmd: string,
  config: HookConfig,
  resolve: (p: string) => string,
): string | null {
  const excludesAnur = EXCLUDES_ANUR.test(cmd);
  if (/\bgit\s+clean\b/.test(cmd) && /\s-[a-zA-Z]*[xX]/.test(cmd) && !excludesAnur)
    return MESSAGES.gitClean;

  // Removing a doc (30.43): through anur_remove_doc, so it goes to the Trash with Undo.
  // Not where docs are edited in place (Connect), which has no such tool.
  for (const part of config.redirect === false ? [] : cmd.split(/[;&|]+/)) {
    const words = (part.trim().match(/"[^"]*"|'[^']*'|(?:\\ |\S)+/g) ?? []).map((w) =>
      w.replace(/\\ /g, " "),
    );
    if (!/^(rm|unlink|trash)$/.test(words[0] ?? "")) continue;
    const doc = words
      .slice(1)
      .filter((w) => !w.startsWith("-"))
      .map((w) => resolve(w.replace(/^['"]|['"]$/g, "")))
      .find((abs) => isDoc(abs, config.folder));
    if (doc) return MESSAGES.removeDoc(path.relative(config.folder, doc));
  }

  // Other threads' working copies (30.14): named outright, or under a recursive
  // read from a folder that holds them, as "find ~ -exec cat" or "rg secret ~"
  // would be. The path is read as the shell would see it: "~" is home, and
  // "Application\ Support" one word, and $HOME the home folder.
  const plain = cmd
    .replace(/\\ /g, " ")
    .replace(/\$\{HOME\}|\$HOME\b/g, homedir())
    .replace(/(^|[\s'"=])~(?=\/|\s|$)/g, `$1${homedir()}`);
  const listsOnly = /^\s*(du|ls|stat)\b/.test(cmd);
  if (!listsOnly && namesOtherCopy(plain, config)) return MESSAGES.otherCopy;
  const searches =
    /\b[ef]?grep\b[^|;&]*\s-[a-zA-Z]*[rR]/.test(plain) ||
    /\brg\b/.test(plain) ||
    /\bfind\b[^|;&]*(\|\s*xargs\s+\S+|-exec\s+(cat|grep|head|tail|less|sed|awk))/.test(plain);
  if (searches) {
    const roots = plain
      .split(/[\s;|&<>()'"`]+/)
      .filter((w) => !w.startsWith("-") && pathLike(w))
      .map(resolve);
    // The disk's root holds everything, the copies too.
    const holds = (r: string) => r === path.parse(r).root || inside(config.copiesRoot, r);
    if (roots.some(holds)) return MESSAGES.searchCopies;
  }

  // A path into .anur/, named outright; listing its size or entries reads no thread.
  const words = cmd.split(/[\s;|&<>()'"`]+/).filter(Boolean);
  const namesAnur = words.some((w) => w.includes(".anur") && inAnur(resolve(w), config));
  if (namesAnur && !excludesAnur && !/^\s*(du|ls|stat)\b/.test(cmd)) return MESSAGES.anur;

  // A recursive read whose root holds .anur/; rg and git grep honour its ignore files.
  const recursiveGrep = /\b[ef]?grep\b[^|;&]*\s-[a-zA-Z]*[rR]/.test(cmd);
  const rgNoIgnore = /\brg\b[^|;&]*(\s-u+\b|--no-ignore|--hidden\s+-u)/.test(cmd);
  const findReads =
    /\bfind\b[^|;&]*(\|\s*xargs\s+\S+|-exec\s+(cat|grep|head|tail|less|sed|awk))/.test(cmd);
  if ((recursiveGrep || rgNoIgnore || findReads) && !excludesAnur) {
    const roots = words.filter((w) => !w.startsWith("-") && pathLike(w));
    const fromHere = roots.length === 0 ? [resolve(".")] : roots.map(resolve);
    if (fromHere.some((r) => anurDirsOf(config).some((d) => inside(d, r))))
      return MESSAGES.recursive;
  }

  // Writes onto a doc from the shell are not refused: an agent can make them
  // in Obsidian, and Anur turns them into the thread's proposal afterwards.
  return null;
}

/**
 * Whether a command names a path inside another thread's working copies: the
 * copies folder itself, or a thread's folder in it that isn't this one's.
 */
function namesOtherCopy(cmd: string, config: HookConfig): boolean {
  const root = oneForm(config.copiesRoot).replace(/\/+$/, "");
  const own = (
    path.relative(config.copiesRoot, config.copies).split(path.sep)[0] ?? ""
  ).toLowerCase();
  const text = oneForm(cmd);
  for (let at = text.indexOf(root); at >= 0; at = text.indexOf(root, at + root.length)) {
    const rest = text.slice(at + root.length);
    const thread = /^\/([^/\s'"]+)/.exec(rest)?.[1];
    if (!thread || thread !== own) return true;
  }
  return false;
}
