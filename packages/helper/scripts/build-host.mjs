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
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildAppleHear } from "../../desktop/scripts/apple-hear.mjs";

const here = path.dirname(new URL(import.meta.url).pathname);
const desktop = path.resolve(here, "..", "..", "desktop");
const { adapterFile } = await import(
  pathToFileURL(createRequire(path.join(desktop, "package.json")).resolve("@heyanurai/agents")).href
);

/** The file Connect runs, the folder it's in, and the scripts beside it. */
export const HOST = { dir: "host", file: "anur-agent-host", voice: "voice-host.js" };

/**
 * Voice mode's ONNX runtime, beside the host as the Mac app ships it beside itself:
 * its Apple silicon build only (about 88 MB of its 300). The voice script loads it from here.
 */
function copyOnnx(dir) {
  const node = realpathSync(path.join(desktop, "node_modules", "onnxruntime-node"));
  const common = path.join(path.dirname(node), "onnxruntime-common");
  const into = path.join(dir, "node_modules");
  rmSync(into, { recursive: true, force: true });
  cpSync(common, path.join(into, "onnxruntime-common"), { recursive: true, dereference: true });
  cpSync(node, path.join(into, "onnxruntime-node"), {
    recursive: true,
    dereference: true,
    // Other systems' and chips' builds stay behind.
    filter: (from) => {
      const rel = path.relative(node, from).split(path.sep);
      if (rel[0] !== "bin" || rel.length < 3) return true;
      return rel[2] === "darwin" && (rel.length < 4 || rel[3] === "arm64");
    },
  });
}

/** Every native library under a folder: each is signed before the app, as notarising needs. */
export function nativeFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const at = path.join(dir, name);
    if (statSync(at).isDirectory()) out.push(...nativeFiles(at));
    else if (/\.(node|dylib)$/.test(name)) out.push(at);
  }
  return out;
}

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
  bun([adapterFile("claude-code"), "--target=bun", "--outfile", path.join(dir, "acp-adapter.js")]);
  // Codex's ACP adapter is one file already: carried as it is, as the Mac app carries it.
  copyFileSync(adapterFile("codex"), path.join(dir, "codex-acp-adapter.js"));
  bun(["src/agent/hook.ts", "--target=bun", "--outfile", path.join(dir, "hook.js")]);
  // Anur's tools for a folder's chats, as the Mac app gives its agents (mcp-server.ts).
  bun(["src/agent/mcp-server.ts", "--target=bun", "--outfile", path.join(dir, "mcp-server.js")]);
  // Voice mode for the web map: the Mac app's own, run by the host as a script (voice-stdio.ts).
  bun([
    "src/main/voice/voice-stdio.ts",
    "--target=bun",
    "--external",
    "onnxruntime-node",
    "--outfile",
    path.join(dir, HOST.voice),
  ]);
  copyOnnx(dir);
  // Its captions heard with macOS's own speech model, as the Mac app's (hear-apple.ts).
  buildAppleHear(dir);
}
