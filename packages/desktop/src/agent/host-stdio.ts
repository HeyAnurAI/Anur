import path from "node:path";
import { createInterface } from "node:readline";
import { wiredHost } from "./host-wiring.ts";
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
const host = wiredHost(
  (m: ToMain) => {
    process.stdout.write(`${JSON.stringify(m)}\n`);
  },
  {
    dir,
    // Compiled as one executable (Bun), it runs the adapter and the hook as Bun does.
    node: process.execPath,
    nodeEnv: process.versions.bun ? { BUN_BE_BUN: "1" } : {},
    userData: process.env.ANUR_USER_DATA ?? path.join(dir, ".."),
    ...(process.env.ANUR_APP_EXEC ? { appExec: process.env.ANUR_APP_EXEC } : {}),
    release: process.env.ANUR_RELEASE === "1",
  },
);

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  try {
    host.handle(JSON.parse(line) as ToHost);
  } catch (e) {
    process.stderr.write(`Anur's agent host couldn't read a message: ${String(e)}\n`);
  }
});
