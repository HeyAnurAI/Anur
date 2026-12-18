import { describe, expect, it } from "vitest";
import { uniqueLinks } from "./BoxLink.tsx";

describe("a box's links in its card (2026-12-17)", () => {
  it("lists each address once, in the order its text has them", () => {
    const links = [
      { label: "Terms", url: "https://a.com/terms" },
      { label: "Pricing", url: "https://a.com/pricing" },
      { label: "Terms again", url: "https://a.com/terms" },
    ];
    expect(uniqueLinks(links).map((l) => l.label)).toEqual(["Terms", "Pricing"]);
  });
});
