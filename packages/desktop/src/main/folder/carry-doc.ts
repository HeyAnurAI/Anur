import { randomBytes } from "node:crypto";
import { copyFile, lstat, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ANUR_DIR, type DocId } from "@anur/core";
import { DocIds } from "../../vault/doc-ids.ts";

/**
 * A doc copied in from another Anur folder brings what Anur keeps on it
 * there: its threads, the section IDs they hang on, inputs, history, map
 * layout and pending edits, from `.anur/docs/<doc>/`, and the snapshots those
 * point to. The ID log's own path lines stay behind: the copy is born here.
 */

const exists = (p: string) =>
  lstat(p).then(
    () => true,
    () => false,
  );

/** The Anur folder a file sits in, nearest first, and its path from there; null outside any. */
export async function anurHomeOf(file: string): Promise<{ anurDir: string; rel: string } | null> {
  let dir = path.dirname(path.resolve(file));
  for (;;) {
    if (await exists(path.join(dir, ANUR_DIR, "docs")))
      return {
        anurDir: path.join(dir, ANUR_DIR),
        rel: path.relative(dir, file).split(path.sep).join("/"),
      };
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/** The doc a path has in an Anur folder, read as it is on disk; null when it has none. */
export async function docIn(anurDir: string, rel: string): Promise<DocId | null> {
  const ids = new DocIds(anurDir, "reader");
  await ids.load();
  try {
    return ids.lookup(rel);
  } catch {
    return null;
  }
}

const DOC_EVENT = /"kind":"doc-(mint|move|orphaned)"/;
const SESSION = /"kind":"session"/;
const HASH = /\b[0-9a-f]{64}\b/g;

async function filesUnder(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await filesUnder(p)));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

/**
 * Copy what `from` keeps on doc `fromDoc` into `to` as doc `toDoc`, an ID
 * that `to` doesn't have yet. Lines naming the old IDs name the new ones.
 * Returns how many threads came along.
 */
export async function copyDocData(
  from: string,
  fromDoc: DocId,
  to: string,
  toDoc: DocId,
): Promise<number> {
  const src = path.join(from, "docs", fromDoc);
  const dst = path.join(to, "docs", toDoc);
  const hashes = new Set<string>();
  // A copy's threads are its own: new IDs, so two copies never answer for one thread.
  const renamed = new Map<string, string>([[fromDoc, toDoc]]);
  for (const t of await readdir(path.join(src, "threads")).catch(() => [] as string[]))
    if (/^t[0-9a-f]{18}$/.test(t)) renamed.set(t, `t${randomBytes(9).toString("hex")}`);
  const swap = (text: string) => {
    let out = text;
    for (const [a, b] of renamed) out = out.split(a).join(b);
    return out;
  };
  for (const file of await filesUnder(src)) {
    const rel = path.relative(src, file);
    const out = path.join(dst, swap(rel));
    await mkdir(path.dirname(out), { recursive: true });
    if (!/\.(jsonl|json)$/.test(file)) {
      await copyFile(file, out);
      continue;
    }
    let text = await readFile(file, "utf8");
    const top = rel.split(path.sep)[0];
    // The copy is born here, and its threads start their own agent sessions,
    // rebuilt from their chat: resuming the original's would merge the two.
    const drop = top === "ids" ? DOC_EVENT : top === "threads" ? SESSION : null;
    if (drop)
      text = text
        .split("\n")
        .filter((l) => !drop.test(l))
        .join("\n");
    text = swap(text);
    for (const h of text.match(HASH) ?? []) hashes.add(h);
    if (text.trim()) await writeFile(out, text);
  }
  // The content those lines point to, by hash: once in each folder.
  for (const h of hashes) {
    const s = path.join(from, "snapshots", h);
    const d = path.join(to, "snapshots", h);
    if ((await exists(s)) && !(await exists(d))) {
      await mkdir(path.dirname(d), { recursive: true });
      await copyFile(s, d);
    }
  }
  return (await readdir(path.join(dst, "threads")).catch(() => [])).length;
}

/** Docs inside a copied folder, by their path from it; a file copied alone is itself. */
export async function docsIn(src: string): Promise<string[]> {
  const s = await lstat(src).catch(() => null);
  if (!s) return [];
  if (!s.isDirectory()) return /\.(md|markdown)$/i.test(src) ? [""] : [];
  return (await filesUnder(src))
    .map((f) => path.relative(src, f).split(path.sep).join("/"))
    .filter((f) => /\.(md|markdown)$/i.test(f) && !f.split("/").some((p) => p.startsWith(".")))
    .slice(0, 2000);
}
