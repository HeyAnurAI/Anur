import { defineConfig } from "vitest/config";

// Its tests start the real helper and wait up to 10 s for it to be ready: past
// vitest's 5 s default when the whole suite runs at once.
export default defineConfig({
  test: { name: "helper", include: ["src/**/*.test.ts"], testTimeout: 30_000 },
});
