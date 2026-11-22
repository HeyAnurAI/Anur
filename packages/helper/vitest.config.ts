import { defineConfig } from "vitest/config";

export default defineConfig({ test: { name: "helper", include: ["src/**/*.test.ts"] } });
