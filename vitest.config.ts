import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/*"],
    // Each run's temporary files in a folder of its own, removed at its end (vitest.tmp.ts).
    globalSetup: ["./vitest.tmp.ts"],
  },
});
