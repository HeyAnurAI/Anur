import { stat } from "node:fs/promises";
import path from "node:path";

const isDir = (p: string) =>
  stat(p).then(
    (s) => s.isDirectory(),
    () => false,
  );

/**
 * The folder to open for a Markdown file opened from Finder: one already
 * open that holds it, else the nearest folder above it that Anur has used
 * (it has `.anur`) or that is an Obsidian vault (it has `.obsidian`), else a
 * recent folder that holds it, else its own folder.
 */
export async function folderFor(
  file: string,
  open: readonly string[],
  recent: readonly string[],
  home: string,
): Promise<string> {
  const inside = (dir: string) => file.startsWith(dir + path.sep);
  const deepest = (dirs: readonly string[]) =>
    dirs.filter(inside).sort((a, b) => b.length - a.length)[0];
  const already = deepest(open);
  if (already) return already;
  // Up from the file, stopping below the home folder or at the top of the
  // disk. The home folder is never the one: its own .anur holds the person's
  // decisions for everywhere (18.3), and opening all of it would read every
  // folder in it, the Desktop's too.
  for (
    let dir = path.dirname(file);
    dir !== home && path.dirname(dir) !== dir;
    dir = path.dirname(dir)
  ) {
    if ((await isDir(path.join(dir, ".anur"))) || (await isDir(path.join(dir, ".obsidian"))))
      return dir;
  }
  return deepest(recent) ?? path.dirname(file);
}

/**
 * What Windows hands Anur on its command line to open: Anur links, and files
 * or folders that exist. The Mac hands them over as events instead, so it has none.
 */
export async function argsToOpen(
  argv: readonly string[],
  platform: NodeJS.Platform,
  dev: boolean,
  cwd: string,
): Promise<{ files: string[]; links: string[] }> {
  if (platform !== "win32") return { files: [], links: [] };
  // argv[0] is Anur, and in development argv[1] is the app's own folder.
  const args = argv.slice(dev ? 2 : 1).filter((a) => a && !a.startsWith("-"));
  const links = args.filter((a) => /^anur:\/\//i.test(a));
  const files: string[] = [];
  for (const a of args)
    if (!links.includes(a)) {
      const p = path.resolve(cwd, a);
      if (
        await stat(p).then(
          () => true,
          () => false,
        )
      )
        files.push(p);
    }
  return { files, links };
}
