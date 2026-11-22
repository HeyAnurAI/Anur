#!/usr/bin/env node
/**
 * `pnpm map:helper`: listens on this Mac and opens the map already paired.
 * ANUR_MAP_URL is the one setting for where the map lives.
 */
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { claudeCode } from "./claude.ts";
import { keptToken } from "./pairing.ts";
import { DEFAULT_PORT } from "./protocol.ts";
import { startHelper } from "./server.ts";

const { origin } = new URL(process.env["ANUR_MAP_URL"] ?? "http://localhost:4390");
const dir =
  process.env["ANUR_MAP_DIR"] ??
  path.join(os.homedir(), "Library", "Application Support", "Anur Map Helper");
const port = Number(process.env["ANUR_MAP_PORT"] ?? DEFAULT_PORT);
const model = process.env["ANUR_MAP_MODEL"];

try {
  const helper = await startHelper({
    dir,
    origin,
    port,
    token: keptToken(dir),
    agent: claudeCode(dir, model ? { model } : {}),
  });
  const link = helper.link();
  console.log(`Anur's map helper is running. Leave this open while you use the map.\n\n${link}\n`);
  console.log("That link pairs one browser, once, within 10 minutes. Ctrl+C stops the helper.");
  if (process.env["ANUR_MAP_OPEN"] !== "0")
    // Chrome by name: Safari can't reach the helper from a hosted page.
    execFile("open", ["-a", "Google Chrome", link], (e) => {
      if (e) console.log("Open that link in Chrome.");
    });
  const quit = () => {
    void helper.close().then(() => process.exit(0));
  };
  process.on("SIGINT", quit);
  process.on("SIGTERM", quit);
} catch (e) {
  const taken = e instanceof Error && "code" in e && e.code === "EADDRINUSE";
  console.error(taken ? `A helper is already running on port ${String(port)}.` : e);
  process.exit(1);
}
