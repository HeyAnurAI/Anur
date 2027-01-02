import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the agents library in the app", () => {
  it("is built into the app, never shipped beside it: it brings a 340 MB copy of Claude Code", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as Record<"dependencies" | "devDependencies", Record<string, string>>;
    expect(pkg.devDependencies).toHaveProperty(["@heyanurai/agents"]);
    expect(pkg.dependencies).not.toHaveProperty(["@heyanurai/agents"]);
  });
});
