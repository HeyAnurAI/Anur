import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";
import { ensureMeaningModel } from "./scripts/meaning-model.mjs";

const root = path.resolve(import.meta.dirname, "..", "..");

/**
 * Excalidraw draws in its own fonts, which it fetches from a CDN unless they
 * sit beside the page. Copied into the renderer's public folder (not checked
 * in), the Latin ones only: Xiaolai, for Chinese script, alone is 12 MB.
 */
const EXCALIDRAW_FONTS = [
  "Excalifont",
  "Virgil",
  "Nunito",
  "Cascadia",
  "Lilita",
  "ComicShanns",
  "Liberation",
  "Assistant",
];
function excalidrawFonts() {
  const from = path.resolve(
    import.meta.dirname,
    "node_modules/@excalidraw/excalidraw/dist/prod/fonts",
  );
  const to = path.resolve(import.meta.dirname, "src/renderer/public/excalidraw/fonts");
  return {
    name: "anur-excalidraw-fonts",
    buildStart() {
      for (const f of EXCALIDRAW_FONTS)
        if (existsSync(path.join(from, f)))
          cpSync(path.join(from, f), path.join(to, f), { recursive: true });
    },
  };
}

/**
 * Codex's ACP adapter, carried in out/ beside Claude Code's. It is one file
 * already, with a `require` of its own that the build's would clash with, so it
 * goes in as it is. It runs the person's own Codex, never one of its own.
 */
function codexAcpAdapter() {
  return {
    name: "anur-codex-acp-adapter",
    generateBundle(this: { emitFile(file: Record<string, unknown>): string }) {
      this.emitFile({
        type: "asset",
        fileName: "codex-acp-adapter.js",
        source: readFileSync(
          path.resolve(
            import.meta.dirname,
            "node_modules/@agentclientprotocol/codex-acp/dist/index.js",
          ),
        ),
      });
    },
  };
}

/** Search by meaning's model, fetched once and checked by its hashes before main builds. */
function meaningModel() {
  return {
    name: "anur-meaning-model",
    async buildStart() {
      await ensureMeaningModel();
    },
  };
}

/**
 * What this build was made from, for Anur Dev's status bar: how many commits
 * its branch has, the newest one, and the branch. Null outside git.
 */
function builtFrom(): { count: number; commit: string; subject: string; branch: string } | null {
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  try {
    return {
      count: Number(git("rev-list", "--count", "HEAD")),
      commit: git("rev-parse", "--short=7", "HEAD"),
      subject: git("log", "-1", "--format=%s"),
      branch: git("rev-parse", "--abbrev-ref", "HEAD"),
    };
  } catch {
    return null;
  }
}

// electron-vite leaves code unminified; minified, the app's code is about half
// the size and starts faster. Stack traces in the logs show short names.
export default defineConfig({
  // Main bundles its dependencies, @anur/core's TypeScript source included.
  // The agent host, the index and meaning processes and the hook are entries of their own:
  // the host, the index and meaning run in a utilityProcess, and the hook is run by Claude Code with Electron as Node.
  main: {
    plugins: [meaningModel(), codexAcpAdapter()],
    define: { __ANUR_BUILD__: JSON.stringify(builtFrom()) },
    build: {
      minify: true,
      externalizeDeps: false,
      rolldownOptions: {
        input: {
          index: path.resolve(import.meta.dirname, "src/main/index.ts"),
          "agent-host": path.resolve(import.meta.dirname, "src/agent/host-process.ts"),
          "index-process": path.resolve(import.meta.dirname, "src/main/index-process/entry.ts"),
          "meaning-process": path.resolve(import.meta.dirname, "src/main/meaning/entry.ts"),
          // anur-system, run by the task hooks in Claude Code with Electron as Node (group 21).
          "system-cli": path.resolve(import.meta.dirname, "../system/src/cli.ts"),
          hook: path.resolve(import.meta.dirname, "src/agent/hook.ts"),
          "mcp-server": path.resolve(import.meta.dirname, "src/agent/mcp-server.ts"),
          // The ACP adapter, bundled whole, so the packaged app carries it in out/.
          "acp-adapter": path.resolve(
            import.meta.dirname,
            "node_modules/@agentclientprotocol/claude-agent-acp/dist/index.js",
          ),
        },
      },
    },
  },
  // A sandboxed preload can't load modules, so it is one CommonJS file.
  preload: {
    build: {
      minify: true,
      externalizeDeps: false,
      rolldownOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
    },
  },
  renderer: {
    plugins: [react(), excalidrawFonts()],
    publicDir: path.resolve(import.meta.dirname, "src/renderer/public"),
    // brand/tokens.css lives at the repo root.
    server: { fs: { allow: [root] } },
    build: { minify: true },
  },
});
