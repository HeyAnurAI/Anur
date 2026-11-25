#!/usr/bin/env node
// `pnpm map:helper`: builds Anur Connect for this Mac and runs its helper here,
// in the terminal. ANUR_MAP_URL says where the map lives.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { shared } from "../src/shared.ts";

const pkg = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = path.join(pkg, "dist", "serve");
const mac = path.join(pkg, "mac");
mkdirSync(out, { recursive: true });
const sources = [
  path.join(mac, "main.swift"),
  path.join(mac, "AnurConnect.swift"),
  path.join(mac, "Updater.swift"),
  ...readdirSync(path.join(mac, "Helper")).map((f) => path.join(mac, "Helper", f)),
];
const binary = path.join(out, "AnurConnect");
execFileSync("xcrun", ["swiftc", "-o", binary, ...sources], { stdio: "inherit" });
writeFileSync(path.join(out, "shared.json"), JSON.stringify(shared()));
const child = spawn(binary, ["--serve"], {
  stdio: "inherit",
  env: { ...process.env, ANUR_SHARED: path.join(out, "shared.json") },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
