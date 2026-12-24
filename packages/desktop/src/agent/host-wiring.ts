import path from "node:path";
import adapterPackage from "@agentclientprotocol/claude-agent-acp/package.json" with { type: "json" };
import codexAdapterPackage from "@agentclientprotocol/codex-acp/package.json" with { type: "json" };
import { agy, claudeCode, codex, copilot, grok, kiro, opencode } from "./adapters.ts";
import { agyDir, agyGuarded } from "./agy-hook.ts";
import { codexDir } from "./codex-hooks.ts";
import { copilotDir, copilotGuarded } from "./copilot-hook.ts";
import {
  agyVersion,
  claudeVersion,
  codexVersion,
  copilotVersion,
  findAgy,
  findClaude,
  findCodex,
  findCopilot,
  findGitBash,
  findOpencode,
  opencodeVersion,
  findGrok,
  findKiro,
  grokVersion,
  kiroVersion,
  loginPath,
} from "./find-claude.ts";
import { kiroDir, kiroGuarded } from "./kiro-hook.ts";
import { AgentHost } from "./host.ts";
import type { ToMain } from "./protocol.ts";

/**
 * The agent host with every agent Anur can drive, for whichever process
 * carries it: the Mac app's utilityProcess (`host-process.ts`) or Anur
 * Connect's stdio host (`host-stdio.ts`). One wiring, so the web and the Mac
 * run agents the same way (34.4).
 */
export function wiredHost(
  send: (m: ToMain) => void,
  at: {
    /** Where `acp-adapter.js`, `codex-acp-adapter.js` and `hook.js` are built. */
    dir: string;
    /** The program that runs them as Node, and what it needs in its environment. */
    node: string;
    nodeEnv: Record<string, string>;
    /** The app's data folder: Kiro's guard is kept in it. */
    userData: string;
    /** The app the Kiro hook names, when it isn't `node`. */
    appExec?: string;
    release: boolean;
  },
): AgentHost {
  const hook = path.join(at.dir, "hook.js");
  const kiroFolder = kiroDir(at.userData);
  return new AgentHost(send, {
    node: at.node,
    nodeEnv: at.nodeEnv,
    hook,
    adapters: {
      "claude-code": claudeCode({
        node: at.node,
        nodeEnv: at.nodeEnv,
        adapter: path.join(at.dir, "acp-adapter.js"),
        adapterVersion: adapterPackage.version,
        locate: async () => {
          const pathEnv = await loginPath();
          const claude = await findClaude(pathEnv);
          return { claude, version: claude ? await claudeVersion(claude) : null, path: pathEnv };
        },
        gitBash: findGitBash,
      }),
      kiro: kiro({
        dir: kiroFolder,
        locate: async () => {
          const pathEnv = await loginPath();
          const found = await findKiro(pathEnv);
          return { kiro: found, version: found ? await kiroVersion(found) : null, path: pathEnv };
        },
        // The guard runs the hook as this host does: Electron's way in the app, Bun's in Connect.
        hookInstalled: () =>
          kiroGuarded(kiroFolder, at.appExec ?? at.node, hook, at.release, at.nodeEnv),
      }),
      copilot: copilot({
        dir: copilotDir(at.userData),
        locate: async () => {
          const pathEnv = await loginPath();
          const found = await findCopilot(pathEnv);
          return {
            copilot: found,
            version: found ? await copilotVersion(found) : null,
            path: pathEnv,
          };
        },
        hookInstalled: () =>
          copilotGuarded(
            copilotDir(at.userData),
            at.appExec ?? at.node,
            hook,
            at.release,
            at.nodeEnv,
          ),
      }),
      opencode: opencode({
        dir: path.join(at.userData, "opencode"),
        // The Mac app's copies are in its data (threads.ts); Connect's are inside the folder.
        copiesRoot: path.join(at.userData, "agent", "copies"),
        locate: async () => {
          const pathEnv = await loginPath();
          const found = await findOpencode(pathEnv);
          return {
            opencode: found,
            version: found ? await opencodeVersion(found) : null,
            path: pathEnv,
          };
        },
      }),
      codex: codex({
        node: at.node,
        nodeEnv: at.nodeEnv,
        adapter: path.join(at.dir, "codex-acp-adapter.js"),
        adapterVersion: codexAdapterPackage.version,
        dir: codexDir(at.userData),
        hook,
        // The hook runs as this host runs it: Electron's way in the app, Bun's in Connect.
        hookNode: at.appExec ?? at.node,
        locate: async () => {
          const pathEnv = await loginPath();
          const found = await findCodex(pathEnv);
          return { codex: found, version: found ? await codexVersion(found) : null, path: pathEnv };
        },
      }),
      antigravity: agy({
        dir: agyDir(at.userData),
        locate: async () => {
          const pathEnv = await loginPath();
          const found = await findAgy(pathEnv);
          return { agy: found, version: found ? await agyVersion(found) : null, path: pathEnv };
        },
        hookInstalled: () =>
          agyGuarded(agyDir(at.userData), at.appExec ?? at.node, hook, at.release, at.nodeEnv),
      }),
      grok: grok({
        locate: async () => {
          const pathEnv = await loginPath();
          const found = await findGrok(pathEnv);
          return { grok: found, version: found ? await grokVersion(found) : null, path: pathEnv };
        },
      }),
    },
  });
}
