import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { anurAppLink, anurLink, githubRepoOf, type AnurLink } from "@anur/core";
import { findHomes, homeIdOf } from "./homes.ts";

/**
 * Copy Anur link and opening one (see core links/anur-link.ts). A link names
 * the doc's home by its committed ID, so it opens wherever a teammate's copy is.
 */

const isDir = (p: string) =>
  stat(p).then(
    (s) => s.isDirectory(),
    () => false,
  );

/** The doc's home: the deepest folder above it, up to the opened one, holding `.anur/` or `.git`. */
async function homeAbove(root: string, file: string): Promise<string> {
  for (let dir = path.dirname(file); dir.startsWith(root + path.sep); dir = path.dirname(dir))
    if ((await isDir(path.join(dir, ".anur"))) || (await isDir(path.join(dir, ".git")))) return dir;
  return root;
}

/** The GitHub repo a folder is in, "owner/name", from its origin; null when it has none there. */
function repoOf(dir: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("git", ["-C", dir, "remote", "get-url", "origin"], (err, out) => {
      resolve(err ? null : githubRepoOf(out));
    });
  });
}

/**
 * The link to `rel` (a path from the opened folder `root`), at `heading` when given:
 * the https link, or with `form` "app" the anur://open that its page hands the app.
 */
export async function linkTo(
  root: string,
  rel: string,
  heading: string | null,
  form: "web" | "app" = "web",
): Promise<string> {
  const file = path.join(root, rel);
  const home = await homeAbove(root, file);
  const [space, repo] = await Promise.all([homeIdOf(home), repoOf(home)]);
  const inHome = path.relative(home, file).split(path.sep).join("/");
  const link = { space, file: inHome, heading, repo };
  return form === "app" ? anurAppLink(link) : anurLink(link);
}

/** A home's ID as committed, without making one. */
async function idOf(dir: string): Promise<string | null> {
  const id = (await readFile(path.join(dir, ".anur", "home-id"), "utf8").catch(() => "")).trim();
  return id || null;
}

/**
 * Where a link points on this Mac: the home with its ID among `folders` (open
 * ones first, then recent ones) or the homes inside them, and the doc there.
 * `file` is null when the doc has gone, as after a rename: the space opens alone.
 */
export async function findLinked(
  link: AnurLink,
  folders: readonly string[],
): Promise<{ home: string; file: string | null } | null> {
  const found = async (home: string) => {
    const file = path.join(home, ...link.file.split("/"));
    const there = await stat(file).then(
      (s) => s.isFile(),
      () => false,
    );
    return { home, file: there ? file : null };
  };
  const unique = [...new Set(folders)];
  for (const f of unique) if ((await idOf(f)) === link.space) return found(f);
  for (const f of unique)
    for (const h of await findHomes(f).catch(() => [] as string[])) {
      const dir = path.join(f, ...h.split("/"));
      if ((await idOf(dir)) === link.space) return found(dir);
    }
  return null;
}
