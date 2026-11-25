import { describe, expect, it } from "vitest";
import { STATUS_SVG, STATUSES, statusLabel } from "./marks.tsx";

describe("a heading's status", () => {
  it("offers the statuses Linear uses, each with its key", () => {
    expect(STATUSES.map((s) => `${s.key} ${s.label}`)).toEqual([
      "1 Pending",
      "2 In progress",
      "3 Done",
      "4 Blocked",
      "5 Cancelled",
    ]);
  });

  it("shows 25% and 75%, kept from progress in steps, as In progress", () => {
    expect(statusLabel("quarter")).toBe("In progress");
    expect(statusLabel("three_quarters")).toBe("In progress");
    expect(STATUS_SVG.quarter).toBe(STATUS_SVG.in_progress);
  });
});
