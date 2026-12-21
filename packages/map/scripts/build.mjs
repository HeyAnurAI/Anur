/**
 * Builds @heyanurai/map into dist: one ES module with Anur's core code bundled in
 * (its @lezer and zod imports left to npm), its types, and map.css with Anur's
 * colour and type tokens scoped to .anur-map.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.join(here, "..");
const dist = path.join(pkg, "dist");
const deps = Object.keys(
  JSON.parse(readFileSync(path.join(pkg, "package.json"), "utf8")).dependencies,
);

rmSync(dist, { recursive: true, force: true });
await build({
  root: pkg,
  logLevel: "warn",
  configFile: false,
  build: {
    outDir: dist,
    emptyOutDir: false,
    minify: false,
    lib: { entry: path.join(pkg, "src/index.ts"), formats: ["es"], fileName: () => "index.js" },
    rolldownOptions: { external: (id) => deps.some((d) => id === d || id.startsWith(`${d}/`)) },
  },
});

execFileSync(
  path.join(pkg, "../../node_modules/.bin/tsc"),
  ["-p", path.join(pkg, "tsconfig.build.json")],
  { stdio: "inherit" },
);

// Anur's tokens, from :root to .anur-map, then the map's own rules.
const tokens = readFileSync(path.join(pkg, "../../brand/tokens.css"), "utf8")
  .replace(/^:root\[data-theme="(light|dark)"\]/gm, '.anur-map[data-theme="$1"]')
  .replace(/^:root/gm, ".anur-map");
mkdirSync(dist, { recursive: true });
writeFileSync(
  path.join(dist, "map.css"),
  `${tokens}\n${readFileSync(path.join(pkg, "src/map.css"), "utf8")}`,
);
