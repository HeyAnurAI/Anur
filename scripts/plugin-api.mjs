/**
 * Publishes what a downloaded plugin may use of Anur, its types and the schemas
 * Anur checks it against (for its tests), as `@anur/plugin-api` in HeyAnurAI/plugin-api (as Obsidian keeps obsidian-api).
 * Plugins in their own repos depend on it by tag:
 * "@anur/plugin-api": "github:HeyAnurAI/plugin-api#v5.1.0".
 *
 *   pnpm plugin-api:build <dir>   write the package into <dir>
 *   pnpm plugin-api:publish       commit, tag and push it when its types changed
 *
 * The major version is RUNTIME_API; any other change bumps the minor.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const REPO = "HeyAnurAI/plugin-api";
const core = path.join(root, "packages/core");

function runtimeApi() {
  const src = readFileSync(path.join(core, "src/plugins/installable.ts"), "utf8");
  const m = /export const RUNTIME_API = (\d+);/.exec(src);
  if (!m) throw new Error("RUNTIME_API not found in installable.ts");
  return Number(m[1]);
}

/** The package's code and types in `dir`, to tell whether they changed. */
const contents = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".js") || f.endsWith(".d.ts"))
    .sort()
    .map((f) => readFileSync(path.join(dir, f), "utf8"))
    .join("");

/** Writes the package's code and types into `out`. */
export function buildApi(out) {
  const work = mkdtempSync(path.join(tmpdir(), "plugin-api-"));
  const config = path.join(work, "tsconfig.json");
  writeFileSync(
    config,
    JSON.stringify({
      extends: path.join(root, "tsconfig.base.json"),
      compilerOptions: {
        noEmit: false,
        declaration: true,
        rewriteRelativeImportExtensions: true,
        outDir: path.join(work, "out"),
        rootDir: path.join(core, "src"),
        types: [],
      },
      files: [path.join(core, "src/plugins/plugin-api.ts")],
    }),
  );
  execFileSync(path.join(root, "node_modules/.bin/tsc"), ["-p", config], { stdio: "inherit" });
  const from = path.join(work, "out/plugins");
  for (const f of readdirSync(from).sort()) {
    // A .d.ts names the .js beside it, as any consumer resolves it.
    const d = readFileSync(path.join(from, f), "utf8").replace(
      /(from "\.\/[\w-]+)\.ts"/g,
      '$1.js"',
    );
    writeFileSync(path.join(out, f.replace(/^plugin-api\./, "index.")), d);
  }
  rmSync(work, { recursive: true, force: true });
}

function packageJson(version) {
  const zod = JSON.parse(readFileSync(path.join(core, "package.json"), "utf8")).dependencies.zod;
  return `${JSON.stringify(
    {
      name: "@anur/plugin-api",
      version,
      description: "What an Anur plugin may use of Anur. Generated from Anur's core.",
      type: "module",
      types: "./index.d.ts",
      exports: { ".": { types: "./index.d.ts", import: "./index.js" } },
      dependencies: { zod },
    },
    null,
    2,
  )}\n`;
}

const README = `# @anur/plugin-api

The types an Anur plugin builds against (its context, what it returns, its feed entry), and the
schemas Anur checks it with, such as \`PanelPieces\`, for its tests.
Generated from Anur's core by \`pnpm plugin-api:publish\` in HeyAnurAI/Anur; never edit by hand.

\`\`\`json
"devDependencies": { "@anur/plugin-api": "github:HeyAnurAI/plugin-api#v<version>" }
\`\`\`

The major version is Anur's runtime API: a plugin's manifest \`apiVersion\` names the one it needs.
`;

const [cmd, arg] = process.argv.slice(2);
if (cmd === "build") {
  const out = path.resolve(arg ?? "plugin-api");
  mkdirSync(out, { recursive: true });
  buildApi(out);
  writeFileSync(path.join(out, "package.json"), packageJson(`${runtimeApi()}.0.0`));
  writeFileSync(path.join(out, "README.md"), README);
  console.log(`@anur/plugin-api in ${out}`);
} else if (cmd === "publish") {
  const dir = mkdtempSync(path.join(tmpdir(), "plugin-api-repo-"));
  execFileSync("gh", ["repo", "clone", REPO, dir, "--", "--quiet"], { stdio: "inherit" });
  const git = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8" }).trim();
  let was = { version: "0.0.0" };
  try {
    was = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  } catch {
    // An empty repo: the first version.
  }
  const before = contents(dir);
  for (const f of readdirSync(dir))
    if (f.endsWith(".js") || f.endsWith(".d.ts")) rmSync(path.join(dir, f));
  buildApi(dir);
  const after = contents(dir);
  const api = runtimeApi();
  const [major, minor] = was.version.split(".").map(Number);
  if (after === before && major === api) {
    console.log(`@anur/plugin-api ${was.version} is up to date.`);
    process.exit(0);
  }
  const version = major === api ? `${api}.${(minor ?? 0) + 1}.0` : `${api}.0.0`;
  writeFileSync(path.join(dir, "package.json"), packageJson(version));
  writeFileSync(path.join(dir, "README.md"), README);
  git("add", "-A");
  git("commit", "-q", "-m", `@anur/plugin-api ${version}`);
  git("tag", `v${version}`);
  git("push", "-q", "origin", "HEAD:main", `v${version}`);
  console.log(`✓ Published @anur/plugin-api ${version}`);
} else {
  console.log("Usage: pnpm plugin-api:build <dir> | pnpm plugin-api:publish");
}
