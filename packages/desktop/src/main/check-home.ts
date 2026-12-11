import { copyFileSync, existsSync, mkdirSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { AGENT_IDS, decisionsOf } from "../shared/agents.ts";

/**
 * A check run (ANUR_SCREENSHOT) never writes the person's home folder
 * (2026-12-11): before any other module loads, `HOME` points at a stand-in,
 * so `os.homedir()`, every agent's user folder, `~/.anur` and every process
 * Anur starts land there. `index.ts` imports this first; a test holds it so.
 */

/** Variables that name a folder under the person's home: each agent's own, and XDG's. */
export const HOME_VARIABLES: readonly string[] = [
  ...new Set(
    AGENT_IDS.flatMap((id) => {
      const e = decisionsOf(id).everywhere;
      return "none" in e || !e.home.env ? [] : [e.home.env];
    }),
  ),
  "XDG_CONFIG_HOME",
];

export type CheckHome = {
  /** The stand-in home. */
  home: string;
  /** Made for this run alone, removed when it quits. */
  throwaway: boolean;
  /** What changes in the environment: a value, or null to unset. */
  env: Record<string, string | null>;
};

/** Where a check run's home is, and what that changes; null outside check mode. */
export function checkHomeFor(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  makeTemp: () => string,
): CheckHome | null {
  if (!env.ANUR_SCREENSHOT) return null;
  const given =
    env.ANUR_CHECK_HOME ?? (env.ANUR_CHECK_PROFILE && path.join(env.ANUR_CHECK_PROFILE, "home"));
  const home = given || makeTemp();
  const out: Record<string, string | null> = {
    HOME: home,
    ...(platform === "win32" ? { USERPROFILE: home } : {}),
    // Where the person's own login shell is read from, for PATH alone (`loginPath`).
    ANUR_REAL_HOME: os.homedir(),
  };
  for (const v of HOME_VARIABLES) out[v] = null;
  return { home, throwaway: !given, env: out };
}

/** The person's environment as it was, for the one thing a check may run as them: a real agent's turn. */
export const realEnv: Readonly<NodeJS.ProcessEnv> = { ...process.env };

export const checkHome: CheckHome | null = applyCheckHome();

function applyCheckHome(): CheckHome | null {
  const c = checkHomeFor(process.env, process.platform, () =>
    mkdtempSync(path.join(os.tmpdir(), "anur-check-home-")),
  );
  if (!c) return null;
  mkdirSync(c.home, { recursive: true });
  // Git's name and email, so commits and whose-file reads work as for the person.
  const gitconfig = path.join(os.homedir(), ".gitconfig");
  const there = path.join(c.home, ".gitconfig");
  if (existsSync(gitconfig) && !existsSync(there)) copyFileSync(gitconfig, there);
  for (const [k, v] of Object.entries(c.env)) {
    if (v === null) Reflect.deleteProperty(process.env, k);
    else process.env[k] = v;
  }
  return c;
}
