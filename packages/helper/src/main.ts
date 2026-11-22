#!/usr/bin/env node
/**
 * The helper: listens on this Mac and opens the map already paired.
 * ANUR_MAP_URL is the one setting for where the map lives. Run by Anur
 * Connect.app (ANUR_HELPER_APP=1), it takes commands on stdin and reports
 * on stdout, one JSON line each; from a terminal (`pnpm map:helper`), it
 * opens the map at once.
 */
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { claudeCode } from "./claude.ts";
import { keptToken } from "./pairing.ts";
import { DEFAULT_PORT } from "./protocol.ts";
import { startHelper } from "./server.ts";

const { origin } = new URL(process.env["ANUR_MAP_URL"] ?? "http://localhost:4390");
const dir =
  process.env["ANUR_MAP_DIR"] ??
  path.join(os.homedir(), "Library", "Application Support", "Anur Connect");
const port = Number(process.env["ANUR_MAP_PORT"] ?? DEFAULT_PORT);
const model = process.env["ANUR_MAP_MODEL"];
const app = process.env["ANUR_HELPER_APP"] === "1";
/** A paired page reconnects by itself within this long; only without one does a new tab open. */
const WAKE_MS = 4_000;

const say = (event: object) => {
  if (app) process.stdout.write(`${JSON.stringify(event)}\n`);
};

/** In Chrome by name: Safari can't reach the helper from a hosted page. */
function openMap(link: string) {
  if (process.env["ANUR_MAP_OPEN"] === "0") return;
  execFile("open", ["-a", "Google Chrome", link], (e) => {
    if (e) execFile("open", [link]);
  });
}

// One function, not top-level await: the app packs this into a CommonJS script.
async function main() {
  try {
    const helper = await startHelper({
      dir,
      origin,
      port,
      token: keptToken(dir),
      agent: claudeCode(dir, model ? { model } : {}),
      onStatus: (status) => {
        say({ event: "status", ...status });
      },
    });
    const wake = () => {
      setTimeout(() => {
        if (helper.pages() === 0) openMap(helper.link());
      }, WAKE_MS);
    };
    if (app) {
      say({ event: "ready", origin, port: helper.port });
      wake();
      createInterface({ input: process.stdin }).on("line", (line) => {
        const command = line.trim();
        if (command === "open") openMap(helper.link());
        else if (command === "wake") wake();
      });
      // The app went away: so does the helper.
      process.stdin.on("end", () => {
        void helper.close().then(() => process.exit(0));
      });
    } else {
      const link = helper.link();
      console.log(
        `Anur's map helper is running. Leave this open while you use the map.\n\n${link}\n`,
      );
      console.log("That link pairs one browser, once, within 10 minutes. Ctrl+C stops the helper.");
      openMap(link);
    }
    const quit = () => {
      void helper.close().then(() => process.exit(0));
    };
    process.on("SIGINT", quit);
    process.on("SIGTERM", quit);
  } catch (e) {
    const taken = e instanceof Error && "code" in e && e.code === "EADDRINUSE";
    say({ event: "failed", reason: taken ? "in-use" : String(e) });
    console.error(taken ? `A helper is already running on port ${String(port)}.` : e);
    process.exit(1);
  }
}

void main();
