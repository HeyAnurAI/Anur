import { describe, expect, it } from "vitest";
import { sameTask, sameWork } from "./same-work.ts";

describe("sameWork", () => {
  it("finds the same work under another wording", () => {
    expect(sameWork("Draft the Roadmap page", "Draft the Roadmap and Milestones page")).toBe(true);
    expect(sameWork("Verify competitor prices", "Verify the competitor prices")).toBe(true);
  });

  it("keeps different work apart", () => {
    expect(sameWork("Draft the Metrics page", "Draft the Roadmap page")).toBe(false);
    expect(sameWork("Draft the Go-to-market page", "Draft the Pricing page")).toBe(false);
  });
});

describe("sameTask (2026-12-11)", () => {
  it("is one task whatever its case, spacing or status sign", () => {
    expect(sameTask("Make sample LinkedIn posts ◌", "make sample  linkedin posts")).toBe(true);
    expect(sameTask("Ship it ◐", "ship it")).toBe(true);
    expect(sameTask("Schedule the draft ✅", "Schedule the draft")).toBe(true);
    expect(sameTask("Schedule the draft", "Schedule the Wednesday draft")).toBe(false);
  });

  it("keeps one-letter names apart, as list items have them (38.20)", () => {
    expect(sameWork("Post to X", "Post to Threads")).toBe(false);
    expect(sameWork("Email team B", "Email team C")).toBe(false);
  });
});
