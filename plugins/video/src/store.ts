/**
 * Where videos are kept: outside the space, so they never land in its git.
 * `<base>/<space folder name>/<page name> <yyyy-mm-dd hhmm>.mp4`, with its
 * script (`.json`) and captions (`.vtt`) beside it.
 */
import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { captionsLength } from "./captions.ts";

export const defaultBase = () => path.join(homedir(), "Movies", "Anur");

/** The folder for one space's videos. */
export const videoFolder = (base: string, space: string) => path.join(base, path.basename(space));

/** A page's name: its file name without `.md`, and nothing a file name can't hold. */
export const pageName = (page: string) =>
  path
    .basename(page, path.extname(page))
    .replace(/[/:\\]/g, "-")
    .trim() || "Page";

const pad = (n: number) => String(n).padStart(2, "0");
export const dated = (d: Date) =>
  `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;

/** A new video's path without its extension, numbered when that minute's name is taken. */
export function newVideoPath(folder: string, page: string, now = new Date()): string {
  const stem = `${pageName(page)} ${dated(now)}`;
  for (let n = 1; ; n++) {
    const p = path.join(folder, n === 1 ? stem : `${stem} ${String(n)}`);
    if (!existsSync(`${p}.mp4`)) return p;
  }
}

/** The same video's script and captions. */
export const beside = (mp4: string, ext: ".json" | ".vtt") => mp4.replace(/\.mp4$/, ext);

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
export const clock = (s: number) => {
  const r = Math.round(s);
  return `${String(Math.floor(r / 60))}:${pad(r % 60)}`;
};

export type Made = { file: string; label: string; detail: string };

/** The videos made in a folder, newest first; a missing folder has none. */
export async function madeBefore(folder: string): Promise<Made[]> {
  const names = await readdir(folder).catch(() => [] as string[]);
  const rows = await Promise.all(
    names
      .filter((n) => n.endsWith(".mp4") && !n.startsWith("."))
      .map(async (n) => {
        const file = path.join(folder, n);
        try {
          const { mtimeMs } = await stat(file);
          const vtt = await readFile(beside(file, ".vtt"), "utf8").catch(() => "");
          const seconds = captionsLength(vtt);
          const d = new Date(mtimeMs);
          const day = `${MONTHS[d.getMonth()] ?? ""} ${String(d.getDate())}`;
          const label = n
            .replace(/ \d{4}-\d{2}-\d{2} \d{4}(?: \d+)?\.mp4$/, "")
            .replace(/\.mp4$/, "");
          return {
            at: mtimeMs,
            row: { file, label, detail: seconds === null ? day : `${clock(seconds)} · ${day}` },
          };
        } catch {
          return null; // Gone since the folder was read.
        }
      }),
  );
  return rows
    .filter((r) => r !== null)
    .sort((a, b) => b.at - a.at)
    .map((r) => r.row);
}
