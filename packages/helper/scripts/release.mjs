#!/usr/bin/env node
/**
 * Release Anur Connect: `pnpm release:connect [0.4.2]` from the repo root, on
 * a Mac, from a clean checkout of origin/main. Builds the app for Apple silicon
 * and Intel, signs it with the Developer ID, notarises and staples the app and
 * the DMG, uploads them, and uploads the update feed last, since the feed is
 * what tells installed copies to update. Then tags the commit connect-vX.
 *
 * Needs AWS signed in (aws sso login --profile aws-anur), as Anur's own release does:
 * uploads go there, and the notarising key is read from its Secrets Manager (scripts/notary.mjs).
 */
import { execFileSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { notaryKey } from "../../../scripts/notary.mjs";

const IDENTITY = "Developer ID Application: Harshit Khandelwal (D3YY6RV4C3)";
const BUCKET = "anur-releases";
const DISTRIBUTION = "EVKBSGJARHF1U";
const SITE = "https://apps.heyanur.ai";
/** What installed copies read (mac/Updater.swift), and what the web map links to (Connect.tsx). */
const FEED = "apps/Anur-Connect.json";
const DOWNLOAD = "apps/Anur-Connect.dmg";
const AWS = { ...process.env, AWS_PROFILE: "aws-anur" };

const here = path.dirname(new URL(import.meta.url).pathname);
const pkg = path.resolve(here, "..");
const root = path.resolve(pkg, "..", "..");
const dist = path.join(pkg, "dist");
const app = path.join(dist, "Anur Connect.app");
const dmg = path.join(dist, "Anur-Connect.dmg");

const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { stdio: "inherit", cwd: root, ...opts });
const read = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: root, encoding: "utf8", ...opts }).trim();
const step = (s) => console.log(`\n▸ ${s}`);
const stop = (why) => {
  console.error(`\n✗ ${why}`);
  process.exit(1);
};
const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

// 1. What's being released, and from where.
const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version))
  stop("Say the version: pnpm release:connect 0.4.2");
const tag = `connect-v${version}`;
step(`Releasing Anur Connect ${version}`);
run("git", ["fetch", "--quiet", "--tags", "origin"]);
if (read("git", ["status", "--porcelain"]))
  stop("The checkout has changes; release from a clean one.");
if (read("git", ["rev-parse", "HEAD"]) !== read("git", ["rev-parse", "origin/main"]))
  stop("HEAD isn't origin/main. Run: git checkout --detach origin/main");
if (read("git", ["tag", "--list", tag])) stop(`${tag} already exists.`);
const live = (await liveVersion()) ?? "0.0.0";
if (!newer(version, live)) stop(`${version} isn't newer than the live ${live}.`);

// 2. The tools it needs, checked before the long part.
try {
  read("aws", ["sts", "get-caller-identity"], { env: AWS });
} catch {
  stop("AWS isn't signed in. Run: aws sso login --profile aws-anur");
}
let notary;
try {
  notary = notaryKey(AWS);
  read("xcrun", ["notarytool", "history", ...notary.args]);
} catch (e) {
  stop(
    e instanceof Error && e.message.includes("anur/notary-key")
      ? e.message
      : "Apple didn't take the notarising key in anur/notary-key.",
  );
}

// 3. Checks, then the app and its disk image, signed.
step("Checks");
run("pnpm", ["check"]);
step("Build and sign");
run("node", [path.join(here, "build-app.mjs"), "--identity", IDENTITY, "--version", version]);
if (!existsSync(app) || !existsSync(dmg)) stop(`Expected the app and its DMG in ${dist}.`);

// 4. Notarised: the app (sent as a zip, then stapled), then the DMG, stapled.
const notarise = (file) => run("xcrun", ["notarytool", "submit", file, ...notary.args, "--wait"]);
step("Notarise the app (a few minutes)");
const sent = path.join(dist, "notarise.zip");
run("ditto", ["-c", "-k", "--keepParent", app, sent]);
notarise(sent);
rmSync(sent);
run("xcrun", ["stapler", "staple", app]);
step("Notarise the DMG");
notarise(dmg);
run("xcrun", ["stapler", "staple", dmg]);

step("Check what macOS will see");
run("codesign", ["--verify", "--deep", "--strict", app]);
run("spctl", ["--assess", "--type", "execute", "--verbose", app]);
run("xcrun", ["stapler", "validate", app]);
run("xcrun", ["stapler", "validate", dmg]);
run("spctl", [
  "--assess",
  "--type",
  "open",
  "--context",
  "context:primary-signature",
  "--verbose",
  dmg,
]);

// The update: the stapled app, zipped with its folder, as the updater unpacks it.
const zipName = `Anur-Connect-${version}.zip`;
const zip = path.join(dist, zipName);
run("ditto", ["-c", "-k", "--keepParent", app, zip]);

// 5. Up to S3: versioned files cached for good, the stable names short-lived.
step("Upload");
const forever = "public, max-age=31536000, immutable";
const put = (from, key, type, cache, extra = []) =>
  run(
    "aws",
    [
      "s3",
      "cp",
      from,
      `s3://${BUCKET}/${key}`,
      "--content-type",
      type,
      "--cache-control",
      cache,
      ...extra,
    ],
    { env: AWS },
  );
const dmgKey = `apps/Anur-Connect-${version}.dmg`;
put(zip, `apps/${zipName}`, "application/zip", forever);
put(dmg, dmgKey, "application/x-apple-diskimage", forever);
// The link to share, copied inside S3 from the versioned DMG; REPLACE gives it its own short cache.
put(`s3://${BUCKET}/${dmgKey}`, DOWNLOAD, "application/x-apple-diskimage", "public, max-age=300", [
  "--metadata-directive",
  "REPLACE",
]);
// The feed last, so no installed copy hears of a version before its zip is there.
const feed = path.join(dist, "Anur-Connect.json");
writeFileSync(feed, JSON.stringify({ version, url: `${SITE}/apps/${zipName}` }));
put(feed, FEED, "application/json", "public, max-age=60");
run(
  "aws",
  [
    "cloudfront",
    "create-invalidation",
    "--distribution-id",
    DISTRIBUTION,
    "--paths",
    `/${DOWNLOAD}`,
    `/${FEED}`,
  ],
  { env: AWS, stdio: "ignore" },
);

// 6. Tag the commit it was built from.
step("Tag");
run("git", ["tag", "-a", tag, "-m", `Anur Connect ${version}`]);
run("git", ["push", "origin", tag]);

console.log(
  `\n✓ Anur Connect ${version} is out. Installed copies update within six hours.\n  Download: ${SITE}/${DOWNLOAD}\n`,
);

/** The version installed copies are on now, from the live feed; null if there isn't one. */
async function liveVersion() {
  try {
    const r = await fetch(`${SITE}/${FEED}`, { cache: "no-store" });
    if (!r.ok) return null;
    const { version: v } = await r.json();
    return typeof v === "string" ? v : null;
  } catch {
    return null;
  }
}
