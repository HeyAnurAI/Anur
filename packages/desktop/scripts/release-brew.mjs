#!/usr/bin/env node
/**
 * Points Anur's Homebrew cask at a released version: `pnpm release:brew 0.1.0`.
 * `pnpm release` runs it after the Mac app is out. It hashes that version's DMG
 * (the one in dist/ if it's there, else the uploaded one) and writes
 * Casks/anur.rb in the public tap HeyAnurAI/homebrew-tap through `gh api`.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { CASK_PATH, TAP, caskFile } from "../src/shared/brew-cask.ts";

const SITE = "https://apps.heyanur.ai";
const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.resolve(here, "..", "dist");

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Say the version the Mac app has: pnpm release:brew 0.1.0");
  process.exit(1);
}
const gh = (args) => execFileSync("gh", args, { encoding: "utf8", stdio: "pipe" }).trim();

console.log(`\n▸ Homebrew: ${TAP} → Anur ${version}`);
const dmg = `Anur-${version}-arm64.dmg`;
const local = path.join(dist, dmg);
let bytes;
if (existsSync(local)) {
  bytes = readFileSync(local);
} else {
  const r = await fetch(`${SITE}/${dmg}`);
  if (!r.ok) {
    console.error(`✗ ${SITE}/${dmg} isn't there (${String(r.status)}); is ${version} released?`);
    process.exit(1);
  }
  bytes = Buffer.from(await r.arrayBuffer());
}
// What people download must be what was hashed: a size off means dist/ isn't the upload.
const served = await fetch(`${SITE}/${dmg}`, { method: "HEAD" });
if (Number(served.headers.get("content-length")) !== bytes.length) {
  console.error(`✗ ${dmg} in dist/ isn't the size of the uploaded one.`);
  process.exit(1);
}
const cask = caskFile(version, createHash("sha256").update(bytes).digest("hex"));

/** The cask in the tap now: its blob sha (null if there's none) and its text. */
const live = () => {
  try {
    const file = JSON.parse(gh(["api", `repos/${TAP}/contents/${CASK_PATH}`]));
    return { sha: file.sha, text: Buffer.from(file.content, "base64").toString("utf8") };
  } catch {
    return { sha: null, text: "" };
  }
};

// GitHub's contents API sometimes answers a write with an empty 500; it lands on a retry.
for (let attempt = 1; ; attempt++) {
  const { sha, text } = live();
  if (text === cask) break;
  try {
    gh([
      "api",
      "-X",
      "PUT",
      `repos/${TAP}/contents/${CASK_PATH}`,
      "-f",
      `message=anur ${version}`,
      "-f",
      `content=${Buffer.from(cask).toString("base64")}`,
      ...(sha ? ["-f", `sha=${sha}`] : []),
    ]);
    break;
  } catch (e) {
    if (attempt === 3) throw e;
    await new Promise((r) => setTimeout(r, 5000));
  }
}
console.log(`  brew install heyanurai/tap/anur installs ${version}.`);
