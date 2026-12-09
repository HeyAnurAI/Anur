import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fetchTo, has } from "./fetch-to.ts";
import type { SpeakingPart } from "./parts.ts";
import { PTTS_BUILDS, PTTS_FROM, PTTS_VERSION, SPEAK_VOICE } from "./voice-files.ts";

/**
 * Phonon 31M (65 MB) through its makers' runner, `ptts` (9 MB), both Apache
 * 2.0. The runner writes a whole WAV, so a text is one piece; the page asks
 * for a sentence at a time, which is what makes a reply start at once.
 */
export function phonon(): SpeakingPart {
  const ptts = (dir: string) => path.join(dir, `ptts-${PTTS_VERSION}`, "ptts");
  const say = (dir: string, text: string): Promise<Buffer> => {
    const out = path.join(
      dir,
      `said-${String(Date.now())}-${String(Math.random()).slice(2, 8)}.wav`,
    );
    return new Promise((resolve, reject) => {
      execFile(
        ptts(dir),
        ["--lang", "en", "--quant", "q8", "--voice", SPEAK_VOICE, text, "-o", out],
        // Phonon keeps its model where this says, inside the app's own folder.
        { env: { ...process.env, HF_HOME: path.join(dir, "phonon") }, timeout: 60_000 },
        (err) => {
          if (err) {
            reject(new Error(err.message));
            return;
          }
          void readFile(out)
            .then(resolve, reject)
            .finally(() => void rm(out, { force: true }));
        },
      );
    });
  };
  return {
    name: "phonon-31m-en",
    ready: async (dir, fetching) => {
      if (!(await has(ptts(dir)))) {
        const build = PTTS_BUILDS[process.arch];
        if (!build) throw new Error(`No Phonon runner for ${process.arch}.`);
        fetching();
        const tar = path.join(dir, build.file);
        await fetchTo(PTTS_FROM + build.file, tar, build.sha256);
        const into = path.dirname(ptts(dir));
        await mkdir(into, { recursive: true });
        await new Promise<void>((resolve, reject) => {
          execFile("/usr/bin/tar", ["xzf", tar, "-C", into, "--strip-components", "1"], (err) => {
            if (err) reject(new Error(err.message));
            else resolve();
          });
        });
        await chmod(ptts(dir), 0o755);
        await rm(tar, { force: true });
      }
      // Its first words fetch its model and voice: said to no one now, so the first real reply doesn't wait.
      if (!(await has(path.join(dir, "phonon")))) fetching();
      await say(dir, "Ready.");
    },
    speak: async (dir, text, piece) => {
      piece(await say(dir, text));
    },
  };
}
