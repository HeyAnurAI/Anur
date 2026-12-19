/**
 * Puts the video maker where the Video plugin looks for it on this Mac:
 * `node install.mjs [folder]`. It copies the scenes, installs what they need
 * (a browser to draw with comes on the first video) and builds their page.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const to =
  process.argv[2] ??
  path.join(homedir(), "Library", "Application Support", "Anur Desktop", "video-kit");
mkdirSync(to, { recursive: true });
for (const f of ["package.json", "package-lock.json", "tsconfig.json", "render.mjs", "src"])
  if (existsSync(path.join(here, f)))
    cpSync(path.join(here, f), path.join(to, f), { recursive: true });
execFileSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: to, stdio: "inherit" });
execFileSync("node", ["render.mjs", "--bundle"], { cwd: to, stdio: "inherit" });
console.log(`The video maker is in ${to}`);
