import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

// The one import boundary: core stays free of Electron, React and the file system,
// so it tests fast and the MCP server and later the sync server can reuse it.
const coreForbidden = [
  "electron",
  "react",
  "react-dom",
  "fs",
  "fs/promises",
  "node:fs",
  "node:fs/promises",
];

export default defineConfig(
  // .claude/ holds Claude Code's worktrees: whole copies of the repo, each linted in its own.
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/out/**",
      "**/coverage/**",
      "**/.build/**",
      ".claude/**",
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // `_name` marks a value left unused on purpose, such as a field dropped from a rest pattern.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
    },
  },
  {
    files: ["packages/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: coreForbidden.map((name) => ({
            name,
            message: "core has no Electron, React or file system access; put this in desktop.",
          })),
          patterns: [
            {
              group: ["electron/*", "react/*", "react-dom/*"],
              message: "core has no Electron or React; put this in desktop.",
            },
            {
              // The run pipeline's stages are reached only through its index (docs/patterns.md).
              group: ["**/runs/pipeline/*", "!**/runs/pipeline/index.ts"],
              message:
                "use the run pipeline through runs/pipeline/index.ts, not a stage's own file.",
            },
          ],
        },
      ],
    },
  },
  {
    // Electron hands out its own windows and menus (getFocusedWindow, buildFromTemplate),
    // made inside Electron rather than by `new`, which this rule can't tell apart.
    files: ["packages/desktop/src/main/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unsafe-class-instance-assignment": "off",
    },
  },
  {
    // The renderer is sandboxed with no Node: it reaches everything through the preload.
    files: ["packages/desktop/src/renderer/**/*.{ts,tsx}", "packages/web/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: ["electron", "fs", "path", "child_process", "os", "crypto"].map((name) => ({
            name,
            message: "the renderer has no Node or Electron; ask main through window.anur.",
          })),
          patterns: [
            {
              group: ["node:*"],
              message: "the renderer has no Node; ask main through window.anur.",
            },
          ],
        },
      ],
    },
  },
  {
    // Voice's page side runs in any browser: Node is only under src/node.
    files: ["packages/voice/src/**/*.ts"],
    ignores: ["packages/voice/src/node/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: ["fs", "path", "child_process", "os", "crypto", "stream", "readline"].map(
            (name) => ({ name, message: "voice's page side has no Node; put this in src/node." }),
          ),
          patterns: [
            { group: ["node:*"], message: "voice's page side has no Node; put this in src/node." },
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.js", "**/*.mjs"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
);
