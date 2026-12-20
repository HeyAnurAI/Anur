#!/usr/bin/env node
/**
 * Builds `anur-hear` (@heyanurai/voice's apple-hear.swift), voice mode's hearing with
 * macOS's own speech model, for Apple silicon from macOS 13 (it hears only on 26+).
 * Run by `pnpm build` into build/apple-hear, and by Anur Connect's build beside its host.
 * Anywhere but a Mac it does nothing: Windows keeps Moonshine.
 *
 *   node scripts/apple-hear.mjs [out-dir]
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const desktop = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
export const APPLE_HEAR = "anur-hear";

/** The program into `dir`; false where it can't be built (not a Mac). */
export function buildAppleHear(dir) {
  if (process.platform !== "darwin") return false;
  mkdirSync(dir, { recursive: true });
  execFileSync(
    "xcrun",
    [
      "swiftc",
      "-O",
      "-parse-as-library",
      "-target",
      "arm64-apple-macos13.0",
      "-o",
      path.join(dir, APPLE_HEAR),
      createRequire(import.meta.url).resolve("@heyanurai/voice/apple-hear.swift"),
    ],
    { stdio: "inherit" },
  );
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`)
  buildAppleHear(process.argv[2] ?? path.join(desktop, "build", "apple-hear"));
