import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { access, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export const has = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

/** A file fetched whole before it takes its name; with `sha256`, only if it is the file its makers published. */
export async function fetchTo(url: string, file: string, sha256?: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: ${String(res.status)}`);
  await mkdir(path.dirname(file), { recursive: true });
  const part = `${file}.part`;
  const hash = createHash("sha256");
  const body = Readable.fromWeb(res.body as never);
  body.on("data", (chunk: Buffer) => hash.update(chunk));
  await pipeline(body, createWriteStream(part));
  if (sha256 && hash.digest("hex") !== sha256) {
    await rm(part, { force: true });
    throw new Error(`${url} isn't the file its makers published.`);
  }
  await rename(part, file);
}
