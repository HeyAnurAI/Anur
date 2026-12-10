#!/usr/bin/env node
/**
 * Builds Anur Connect.app and its disk image in packages/helper/dist.
 *
 *   node scripts/build-app.mjs [--map-url https://…] [--identity "Developer ID Application: …"]
 *     [--version 0.2.0]
 *
 * One Swift program for Apple silicon, as Anur for Mac is, with src/shared.ts
 * bundled as shared.json and the Mac app's agent host beside it (34.11). The
 * disk image has Anur's own drag-to-Applications layout.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { shared } from "../src/shared.ts";
import { HOST, buildHost, nativeFiles } from "./build-host.mjs";

const { values: o } = parseArgs({
  options: {
    "map-url": { type: "string", default: "https://spaces.heyanur.ai" },
    identity: { type: "string" },
    version: { type: "string", default: "0.4.1" },
  },
});

const here = path.dirname(new URL(import.meta.url).pathname);
const pkg = path.resolve(here, "..");
const repo = path.resolve(pkg, "..", "..");
const desktop = path.join(repo, "packages", "desktop");
const dist = path.join(pkg, "dist");
const work = path.join(dist, "work");
const app = path.join(dist, "Anur Connect.app");
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });
const step = (s) => console.log(`\n▸ ${s}`);

rmSync(dist, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const contents = path.join(app, "Contents");
const resources = path.join(contents, "Resources");
mkdirSync(path.join(contents, "MacOS"), { recursive: true });
mkdirSync(resources, { recursive: true });

step("The app, for Apple silicon");
const mac = path.join(pkg, "mac");
const sources = [
  path.join(mac, "main.swift"),
  path.join(mac, "AnurConnect.swift"),
  path.join(mac, "Updater.swift"),
  ...readdirSync(path.join(mac, "Helper")).map((f) => path.join(mac, "Helper", f)),
];
const builds = ["arm64"].map((arch) => {
  const out = path.join(work, `AnurConnect-${arch}`);
  run("xcrun", ["swiftc", "-O", "-target", `${arch}-apple-macos13.0`, "-o", out, ...sources]);
  return out;
});
run("lipo", ["-create", "-output", path.join(contents, "MacOS", "AnurConnect"), ...builds]);
writeFileSync(path.join(resources, "shared.json"), JSON.stringify(shared()));

step("The agent host");
buildHost(path.join(resources, HOST.dir));
writeFileSync(
  path.join(contents, "Info.plist"),
  readFileSync(path.join(mac, "Info.plist"), "utf8")
    .replaceAll("VERSION", o.version)
    .replace("MAP_URL", o["map-url"]),
);

step("The icon");
const iconset = path.join(work, "AppIcon.iconset");
mkdirSync(iconset);
for (const size of [16, 32, 128, 256, 512])
  for (const scale of [1, 2]) {
    const px = String(size * scale);
    const name = `icon_${String(size)}x${String(size)}${scale === 2 ? "@2x" : ""}.png`;
    const icon = path.join(desktop, "build", "icon.png");
    run("sips", ["-z", px, px, icon, "--out", path.join(iconset, name)], { stdio: "ignore" });
  }
run("iconutil", ["-c", "icns", iconset, "-o", path.join(resources, "AppIcon.icns")]);

step("Signing");
const identity = o.identity ?? "-";
const sign = (target) =>
  run("codesign", [
    "--force",
    "--timestamp" + (identity === "-" ? "=none" : ""),
    "--options",
    "runtime",
    "--sign",
    identity,
    target,
  ]);
// Voice's ONNX runtime, signed as Anur's own: the hardened runtime loads no one else's library.
for (const lib of nativeFiles(path.join(resources, HOST.dir, "node_modules"))) sign(lib);
sign(path.join(resources, HOST.dir, "anur-hear"));
// The host first, with the two exceptions Bun needs under the hardened runtime.
run("codesign", [
  "--force",
  "--timestamp" + (identity === "-" ? "=none" : ""),
  "--options",
  "runtime",
  "--entitlements",
  path.join(mac, "host.entitlements"),
  "--sign",
  identity,
  path.join(resources, HOST.dir, HOST.file),
]);
sign(app);
run("codesign", ["--verify", "--deep", "--strict", app]);

step("The disk image, laid out as Anur's");
// electron-builder's DMG step, as Anur's release uses: it writes the layout
// without driving Finder. The app is already built and signed.
const { Platform, build } = await import(
  createRequire(path.join(desktop, "package.json")).resolve("electron-builder")
);
const out = path.join(work, "dmg");
await build({
  projectDir: pkg,
  prepackaged: app,
  targets: Platform.MAC.createTarget(["dmg"]),
  publish: "never",
  config: {
    productName: "Anur Connect",
    appId: "ai.heyanur.anur-connect",
    electronVersion: "39.0.0",
    extraMetadata: { version: o.version },
    directories: { output: out },
    artifactName: "Anur-Connect.${ext}",
    mac: { identity: null },
    dmg: {
      title: "Anur Connect",
      icon: path.join(resources, "AppIcon.icns"),
      sign: false,
      // Matches Anur's: icons centred under Finder's toolbar, on its backdrop.
      window: { width: 540, height: 380 },
      background: path.join(desktop, "build", "dmg-background.tiff"),
      contents: [
        { x: 140, y: 140, type: "file" },
        { x: 400, y: 140, type: "link", path: "/Applications" },
      ],
    },
  },
});
const dmg = path.join(dist, "Anur-Connect.dmg");
renameSync(path.join(out, "Anur-Connect.dmg"), dmg);
if (identity !== "-") run("codesign", ["--force", "--timestamp", "--sign", identity, dmg]);
rmSync(work, { recursive: true, force: true });
console.log(`\n✓ ${app}\n✓ ${dmg}`);
