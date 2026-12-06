import path from "node:path";
import { createInterface } from "node:readline";
import { wiredHost } from "./host-wiring.ts";
import {
  installKiroHook,
  kiroDir,
  kiroHookInstalled,
  kiroHookLeft,
  removeKiroHook,
} from "./kiro-hook.ts";
import type { ToHost, ToMain } from "./protocol.ts";

/**
 * The agent host over stdio, for Anur Connect (34.4): the same host and
 * adapters as the Mac app's, one JSON message a line each way, so Connect
 * runs Claude Code and Kiro with no ACP code of its own.
 *
 *   ANUR_HOST_DIR   where `acp-adapter.js` and `hook.js` are (default: beside this file)
 *   ANUR_USER_DATA  Connect's data folder, for Kiro's guard
 */

const dir = process.env.ANUR_HOST_DIR ?? import.meta.dirname;
const userData = process.env.ANUR_USER_DATA ?? path.join(dir, "..");
// Compiled as one executable (Bun), it runs the adapter and the hook as Bun does.
const nodeEnv: Record<string, string> = process.versions.bun ? { BUN_BE_BUN: "1" } : {};
const hook = path.join(dir, "hook.js");

/**
 * Kiro's guard while Kiro is on in Connect (34.5): Anur for Mac's, when it guards
 * Kiro already and still works; else Connect's own, through this runtime. Off,
 * only Connect's own is taken out.
 */
async function kiroGuard(on: boolean): Promise<void> {
  const kiro = kiroDir(userData);
  const mine = await kiroHookInstalled(kiro, process.execPath, hook, nodeEnv);
  if (!on) {
    if (mine) await removeKiroHook();
    return;
  }
  if (mine || (await kiroHookLeft(kiro, process.execPath, false))) return;
  await installKiroHook(kiro, process.execPath, hook, nodeEnv);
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

const lines = createInterface({ input: process.stdin });
// Connect gone (quit, updated, or crashed): its agents go too, and so does this host.
lines.on("close", () => {
  host.stopAll();
  process.exit(0);
});
lines.on("line", (line) => {
  if (!line.trim()) return;
  try {
    const m = JSON.parse(line) as ToHost | { type: "kiro-guard"; on: boolean };
    if (m.type === "kiro-guard") {
      void kiroGuard(m.on).catch((e: unknown) => {
        process.stderr.write(`Anur couldn't set Kiro's guard: ${String(e)}\n`);
      });
      return;
    }
    host.handle(m);
  } catch (e) {
    process.stderr.write(`Anur's agent host couldn't read a message: ${String(e)}\n`);
  }
});
