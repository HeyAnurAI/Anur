import { describe, expect, it } from "vitest";
import { onlyIn, touched } from "./host.ts";

describe("a permission asked only for a thread's working copies", () => {
  it("reads the files a call names, as each agent names them", () => {
    expect(touched({ locations: [{ path: "/c/t1/plan.md" }] })).toEqual(["/c/t1/plan.md"]);
    expect(touched({ rawInput: { path: "/c/t1/a.md" } })).toEqual(["/c/t1/a.md"]);
    expect(touched({ rawInput: { filePath: "/c/t1/a.md" } })).toEqual(["/c/t1/a.md"]);
    expect(
      touched({ rawInput: "*** Begin Patch\n*** Update File: /c/t1/a.md\n@@\n*** End Patch" }),
    ).toEqual(["/c/t1/a.md"]);
  });

  it("is allowed only when every file is inside the thread's copies", () => {
    expect(onlyIn("/c/t1", ["/c/t1/plan.md", "/c/t1/sub/x.md"])).toBe(true);
    expect(onlyIn("/c/t1", ["/c/t1/plan.md", "/f/plan.md"])).toBe(false);
    expect(onlyIn("/c/t1", ["/c/t1-other/plan.md"])).toBe(false);
    expect(onlyIn("/c/t1", ["/c/t1/../t2/plan.md"])).toBe(false);
    expect(onlyIn("/c/t1", ["plan.md"])).toBe(false);
    expect(onlyIn("/c/t1", [])).toBe(false);
    // The thread's own folder, as OpenCode asks for it, alone or as a pattern.
    expect(onlyIn("/c/t1", ["/c/t1"])).toBe(true);
    expect(onlyIn("/c/t1", ["/c/t1/*"])).toBe(true);
    expect(onlyIn("/c/t1", ["/c/*"])).toBe(false);
  });
});
