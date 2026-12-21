#!/usr/bin/env node
/**
 * Release from the repo root:
 *   pnpm release [0.2.0]       the Mac app, the Windows app, then the web map
 *   pnpm release:mac [0.2.0]   the Mac app only
 *   pnpm release:win 0.2.0     the Windows app only, at a version the Mac app has
 *   pnpm release:brew 0.2.0    the Homebrew cask only, pointed at a version the Mac app has
 *   pnpm release:winget 0.2.0  the winget pull request and Scoop nudge only, for a version Windows has
 *   pnpm release:web           the web map only
 *   pnpm release:connect [0.4.2]  Anur Connect only, the web map's helper on the Mac
 *
 * With no version, the Mac app takes the next patch after the newest v* tag
 * (v0.1.72 → 0.1.73), and asks before it starts. Anur Connect, with none,
 * takes the next patch after the version its live update feed names.
 *
 * The Mac app is packages/desktop/scripts/release.mjs, which stops unless HEAD
 * is origin/main. Right after it, packages/desktop/scripts/release-brew.mjs points
 * the Homebrew cask (HeyAnurAI/homebrew-tap) at it; like Windows, a failure there
 * leaves the rest going and names the line to run again. The Windows app is packages/desktop/scripts/release-win.mjs,
 * built here on the Mac from the same commit and given the Mac's version; if it
 * fails, the Mac release stands, the web map still goes out, and this exits 1.
 * After Windows, packages/desktop/scripts/release-winget.mjs opens winget's pull request
 * for the version and nudges the Scoop bucket; a failure there is named like the cask's. The web map is deployed by moving `web-live` to origin/main
 * (Amplify builds that branch; see packages/web/README.md). The push is
 * fast-forward only, so it never rewinds what's live. Anur Connect is
 * packages/helper/scripts/release.mjs, which also stops unless HEAD is origin/main.
 */
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";

const [what, version] = process.argv.slice(2);
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });
const read = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" }).trim();

if (!["all", "mac", "win", "brew", "winget", "web", "connect"].includes(what)) {
  console.error("Usage: node scripts/release.mjs all|mac|win|brew|winget|web|connect [version]");
  process.exit(1);
}

/** The next patch after the newest v* tag on origin. */
function nextVersion() {
  run("git", ["fetch", "--quiet", "--tags", "origin"]);
  const latest = read("git", ["tag", "--list", "v*", "--sort=-v:refname"]).split("\n")[0];
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(latest ?? "");
  if (!m) {
    console.error("No v* tag to count from; say the version: pnpm release 0.1.0");
    process.exit(1);
  }
  return `${m[1]}.${m[2]}.${String(Number(m[3]) + 1)}`;
}

/** The next patch after the version Anur Connect's live update feed names. */
async function nextConnectVersion() {
  const r = await fetch("https://apps.heyanur.ai/apps/Anur-Connect.json", { cache: "no-store" });
  const live = r.ok ? (await r.json()).version : null;
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(live ?? "");
  if (!m) {
    console.error("Couldn't read Anur Connect's live version; say it: pnpm release:connect 0.4.2");
    process.exit(1);
  }
  return `${m[1]}.${m[2]}.${String(Number(m[3]) + 1)}`;
}

async function confirm(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(question)).trim().toLowerCase();
  rl.close();
  return answer === "" || answer === "y" || answer === "yes";
}

let windowsFailed = false;
let brewFailed = false;
let wingetFailed = false;
let v = version;
try {
  if ((what === "win" || what === "brew" || what === "winget") && !v) {
    console.error(`Say the version the Mac app has: pnpm release:${what} 0.2.0`);
    process.exit(1);
  }
  if (what === "all" || what === "mac") {
    if (!v) {
      v = nextVersion();
      const also = what === "all" ? ", for the Mac and Windows, and the web map" : "";
      if (!(await confirm(`Release Anur ${v}${also}? [Y/n] `))) process.exit(1);
    }
    run("pnpm", ["--filter", "@anur/desktop", "release", v]);
  }
  if (what === "all" || what === "mac" || what === "brew") {
    try {
      run("pnpm", ["--filter", "@anur/desktop", "release:brew", v]);
    } catch (e) {
      if (what === "brew") throw e;
      brewFailed = true;
    }
  }
  if (what === "all" || what === "win") {
    try {
      run("pnpm", ["--filter", "@anur/desktop", "release:win", v]);
    } catch (e) {
      if (what === "win") throw e;
      windowsFailed = true;
    }
  }
  if (what === "winget" || (what === "all" && !windowsFailed)) {
    try {
      run("pnpm", ["--filter", "@anur/desktop", "release:winget", v]);
    } catch (e) {
      if (what === "winget") throw e;
      wingetFailed = true;
    }
  }
  if (what === "connect") {
    if (!v) {
      v = await nextConnectVersion();
      if (!(await confirm(`Release Anur Connect ${v}? [Y/n] `))) process.exit(1);
    }
    run("pnpm", ["--filter", "@anur/helper", "release", v]);
  }
  if (what === "all" || what === "web") {
    console.log("\n▸ Web map: moving web-live to origin/main");
    run("git", ["fetch", "--quiet", "origin"]);
    run("git", ["push", "origin", "origin/main:refs/heads/web-live"]);
    console.log(
      "  Amplify builds it now; it's live at https://spaces.heyanur.ai in a few minutes.",
    );
  }
} catch (e) {
  process.exit(typeof e.status === "number" ? e.status : 1);
}
if (brewFailed)
  console.error(
    `\n✗ The Homebrew cask wasn't updated. The rest is out; run: pnpm release:brew ${v}`,
  );
if (windowsFailed)
  console.error(
    `\n✗ Windows wasn't released. The rest is out; run: pnpm release:win ${v}, then pnpm release:winget ${v}`,
  );
if (wingetFailed)
  console.error(`\n✗ winget wasn't updated. The rest is out; run: pnpm release:winget ${v}`);
if (brewFailed || windowsFailed || wingetFailed) process.exit(1);
