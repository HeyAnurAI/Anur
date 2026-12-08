/**
 * Every stacking layer is named in renderer/src/layers.css, and nothing else picks a number:
 * a z-index of its own is how one floating thing ended up under another again
 * and again (decided 2026-12-06). This fails the build on a raw one, and on a
 * layer name layers.css doesn't have.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const here = path.join(import.meta.dirname, "renderer/src");
const roots = [here, path.resolve(import.meta.dirname, "../../web/src")];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === "node_modules" || name === "dist") return [];
    if (statSync(full).isDirectory()) return files(full);
    return /\.(css|tsx?)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const layers = readFileSync(path.join(here, "layers.css"), "utf8");
const named = new Set([...layers.matchAll(/(--z-[a-z-]+):/g)].map((m) => m[1]));

describe("stacking layers (layers.css)", () => {
  const all = roots.flatMap(files).filter((f) => path.basename(f) !== "layers.css");

  it("no z-index is a number of its own", () => {
    const raw = all.flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .flatMap((line, i) =>
          /z-index:\s*-?\d|zIndex:\s*-?\d/.test(line)
            ? [`${path.relative(here, f)}:${String(i + 1)}: ${line.trim()}`]
            : [],
        ),
    );
    expect(raw).toEqual([]);
  });

  it("every layer used is one layers.css names", () => {
    const unknown = all.flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/var\((--z-[a-z-]+)\)/g)]
        .map((m) => m[1] ?? "")
        .filter((v) => !named.has(v))
        .map((v) => `${path.relative(here, f)}: ${v}`),
    );
    expect(unknown).toEqual([]);
  });
});
