import { describe, expect, it } from "vitest";
import { addressOf } from "./web-link.ts";

describe("an address typed in New URL", () => {
  it("opens a whole address as it is, and a bare domain over https", () => {
    expect(addressOf("https://linear.app/team")).toBe("https://linear.app/team");
    expect(addressOf("  linear.app ")).toBe("https://linear.app/");
    expect(addressOf("github.com/hianur?tab=repos")).toBe("https://github.com/hianur?tab=repos");
    expect(addressOf("localhost.test:5173/x")).toBe("https://localhost.test:5173/x");
  });

  it("never turns words or other schemes into a page", () => {
    for (const t of ["", "pricing page", "linear", "file:///etc/hosts", "javascript:alert(1)"])
      expect(addressOf(t)).toBeNull();
  });
});
