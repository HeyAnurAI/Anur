import path from "node:path";
import { wiredHost } from "./host-wiring.ts";
import type { ToHost, ToMain } from "./protocol.ts";

/**
 * The agent host's utilityProcess entry (Architecture, "Processes"): it
 * wires an `AgentHost` to main's port, with every agent Anur can drive.
 * Claude Code's ACP adapter and the hook are built beside it in `out/main/`,
 * so the packaged app carries both (3.14), and run with Electron as Node.
 */

const here = import.meta.dirname;
const port = process.parentPort;
const host = wiredHost(
  (m: ToMain) => {
    port.postMessage(m);
  },
  {
    dir: here,
    node: process.execPath,
    nodeEnv: { ELECTRON_RUN_AS_NODE: "1" },
    // Main names the app's data folder: Anur's and Anur Dev's differ.
    userData: process.env.ANUR_USER_DATA ?? path.join(here, ".."),
    ...(process.env.ANUR_APP_EXEC ? { appExec: process.env.ANUR_APP_EXEC } : {}),
    release: process.env.ANUR_RELEASE === "1",
  },
);

port.on("message", (e: { data: ToHost }) => {
  host.handle(e.data);
});
