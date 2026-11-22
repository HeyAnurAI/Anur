#!/usr/bin/env node
/**
 * Builds Anur Connect.app and its disk image in packages/helper/dist.
 *
 *   node scripts/build-app.mjs --node <official node> [--node-x64 <official x64 node>]
 *     [--map-url https://…] [--identity "Developer ID Application: …"] [--version 0.1.0]
 *
 * The helper becomes one executable (Node's single executable application),
 * made from an official, statically linked Node; Homebrew's is split into
 * libraries and can't be. `--dev-node` uses any Node on this Mac instead, for
 * trying the app here only.
 */
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";

const { values: o } = parseArgs({
  options: {
    node: { type: "string" },
    "node-x64": { type: "string" },
    "dev-node": { type: "string" },
    "map-url": { type: "string", default: "https://web-live.dbsf8wq83u08t.amplifyapp.com" },
    identity: { type: "string" },
    version: { type: "string", default: "0.1.0" },
  },
});
if (!o.node && !o["dev-node"]) throw new Error("Give --node <official node> or --dev-node <node>.");

const here = path.dirname(new URL(import.meta.url).pathname);
const pkg = path.resolve(here, "..");
const repo = path.resolve(pkg, "..", "..");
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

step("The helper, as one script");
const { rolldown } = await import(
  createRequire(path.join(pkg, "package.json")).resolve("rolldown")
);
const bundle = await rolldown({
  input: path.join(pkg, "src", "main.ts"),
  platform: "node",
  // ws loads these only if they're installed.
  external: ["bufferutil", "utf-8-validate"],
  logLevel: "warn",
});
const script = path.join(work, "helper.cjs");
await bundle.write({ file: script, format: "cjs", codeSplitting: false });

step("The helper, as one executable");
const program = path.join(resources, "anur-helper");
if (o["dev-node"]) {
  copyFileSync(script, path.join(resources, "helper.cjs"));
  writeFileSync(program, `#!/bin/sh\nexec "${o["dev-node"]}" "$(dirname "$0")/helper.cjs"\n`);
  chmodSync(program, 0o755);
} else {
  const sea = (node, out) => {
    const config = path.join(work, `sea-${path.basename(out)}.json`);
    writeFileSync(
      config,
      JSON.stringify({
        main: script,
        output: out,
        executable: node,
        disableExperimentalSEAWarning: true,
        useCodeCache: false,
      }),
    );
    run(o.node, ["--build-sea", config]);
  };
  if (o["node-x64"]) {
    sea(o.node, path.join(work, "helper-arm64"));
    sea(o["node-x64"], path.join(work, "helper-x64"));
    run("lipo", [
      "-create",
      "-output",
      program,
      path.join(work, "helper-arm64"),
      path.join(work, "helper-x64"),
    ]);
  } else sea(o.node, program);
}

step("The menu-bar app");
const arches = o["node-x64"]
  ? ["arm64", "x86_64"]
  : [process.arch === "arm64" ? "arm64" : "x86_64"];
const builds = arches.map((arch) => {
  const out = path.join(work, `AnurConnect-${arch}`);
  run("xcrun", [
    "swiftc",
    "-O",
    "-target",
    `${arch}-apple-macos13.0`,
    "-o",
    out,
    path.join(pkg, "mac", "AnurConnect.swift"),
  ]);
  return out;
});
run("lipo", ["-create", "-output", path.join(contents, "MacOS", "AnurConnect"), ...builds]);
writeFileSync(
  path.join(contents, "Info.plist"),
  readFileSync(path.join(pkg, "mac", "Info.plist"), "utf8")
    .replaceAll("VERSION", o.version)
    .replace("MAP_URL", o["map-url"]),
);

step("The icon");
const iconset = path.join(work, "AppIcon.iconset");
mkdirSync(iconset);
const source = path.join(repo, "packages", "desktop", "build", "icon.png");
for (const size of [16, 32, 128, 256, 512])
  for (const scale of [1, 2]) {
    const px = String(size * scale);
    const name = `icon_${String(size)}x${String(size)}${scale === 2 ? "@2x" : ""}.png`;
    run("sips", ["-z", px, px, source, "--out", path.join(iconset, name)], { stdio: "ignore" });
  }
run("iconutil", ["-c", "icns", iconset, "-o", path.join(resources, "AppIcon.icns")]);

step("Signing");
const identity = o.identity ?? "-";
const sign = (target, extra = []) =>
  run("codesign", [
    "--force",
    "--timestamp" + (identity === "-" ? "=none" : ""),
    "--options",
    "runtime",
    "--sign",
    identity,
    ...extra,
    target,
  ]);
sign(program, ["--entitlements", path.join(pkg, "mac", "entitlements.plist")]);
sign(app);
run("codesign", ["--verify", "--deep", "--strict", app]);

step("The disk image");
const stage = path.join(work, "dmg");
mkdirSync(stage);
cpSync(app, path.join(stage, "Anur Connect.app"), { recursive: true, verbatimSymlinks: true });
symlinkSync("/Applications", path.join(stage, "Applications"));
const dmg = path.join(dist, "Anur-Connect.dmg");
run(
  "hdiutil",
  ["create", "-volname", "Anur Connect", "-srcfolder", stage, "-format", "UDZO", "-ov", dmg],
  { stdio: "ignore" },
);
if (identity !== "-") run("codesign", ["--force", "--timestamp", "--sign", identity, dmg]);
rmSync(work, { recursive: true, force: true });
console.log(`\n✓ ${app}\n✓ ${dmg}`);
