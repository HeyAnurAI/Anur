import path from "node:path";
import { createInterface } from "node:readline";
import { wiredHost } from "./host-wiring.ts";
import { COPILOT_HOOK, copilotDir } from "./copilot-hook.ts";
import {
  globalHookInstalled,
  globalHookLeft,
  installGlobalHook,
  removeGlobalHook,
  type GlobalHook,
} from "./global-hook.ts";
import { KIRO_HOOK, kiroDir } from "./kiro-hook.ts";
import type { ToHost, ToMain } from "./protocol.ts";
import { isSpaceMessage, macAppLocks, spaceHost } from "./space-host.ts";

/**
 * The agent host over stdio, for Anur Connect (34.4): the same host and
 * adapters as the Mac app's, one JSON message a line each way, so Connect
 * runs every agent with no ACP code of its own.
 *
 *   ANUR_HOST_DIR   where `acp-adapter.js` and `hook.js` are (default: beside this file)
 *   ANUR_USER_DATA  Connect's data folder, for Kiro's and Copilot's guards, and its chosen folders
 *   ANUR_LOCK_DIR   where folder locks live (default: the Mac app's, so the two never share a folder)
 *
 * A page's folder and doc requests (space-*) are answered here too, with the Mac app's
 * own code (space-host.ts, Design - Web Spaces).
 */

const dir = process.env.ANUR_HOST_DIR ?? import.meta.dirname;
const userData = process.env.ANUR_USER_DATA ?? path.join(dir, "..");
// Compiled as one executable (Bun), it runs the adapter and the hook as Bun does.
const nodeEnv: Record<string, string> = process.versions.bun ? { BUN_BE_BUN: "1" } : {};
const hook = path.join(dir, "hook.js");

/** The agents whose guard is one global hook, each with Anur's folder for it. */
const GLOBAL: Record<string, { spec: GlobalHook; dir: string }> = {
  kiro: { spec: KIRO_HOOK, dir: kiroDir(userData) },
  copilot: { spec: COPILOT_HOOK, dir: copilotDir(userData) },
};

/**
 * An agent's global guard while it's on in Connect (34.5): Anur for Mac's, when it
 * guards the agent already and still works; else Connect's own, through this
 * runtime. Off, only Connect's own is taken out.
 */
async function globalGuard(agent: string, on: boolean): Promise<void> {
  const g = GLOBAL[agent];
  if (!g) return;
  const mine = await globalHookInstalled(g.spec, g.dir, process.execPath, hook, nodeEnv);
  if (!on) {
    if (mine) await removeGlobalHook(g.spec);
    return;
  }
  if (mine || (await globalHookLeft(g.spec, g.dir, process.execPath, false))) return;
  await installGlobalHook(g.spec, g.dir, process.execPath, hook, nodeEnv);
}

const host = wiredHost(
  (m: ToMain) => {
    process.stdout.write(`${JSON.stringify(m)}\n`);
  },
  {
    dir,
    node: process.execPath,
    nodeEnv,
    userData,
    ...(process.env.ANUR_APP_EXEC ? { appExec: process.env.ANUR_APP_EXEC } : {}),
    release: process.env.ANUR_RELEASE === "1",
  },
);

const spaces = spaceHost({
  dataDir: userData,
  lockDir: process.env.ANUR_LOCK_DIR ?? macAppLocks(),
  out: (m) => {
    process.stdout.write(`${JSON.stringify(m)}\n`);
  },
});

const lines = createInterface({ input: process.stdin });
// Connect gone (quit, updated, or crashed): its agents go too, and so does this host.
lines.on("close", () => {
  host.stopAll();
  // Folder locks are let go before exiting, so the Mac app can open them at once.
  void spaces.stopAll().finally(() => process.exit(0));
});
lines.on("line", (line) => {
  if (!line.trim()) return;
  try {
    // "kiro-guard" or "copilot-guard": Connect turned that agent on or off.
    const m = JSON.parse(line) as { type: string; on?: boolean };
    if (isSpaceMessage(m)) {
      void spaces.handle(m).catch((e: unknown) => {
        process.stderr.write(`Anur couldn't answer a page's request: ${String(e)}\n`);
      });
      return;
    }
    if (m.type.endsWith("-guard")) {
      const agent = m.type.slice(0, -"-guard".length);
      void globalGuard(agent, m.on === true).catch((e: unknown) => {
        process.stderr.write(`Anur couldn't set ${agent}'s guard: ${String(e)}\n`);
      });
      return;
    }
    host.handle(m as ToHost);
  } catch (e) {
    process.stderr.write(`Anur's agent host couldn't read a message: ${String(e)}\n`);
  }
});
