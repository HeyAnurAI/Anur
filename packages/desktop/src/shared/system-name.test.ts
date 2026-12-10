import { describe, expect, it } from "vitest";
import { systemName } from "./system-name.ts";

describe("the system a bug report names", () => {
  it("says Mac or Windows, with its version", () => {
    expect(systemName("darwin", "26.2")).toBe("macOS 26.2");
    expect(systemName("win32", "10.0.26100")).toBe("Windows 10.0.26100");
  });

  it("keeps any other system's own name, and the name alone without a version", () => {
    expect(systemName("linux", "6.8")).toBe("linux 6.8");
    expect(systemName("win32", "")).toBe("Windows");
  });
});
