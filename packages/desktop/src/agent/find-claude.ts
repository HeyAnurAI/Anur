import { execFile } from "node:child_process";
import { access, constants } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * The person's own Claude Code and their shell's PATH. An app opened from
 * the Dock doesn't get the PATH a terminal has, so both are read from a
 * login shell; the adapter is then told which `claude` to run, because
 * otherwise it runs the copy bundled in its SDK (spike, 2026-11-17).
 */

const run = (file: string, args: string[], timeout = 8000, env?: NodeJS.ProcessEnv) =>
  new Promise<string>((resolve, reject) => {
    execFile(file, args, { timeout, encoding: "utf8", env }, (err, stdout) => {
      if (err) reject(new Error(err.message));
      else resolve(stdout);
    });
  });

const executable = async (p: string) => {
  try {
    await access(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

/**
 * The PATH the person's login shell sets, falling back to this process's.
 * Windows hands every program the same PATH, however it was opened.
 */
export async function loginPath(platform: NodeJS.Platform = process.platform): Promise<string> {
  if (platform === "win32") return process.env.PATH ?? "";
  const shell = process.env.SHELL ?? "/bin/zsh";
  try {
    // A check run's home is a stand-in (main/check-home.ts): the person's PATH is read from their own.
    const real = process.env.ANUR_REAL_HOME;
    const out = await run(
      shell,
      ["-ilc", 'printf "__ANUR__%s__ANUR__" "$PATH"'],
      8000,
      real ? { ...process.env, HOME: real } : undefined,
    );
    const m = /__ANUR__(.*)__ANUR__/s.exec(out);
    if (m?.[1]) return m[1];
  } catch {
    // An unusual shell setup: keep this process's PATH.
  }
  return process.env.PATH ?? "/usr/bin:/bin";
}

/**
 * Every place `claude` may be, likeliest first. On Windows only the program
 * itself counts: a `.cmd` beside it can't be started without a shell. Its two
 * installers' own folders are looked in by name, because Anur keeps the PATH
 * it was opened with: one installed while Anur is open isn't on it yet.
 */
export function claudeCandidates(
  pathEnv: string,
  home: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  if (platform === "win32") {
    const p = path.win32;
    return [
      ...pathEnv
        .split(p.delimiter)
        .filter(Boolean)
        .map((d) => p.join(d, "claude.exe")),
      p.join(home, ".local", "bin", "claude.exe"),
      // Where WinGet links a program it installed for one account.
      ...(env.LOCALAPPDATA
        ? [p.join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links", "claude.exe")]
        : []),
    ];
  }
  const p = path.posix;
  return [
    ...pathEnv
      .split(p.delimiter)
      .filter(Boolean)
      .map((d) => p.join(d, "claude")),
    p.join(home, ".local", "bin", "claude"),
    p.join(home, ".claude", "local", "claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
  ];
}

/**
 * Where npm leaves Claude Code on Windows: a `claude.cmd`, in a PATH folder
 * or npm's own. Anur can't start it, so it is named and never run.
 */
export function npmClaudeCandidates(
  pathEnv: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const p = path.win32;
  return [
    ...pathEnv
      .split(p.delimiter)
      .filter(Boolean)
      .map((d) => p.join(d, "claude.cmd")),
    ...(env.APPDATA ? [p.join(env.APPDATA, "npm", "claude.cmd")] : []),
  ];
}

/** One look for Claude Code: the program, an npm copy Anur can't start, and every place looked. */
export type ClaudeLook = { claude: string | null; npm: string | null; looked: string[] };

export async function lookForClaude(
  pathEnv: string,
  platform: NodeJS.Platform = process.platform,
): Promise<ClaudeLook> {
  const forced = process.env.ANUR_CLAUDE;
  if (forced)
    return { claude: (await executable(forced)) ? forced : null, npm: null, looked: [forced] };
  const looked = claudeCandidates(pathEnv, os.homedir(), platform);
  for (const c of looked) if (await executable(c)) return { claude: c, npm: null, looked };
  if (platform === "win32")
    for (const c of npmClaudeCandidates(pathEnv))
      if (await executable(c)) return { claude: null, npm: c, looked };
  return { claude: null, npm: null, looked };
}

/** Where `claude` is, or null when it isn't installed. */
export async function findClaude(pathEnv: string): Promise<string | null> {
  return (await lookForClaude(pathEnv)).claude;
}

/**
 * Where Git for Windows keeps `bash.exe`, likeliest first. A thread's agent
 * runs its commands there: Anur's guard reads commands as that shell does.
 */
export function gitBashCandidates(pathEnv: string, env: NodeJS.ProcessEnv = process.env): string[] {
  const p = path.win32;
  const roots = [
    env.ProgramFiles,
    env["ProgramFiles(x86)"],
    env.LOCALAPPDATA && p.join(env.LOCALAPPDATA, "Programs"),
  ];
  return [
    ...(env.CLAUDE_CODE_GIT_BASH_PATH ? [env.CLAUDE_CODE_GIT_BASH_PATH] : []),
    // git.exe is on the PATH from Git\cmd; bash.exe is beside it in Git\bin.
    ...pathEnv
      .split(p.delimiter)
      .filter((d) => /\\git\\cmd\\?$/i.test(d))
      .map((d) => p.join(d, "..", "bin", "bash.exe")),
    ...roots.filter((r): r is string => !!r).map((r) => p.join(r, "Git", "bin", "bash.exe")),
  ];
}

/** Git for Windows' `bash.exe`, or null when it isn't installed. */
export async function findGitBash(pathEnv: string): Promise<string | null> {
  for (const c of gitBashCandidates(pathEnv)) if (await executable(c)) return c;
  return null;
}

export async function claudeVersion(claude: string): Promise<string | null> {
  try {
    return /\d+\.\d+\.\d+/.exec(await run(claude, ["--version"]))?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Where `kiro-cli` is, or null when Kiro CLI isn't installed. Never on
 * Windows: Anur's guard for Kiro is a shell script Kiro runs itself.
 */
export async function findKiro(
  pathEnv: string,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  if (platform === "win32") return null;
  const forced = process.env.ANUR_KIRO_CLI;
  if (forced) return (await executable(forced)) ? forced : null;
  const candidates = [
    ...pathEnv
      .split(path.delimiter)
      .filter(Boolean)
      .map((d) => path.join(d, "kiro-cli")),
    path.join(os.homedir(), ".local", "bin", "kiro-cli"),
    "/opt/homebrew/bin/kiro-cli",
    "/usr/local/bin/kiro-cli",
  ];
  for (const c of candidates) if (await executable(c)) return c;
  return null;
}

/** "kiro-cli 3.5.0" → "3.5.0". */
export const kiroVersion = claudeVersion;

/** Where `grok` is, or null when Grok isn't installed. Never on Windows: not tried there yet. */
export async function findGrok(
  pathEnv: string,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  if (platform === "win32") return null;
  const forced = process.env.ANUR_GROK_CLI;
  if (forced) return (await executable(forced)) ? forced : null;
  const candidates = [
    ...pathEnv
      .split(path.delimiter)
      .filter(Boolean)
      .map((d) => path.join(d, "grok")),
    path.join(os.homedir(), ".local", "bin", "grok"),
    path.join(os.homedir(), ".grok", "bin", "grok"),
    "/opt/homebrew/bin/grok",
    "/usr/local/bin/grok",
  ];
  for (const c of candidates) if (await executable(c)) return c;
  return null;
}

/** "grok 2.0.15 (f5c6f2a85b5a, public 1.0.106)" → "2.0.15". */
export const grokVersion = claudeVersion;

/** Where `copilot` (GitHub Copilot CLI) is, or null when it isn't installed. Never on Windows: not tried there yet. */
export async function findCopilot(
  pathEnv: string,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  if (platform === "win32") return null;
  const forced = process.env.ANUR_COPILOT_CLI;
  if (forced) return (await executable(forced)) ? forced : null;
  const candidates = [
    ...pathEnv
      .split(path.delimiter)
      .filter(Boolean)
      .map((d) => path.join(d, "copilot")),
    path.join(os.homedir(), ".local", "bin", "copilot"),
    "/opt/homebrew/bin/copilot",
    "/usr/local/bin/copilot",
  ];
  for (const c of candidates) if (await executable(c)) return c;
  return null;
}

/** "GitHub Copilot CLI 1.0.122." → "1.0.122". */
export const copilotVersion = claudeVersion;

/** Where `opencode` is, or null when it isn't installed. Never on Windows: not tried there yet. */
export async function findOpencode(
  pathEnv: string,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  if (platform === "win32") return null;
  const forced = process.env.ANUR_OPENCODE_CLI;
  if (forced) return (await executable(forced)) ? forced : null;
  const candidates = [
    ...pathEnv
      .split(path.delimiter)
      .filter(Boolean)
      .map((d) => path.join(d, "opencode")),
    path.join(os.homedir(), ".opencode", "bin", "opencode"),
    path.join(os.homedir(), ".local", "bin", "opencode"),
    "/opt/homebrew/bin/opencode",
    "/usr/local/bin/opencode",
  ];
  for (const c of candidates) if (await executable(c)) return c;
  return null;
}

/** "1.19.6" → "1.19.6". */
export const opencodeVersion = claudeVersion;

/** Where `codex` is, or null when it isn't installed. Never on Windows: not tried there yet. */
export async function findCodex(
  pathEnv: string,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  if (platform === "win32") return null;
  const forced = process.env.ANUR_CODEX_CLI;
  if (forced) return (await executable(forced)) ? forced : null;
  const candidates = [
    ...pathEnv
      .split(path.delimiter)
      .filter(Boolean)
      .map((d) => path.join(d, "codex")),
    path.join(os.homedir(), ".local", "bin", "codex"),
    "/opt/homebrew/bin/codex",
    "/usr/local/bin/codex",
  ];
  for (const c of candidates) if (await executable(c)) return c;
  return null;
}

/** "codex-cli 0.174.0" → "0.174.0". */
export const codexVersion = claudeVersion;

/** Where `agy` (Google's Antigravity CLI) is, or null when it isn't installed. Never on Windows: not tried there yet. */
export async function findAgy(
  pathEnv: string,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  if (platform === "win32") return null;
  const forced = process.env.ANUR_AGY_CLI;
  if (forced) return (await executable(forced)) ? forced : null;
  const candidates = [
    ...pathEnv
      .split(path.delimiter)
      .filter(Boolean)
      .map((d) => path.join(d, "agy")),
    path.join(os.homedir(), ".local", "bin", "agy"),
    "/opt/homebrew/bin/agy",
    "/usr/local/bin/agy",
  ];
  for (const c of candidates) if (await executable(c)) return c;
  return null;
}

/** "1.6.4" → "1.6.4". */
export const agyVersion = claudeVersion;
