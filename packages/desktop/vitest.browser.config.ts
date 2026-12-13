import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Tests that need real layout (the editor's line positions), in headless Chromium.
// Local only, not in CI: pnpm test:browser (first run: npx playwright install --only-shell chromium).
export default defineConfig({
  // Bundled before the first test: one found mid-run made Vite bundle again and reload, and
  // tests then held two copies of @codemirror/state, which the editor refuses
  // ("Unrecognized extension value"). Dedupe keeps a single copy of each either way.
  optimizeDeps: {
    include: [
      "@codemirror/autocomplete",
      "@codemirror/commands",
      "@codemirror/lang-markdown",
      "@codemirror/language",
      "@codemirror/state",
      "@codemirror/view",
      "@lezer/common",
      "@lezer/highlight",
      "@lezer/markdown",
      "react",
      "react/jsx-dev-runtime",
      "react/jsx-runtime",
      "react-dom",
      "react-dom/client",
    ],
  },
  resolve: { dedupe: ["@codemirror/state", "@codemirror/view", "react", "react-dom"] },
  test: {
    include: ["src/**/*.browser.test.ts"],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
});
