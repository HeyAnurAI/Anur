/**
 * The Mac app's own agent host, for Anur Connect to run every agent the same
 * way (34.11): `host-stdio.ts` compiled by Bun into one executable for Apple
 * silicon, and the two scripts it runs with it, Claude Code's ACP adapter and
 * Anur's hook, beside it. Anur Connect supports Apple silicon only, as Anur
 * for Mac does (Harshit, 2026-12-06).
 *
 *   import { buildHost } from "./build-host.mjs"; buildHost(dir)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const desktop = path.resolve(here, "..", "..", "desktop");

/** The file Connect runs, the folder it's in, and the two scripts beside it. */
export const HOST = { dir: "host", file: "anur-agent-host" };

export function buildHost(dir) {
  try {
    execFileSync("bun", ["--version"], { stdio: "ignore" });
  } catch {
    throw new Error("Anur Connect's agent host is built with Bun: install it from https://bun.sh");
  }
  mkdirSync(dir, { recursive: true });
  const bun = (args) => execFileSync("bun", ["build", ...args], { cwd: desktop, stdio: "inherit" });
  bun([
    "src/agent/host-stdio.ts",
    "--compile",
    "--target=bun-darwin-arm64",
    "--outfile",
    path.join(dir, HOST.file),
  ]);
  bun([
    "node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js",
    "--target=bun",
    "--outfile",
    path.join(dir, "acp-adapter.js"),
  ]);
  bun(["src/agent/hook.ts", "--target=bun", "--outfile", path.join(dir, "hook.js")]);
}
