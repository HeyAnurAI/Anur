/**
 * Type-checks every project at once, each with its own incremental cache in
 * node_modules/.cache/tsc, so a commit re-checks only what changed since the last check.
 * A fresh checkout (CI) has no cache and checks everything.
 *
 *   pnpm typecheck
 */
import { spawn } from "node:child_process";
import path from "node:path";

const PROJECTS = [
  ".",
  "packages/core",
  "packages/system",
  "packages/services",
  "packages/voice",
  "packages/desktop",
  "packages/helper",
  "packages/web",
];
const tsc = path.join("node_modules", ".bin", "tsc");
const cache = path.join("node_modules", ".cache", "tsc");

function check(project) {
  const name = project === "." ? "root" : project.replaceAll("/", "-");
  const args = [
    "--noEmit",
    "--incremental",
    "--tsBuildInfoFile",
    path.join(cache, `${name}.tsbuildinfo`),
    "-p",
    project,
  ];
  return new Promise((resolve) => {
    const child = spawn(tsc, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => resolve({ project, code, output }));
  });
}

const results = await Promise.all(PROJECTS.map(check));
const failed = results.filter((r) => r.code !== 0);
for (const { project, output } of failed) {
  process.stderr.write(`\ntsc -p ${project} failed:\n${output}`);
}
process.exit(failed.length > 0 ? 1 : 0);
