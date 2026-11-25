#!/usr/bin/env node
/**
 * Publish Anur for Windows: `pnpm --filter @anur/desktop release:win 0.1.0`,
 * run on a Mac or on Windows from a checkout with no changes. Builds the
 * installer, unsigned, and uploads it and the update feed beside the download
 * heyanur.ai offers. The Mac release (`release.mjs`) is separate: nothing
 * reaches Windows unless this runs.
 *
 * Needs, once per computer:
 *   aws sso login --profile aws-anur
 *
 * `--build-only` stops before the upload, leaving the files in `dist/`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Arch, Platform, build } from "electron-builder";

// The same bucket and CloudFront the Mac release publishes to (release.mjs).
const BUCKET = "anur-releases";
const DISTRIBUTION = "EVKBSGJARHF1U";
const SITE = "https://apps.heyanur.ai/windows";
const AWS = { ...process.env, AWS_PROFILE: process.env.ANUR_WIN_AWS_PROFILE ?? "aws-anur" };

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, "..");
const root = path.resolve(app, "..", "..");
const dist = path.join(app, "dist");

const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { stdio: "inherit", cwd: root, ...opts });
const read = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: root, encoding: "utf8", ...opts }).trim();
const step = (s) => console.log(`\n▸ ${s}`);
const stop = (why) => {
  console.error(`\n✗ ${why}`);
  process.exit(1);
};

const version = process.argv[2];
const buildOnly = process.argv.includes("--build-only");
if (!version || !/^\d+\.\d+\.\d+$/.test(version))
  stop("Say the version: pnpm --filter @anur/desktop release:win 0.1.0");
step(`Anur ${version} for Windows`);
if (read("git", ["status", "--porcelain"]))
  stop("The checkout has changes; publish from a clean one.");
console.log(`  from ${read("git", ["log", "--oneline", "-1"])}`);
if (!buildOnly) {
  try {
    read("aws", ["sts", "get-caller-identity"], { env: AWS });
  } catch {
    stop(`AWS isn't signed in. Run: aws sso login --profile ${AWS.AWS_PROFILE}`);
  }
}

step("Build");
run("pnpm", ["--filter", "@anur/desktop", "build"]);
rmSync(dist, { recursive: true, force: true });
await build({
  projectDir: app,
  targets: Platform.WINDOWS.createTarget(["nsis"], Arch.x64),
  publish: "never",
  config: {
    productName: "Anur",
    // `name` is the folder a one-account install lands in, under Programs.
    extraMetadata: { version, productName: "Anur", name: "anur" },
  },
});
const installer = `Anur-Setup-${version}.exe`;
for (const f of [installer, `${installer}.blockmap`, "latest.yml"])
  if (!existsSync(path.join(dist, f))) stop(`Expected ${f} in ${dist}.`);
if (buildOnly) {
  console.log(`\n✓ Built ${path.join(dist, installer)}; nothing uploaded.`);
  process.exit(0);
}

// Up to S3: the versioned files cached for good, the stable names short-lived.
step("Upload");
const put = (file, key, type, cache) =>
  run(
    "aws",
    [
      "s3",
      "cp",
      path.join(dist, file),
      `s3://${BUCKET}/windows/${key}`,
      "--content-type",
      type,
      "--cache-control",
      cache,
      "--only-show-errors",
    ],
    { env: AWS },
  );
const forever = "public, max-age=31536000, immutable";
put(installer, installer, "application/octet-stream", forever);
put(`${installer}.blockmap`, `${installer}.blockmap`, "application/octet-stream", forever);
// The link heyanur.ai gives out: always the newest.
put(installer, "AnurSetup.exe", "application/octet-stream", "public, max-age=300");
// The feed last, so no app hears of a version before its files are there.
put("latest.yml", "latest.yml", "text/yaml", "public, max-age=60");
run(
  "aws",
  [
    "cloudfront",
    "create-invalidation",
    "--distribution-id",
    DISTRIBUTION,
    "--paths",
    "/windows/AnurSetup.exe",
    "/windows/latest.yml",
  ],
  { env: AWS, stdio: "ignore" },
);

console.log(`\n✓ Anur ${version} for Windows is out: ${SITE}/AnurSetup.exe`);
