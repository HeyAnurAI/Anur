#!/usr/bin/env node
/**
 * Release from the repo root:
 *   pnpm release [0.2.0]       the Mac app (with its plugins), then the web map
 *   pnpm release:mac [0.2.0]   the Mac app only
 *   pnpm release:web           the web map only
 *
 * With no version, the Mac app takes the next patch after the newest v* tag
 * (v0.1.72 → 0.1.73), and asks before it starts.
 *
 * The Mac app is packages/desktop/scripts/release.mjs, which stops unless HEAD
 * is origin/main. The web map is deployed by moving `web-live` to origin/main
 * (Amplify builds that branch; see packages/web/README.md). The push is
 * fast-forward only, so it never rewinds what's live.
 */
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";

const [what, version] = process.argv.slice(2);
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });
const read = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" }).trim();

if (!["all", "mac", "web"].includes(what)) {
  console.error("Usage: node scripts/release.mjs all|mac|web [version]");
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

async function confirm(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(question)).trim().toLowerCase();
  rl.close();
  return answer === "" || answer === "y" || answer === "yes";
}

try {
  if (what === "all" || what === "mac") {
    let v = version;
    if (!v) {
      v = nextVersion();
      const also = what === "all" ? " and the web map" : "";
      if (!(await confirm(`Release Anur ${v}${also}? [Y/n] `))) process.exit(1);
    }
    run("pnpm", ["--filter", "@anur/desktop", "release", v]);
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
