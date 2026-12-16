#!/usr/bin/env node
/**
 * Release Anur: `pnpm release 0.1.0`, run on a Mac from a clean checkout of
 * origin/main. Builds the app for Apple silicon, signs it with the Developer ID,
 * notarises and staples the app and the DMG, uploads them and the update
 * feed to S3 behind CloudFront, then tags the commit and makes a GitHub
 * release. Nothing releases unless this runs.
 *
 * Needs AWS signed in (aws sso login --profile aws-anur): uploads go there, and the
 * notarising key is read from its Secrets Manager (scripts/notary.mjs).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Arch, Platform, build } from "electron-builder";
import { feedBlock, gather } from "../src/shared/release-notes.ts";
import { notaryKey } from "../../../scripts/notary.mjs";

const IDENTITY = "Harshit Khandelwal (D3YY6RV4C3)";
const BUCKET = "anur-releases";
const DISTRIBUTION = "EVKBSGJARHF1U";
const SITE = "https://apps.heyanur.ai";
const AWS = { ...process.env, AWS_PROFILE: "aws-anur" };

const here = path.dirname(new URL(import.meta.url).pathname);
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

// 1. What's being released, and from where.
const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) stop("Say the version: pnpm release 0.1.0");
const tag = `v${version}`;
step(`Releasing Anur ${version}`);
run("git", ["fetch", "--quiet", "--tags", "origin"]);
if (read("git", ["status", "--porcelain"]))
  stop("The checkout has changes; release from a clean one.");
const head = read("git", ["rev-parse", "HEAD"]);
if (head !== read("git", ["rev-parse", "origin/main"]))
  stop("HEAD isn't origin/main. Run: git checkout --detach origin/main");
if (read("git", ["tag", "--list", tag])) stop(`${tag} already exists.`);
const tags = read("git", ["tag", "--list", "v*", "--sort=-v:refname"]).split("\n").filter(Boolean);
const previous = tags[0] ?? null;

// What's new: each merged PR's "Release note", gathered before the long part
// so a missing one shows now. The PRs are those squash-merged since the last tag.
const prNumbers = [
  ...new Set(
    read("git", ["log", "--format=%s", previous ? `${previous}..HEAD` : "HEAD", "-n", "200"])
      .split("\n")
      .flatMap((s) => [...s.matchAll(/\(#(\d+)\)\s*$/g)].map((m) => Number(m[1]))),
  ),
];
const prs = prNumbers.map((n) =>
  JSON.parse(read("gh", ["pr", "view", String(n), "--json", "number,title,body"])),
);
const { notes, missing } = gather(prs);
step(`What's new in ${version}`);
for (const n of notes) console.log(`  - ${n}`);
if (notes.length === 0) console.log("  (no release notes written)");
if (missing.length) {
  console.log("\n  These PRs have no release note; write one in each PR's description, or 'none':");
  for (const m of missing) console.log(`    #${String(m.number)} ${m.title}`);
}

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

// Plugins first, quickly: a plugin changed without a new version stops the release here.
step("Plugins");
run("node", ["scripts/plugins.mjs", "check"]);

// 3. Checks, then the app.
step("Checks");
run("pnpm", ["check"]);
run("pnpm", ["test:browser"]);
step("Build");
run("pnpm", ["--filter", "@anur/desktop", "build"]);
step("Package, sign and notarise (several minutes)");
rmSync(dist, { recursive: true, force: true });
Object.assign(process.env, notary.env);
await build({
  projectDir: app,
  // Apple silicon only: half the size of a universal app. The file names say
  // arm64, so an Intel Mac's updater finds no file for it and stays where it is.
  targets: Platform.MAC.createTarget(["dmg", "zip"], Arch.arm64),
  publish: "never",
  config: {
    productName: "Anur",
    extraMetadata: { version, productName: "Anur" },
    artifactName: "Anur-${version}-${arch}.${ext}",
    mac: {
      identity: IDENTITY,
      hardenedRuntime: true,
      gatekeeperAssess: false,
      notarize: true,
      // Sign code only. @electron/osx-sign signs every non-text file, so Electron's
      // ~220 locale.pak and other data files each get a signature, and it follows
      // a framework's symlinked folders (Versions/Current, Resources, …), so each
      // of them is signed three times: ~700 calls to Apple's timestamp server, a
      // long wait on a slow connection. Stock Electron ships these files unsigned;
      // they're data, sealed by their framework's signature. The 14 programs
      // (Mach-O) are still signed, each at its real path.
      signIgnore: [
        "\\.(pak|dat|bin|asar)$",
        "\\.framework/Versions/Current/",
        "\\.framework/(Resources|Libraries|Helpers)/",
        "\\.framework/[^/]+$",
      ],
    },
    // The DMG is signed too: Gatekeeper rejects an unsigned one on some Macs.
    dmg: {
      title: "Anur ${version}",
      sign: true,
      // LZFSE: smaller than the default zlib (UDZO); opens on macOS 10.11 and later.
      format: "ULFO",
      // Finder shows its toolbar and path bar on disk images now, so the icons
      // sit centred in what's left of the 540 × 380 window, not in all of it.
      window: { width: 540, height: 380 },
      // Our own backdrop: the default's arrow sits at y 220, below these icons.
      background: path.join(app, "build", "dmg-background.tiff"),
      contents: [
        { x: 140, y: 140, type: "file" },
        { x: 400, y: 140, type: "link", path: "/Applications" },
      ],
    },
  },
});

const files = readdirSync(dist).filter((f) => f.includes(version) || f === "latest-mac.yml");
const dmg = files.find((f) => f.endsWith(".dmg"));
const zip = files.find((f) => f.endsWith(".zip"));
if (!dmg || !zip) stop(`Expected a DMG and a zip in ${dist}; found ${files.join(", ")}`);

// 4. The DMG itself notarised and stapled, so a downloaded copy opens cleanly.
step("Notarise the DMG");
run("xcrun", ["notarytool", "submit", path.join(dist, dmg), ...notary.args, "--wait"]);
run("xcrun", ["stapler", "staple", path.join(dist, dmg)]);
step("Check what macOS will see");
const appPath = path.join(dist, "mac-arm64", "Anur.app");
run("codesign", ["--verify", "--deep", "--strict", appPath]);
run("spctl", ["--assess", "--type", "execute", "--verbose", appPath]);
run("xcrun", ["stapler", "validate", path.join(dist, dmg)]);
run("spctl", [
  "--assess",
  "--type",
  "open",
  "--context",
  "context:primary-signature",
  "--verbose",
  path.join(dist, dmg),
]);
// Stapling changed the DMG, so the feed's size and checksum for it are redone.
const feedFile = path.join(dist, "latest-mac.yml");
const dmgBytes = readFileSync(path.join(dist, dmg));
const sha = createHash("sha512").update(dmgBytes).digest("base64");
writeFileSync(
  feedFile,
  readFileSync(feedFile, "utf8").replace(
    new RegExp(String.raw`(- url: ${dmg.replaceAll(".", "\\.")}\n\s+sha512: )\S+(\n\s+size: )\d+`),
    `$1${sha}$2${String(dmgBytes.length)}`,
  ) + feedBlock(notes),
);

// 5. Up to S3: versioned files cached for good, the stable names short-lived.
step("Upload");
const put = (file, key, type, cache) =>
  run(
    "aws",
    [
      "s3",
      "cp",
      path.join(dist, file),
      `s3://${BUCKET}/${key}`,
      "--content-type",
      type,
      "--cache-control",
      cache,
    ],
    { env: AWS },
  );
const forever = "public, max-age=31536000, immutable";
put(zip, zip, "application/zip", forever);
for (const f of files.filter((f) => f.endsWith(".blockmap")))
  put(f, f, "application/octet-stream", forever);
put(dmg, dmg, "application/x-apple-diskimage", forever);
// The stable names are copies made inside S3 from the versioned DMG just uploaded, so
// the DMG crosses the network once, not four times. REPLACE sets their own headers;
// without it they'd keep the versioned file's year-long cache.
const copy = (from, key, type, cache) =>
  run(
    "aws",
    [
      "s3",
      "cp",
      `s3://${BUCKET}/${from}`,
      `s3://${BUCKET}/${key}`,
      "--metadata-directive",
      "REPLACE",
      "--content-type",
      type,
      "--cache-control",
      cache,
    ],
    { env: AWS },
  );
// The link to share is mac/Anur.dmg, beside windows/AnurSetup.exe. apps/Anur.dmg and the
// root Anur.dmg stay for links already sent.
copy(dmg, "mac/Anur.dmg", "application/x-apple-diskimage", "public, max-age=300");
copy(dmg, "apps/Anur.dmg", "application/x-apple-diskimage", "public, max-age=300");
copy(dmg, "Anur.dmg", "application/x-apple-diskimage", "public, max-age=300");
// The feed last, so no app hears of a version before its files are there.
put("latest-mac.yml", "latest-mac.yml", "text/yaml", "public, max-age=60");
run(
  "aws",
  [
    "cloudfront",
    "create-invalidation",
    "--distribution-id",
    DISTRIBUTION,
    "--paths",
    "/mac/Anur.dmg",
    "/apps/Anur.dmg",
    "/Anur.dmg",
    "/latest-mac.yml",
  ],
  { env: AWS, stdio: "ignore" },
);

// The curl install script reads the feed itself; this only uploads it if it changed.
run("node", ["packages/desktop/scripts/release-curl.mjs"], { env: AWS });

// Past versions: only the newest 5 stay (scripts/prune-releases.mjs).
step("Prune old versions");
run("node", ["packages/desktop/scripts/prune-releases.mjs", version]);

// Plugins changed on main ship with the app: only the ones newer than the live feed go up.
step("Publish plugins");
run("node", ["scripts/plugins.mjs", "publish"]);

// 6. Tag the commit and say what's in it.
step("Tag and GitHub release");
const log = read("git", [
  "log",
  "--format=- %s",
  previous ? `${previous}..HEAD` : "HEAD",
  ...(previous ? [] : ["-n", "30"]),
]);
const body = [
  ...(notes.length ? ["## What's new", "", ...notes.map((n) => `- ${n}`), ""] : []),
  `**Download:** ${SITE}/mac/Anur.dmg (this version: ${SITE}/${dmg})`,
  "",
  "<details><summary>Every change" + (previous ? ` since ${previous}` : "") + "</summary>",
  "",
  log,
  "",
  "</details>",
].join("\n");
run("git", ["tag", "-a", tag, "-m", `Anur ${version}`]);
run("git", ["push", "origin", tag]);
run("gh", ["release", "create", tag, "--title", `Anur ${version}`, "--notes", body]);

console.log(`\n✓ Anur ${version} is out.\n  Share: ${SITE}/mac/Anur.dmg\n`);
