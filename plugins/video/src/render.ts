/**
 * The video maker: a folder on this Mac that draws a script's scenes into an
 * MP4 (`plugins/video/kit`). It runs as its own program, so a long render
 * never holds the app up, and says how far it is line by line.
 */
import { spawn } from "node:child_process";
import { access, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { RenderJob } from "./index.ts";

/** Where the video maker lives, beside Anur's voice files. */
export const kitDir = () =>
  path.join(homedir(), "Library", "Application Support", "Anur Desktop", "video-kit");

/** Why a video can't be drawn here, as a sentence; null when the video maker is ready. */
export async function kitMissing(dir = kitDir()): Promise<string | null> {
  try {
    await access(path.join(dir, "render.mjs"));
    await access(path.join(dir, "node_modules", "remotion"));
    return null;
  } catch {
    return "The video maker isn't on this Mac yet.";
  }
}

/** Draws a job with the video maker in `dir`, run by `node` (Anur's own, unless a test says). */
export function renderWithKit(dir = kitDir(), node = process.execPath) {
  return async (job: RenderJob): Promise<void> => {
    const props = path.join(path.dirname(job.out), "props.json");
    await writeFile(
      props,
      JSON.stringify({ script: job.script, timeline: job.timeline, audio: job.audio }),
    );
    await new Promise<void>((resolve, reject) => {
      const child = spawn(node, [path.join(dir, "render.mjs"), props, job.out], {
        cwd: dir,
        // Anur's own program runs the script as plain Node.
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const stop = () => child.kill();
      job.signal.addEventListener("abort", stop, { once: true });
      let rest = "";
      let said = "";
      child.stdout.on("data", (bytes: Buffer) => {
        const lines = (rest + bytes.toString("utf8")).split("\n");
        rest = lines.pop() ?? "";
        for (const line of lines) {
          const m = /^frames (\d+) (\d+)/.exec(line);
          if (m) job.onProgress(Number(m[1]) / Math.max(1, Number(m[2])));
        }
      });
      child.stderr.on("data", (bytes: Buffer) => {
        said = (said + bytes.toString("utf8")).slice(-2000);
      });
      child.on("error", reject);
      child.on("close", (code) => {
        job.signal.removeEventListener("abort", stop);
        if (code === 0) resolve();
        else if (job.signal.aborted) reject(new Error("Stopped."));
        else reject(new Error(said.trim().split("\n").pop() ?? "The video maker stopped."));
      });
    });
  };
}
