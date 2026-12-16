import { app, utilityProcess } from "electron";
import { realEnv } from "../check-home.ts";
import type { ToMain } from "../../agent/protocol.ts";
import type { HostLink } from "./hub.ts";

/**
 * The Mac app's way to the agent host: its own utilityProcess, so an agent that
 * hangs or crashes never takes main with it.
 */
export function electronHost(entry: string): () => HostLink {
  return () => {
    const proc = utilityProcess.fork(entry, [], {
      serviceName: "Anur agent host",
      stdio: "pipe",
      // Where agents' own files live, such as Kiro's session bindings.
      // The app itself, not the host's helper: hooks installed in agents name main's.
      env: {
        // A check run's real agent turn (ANUR_SCREENSHOT_SAY, or an app eval's ANUR_CHECK_REAL_AGENT)
        // runs as the person, signed in; everything else keeps its stand-in home (main/check-home.ts).
        ...(process.env.ANUR_SCREENSHOT &&
        (process.env.ANUR_SCREENSHOT_SAY || process.env.ANUR_CHECK_REAL_AGENT)
          ? realEnv
          : process.env),
        ANUR_USER_DATA: app.getPath("userData"),
        ANUR_APP_EXEC: process.execPath,
        // Named "Anur" only when it's the released app (main's isRelease).
        ANUR_RELEASE: app.getName() === "Anur" ? "1" : "",
      },
    });
    proc.stdout?.on("data", (d: Buffer) => {
      process.stdout.write(`[agent host] ${d.toString()}`);
    });
    proc.stderr?.on("data", (d: Buffer) => {
      process.stderr.write(`[agent host] ${d.toString()}`);
    });
    return {
      post: (m) => {
        proc.postMessage(m);
      },
      onMessage: (listen) => {
        proc.on("message", (m: ToMain) => {
          listen(m);
        });
      },
      onExit: (listen) => {
        proc.on("exit", listen);
      },
      kill: () => {
        proc.kill();
      },
      get pid() {
        return proc.pid ?? null;
      },
    };
  };
}
