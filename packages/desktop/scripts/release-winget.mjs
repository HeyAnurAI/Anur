#!/usr/bin/env node
/**
 * Opens the pull request that adds a released Windows version to winget:
 * `pnpm release:winget 0.1.0`. `pnpm release` runs it after Windows is out.
 * komac (`brew install komac`) copies the last manifests in
 * microsoft/winget-pkgs, reads the new installer and opens the PR from your
 * GitHub account's fork, with the token `gh` is signed in with.
 *
 * Scoop needs nothing here: HeyAnurAI/scoop-bucket's Excavator reads the
 * Windows feed every 4 hours. This asks it to look now.
 */
import { execFileSync } from "node:child_process";
import { SCOOP_BUCKET, WINGET_ID, windowsInstallerUrl } from "../src/shared/windows-packages.ts";

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Say the version Windows has: pnpm release:winget 0.1.0");
  process.exit(1);
}
const read = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: "pipe" }).trim();
const has = (cmd) => {
  try {
    read(cmd, ["--version"]);
    return true;
  } catch {
    return false;
  }
};

console.log(`\n▸ winget: ${WINGET_ID} ${version}`);
const url = windowsInstallerUrl(version);
const head = await fetch(url, { method: "HEAD" });
if (!head.ok) {
  console.error(`✗ ${url} isn't there (${String(head.status)}); is ${version} out for Windows?`);
  process.exit(1);
}
const dir = `manifests/${WINGET_ID[0].toLowerCase()}/${WINGET_ID.replace(".", "/")}`;
const listed = (path) => {
  try {
    read("gh", ["api", `repos/microsoft/winget-pkgs/contents/${path}`, "--silent"]);
    return true;
  } catch {
    return false;
  }
};
if (!listed(dir)) {
  // komac adds versions to a package winget has; the first one is merged by hand.
  console.log(`  ${WINGET_ID} isn't in winget yet; nothing to update.`);
} else if (listed(`${dir}/${version}`)) {
  console.log(`  winget already has ${version}.`);
} else if (!has("komac")) {
  console.error("✗ komac isn't installed: brew install komac");
  process.exit(1);
} else {
  execFileSync(
    "komac",
    [
      "update",
      WINGET_ID,
      "--version",
      version,
      "--urls",
      url,
      "--release-notes-url",
      `https://github.com/HeyAnurAI/Anur/releases/tag/v${version}`,
      "--submit",
    ],
    { stdio: "inherit", env: { ...process.env, GITHUB_TOKEN: read("gh", ["auth", "token"]) } },
  );
  console.log(`  The pull request is open; winget has ${version} once Microsoft merges it.`);
}

console.log(`\n▸ Scoop: asking ${SCOOP_BUCKET} to look for ${version}`);
try {
  read("gh", ["workflow", "run", "excavator.yml", "--repo", SCOOP_BUCKET]);
  console.log("  Its Excavator moves the manifest when it runs.");
} catch {
  console.log("  Couldn't start it; it runs every 4 hours anyway.");
}
