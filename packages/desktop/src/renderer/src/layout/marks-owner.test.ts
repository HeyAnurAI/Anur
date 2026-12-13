import { PERSON_ICONS } from "@anur/core";
import { describe, expect, it } from "vitest";
import { ICON_LOOK, initialsOf, inkOn, ownerMenu } from "./marks.tsx";

describe("an owner shows as initials on their colour (2026-12-12)", () => {
  it("takes the first letters of the first and last names, else of the one name", () => {
    expect(initialsOf("Harshit Khandelwal")).toBe("HK");
    expect(initialsOf("Duy Tran Nguyen")).toBe("DN");
    expect(initialsOf("priyanka")).toBe("P");
    expect(initialsOf("Duy_Tran")).toBe("DT");
    expect(initialsOf("sam@example.com")).toBe("S");
    expect(initialsOf("Émile Zola")).toBe("ÉZ");
    expect(initialsOf("  ")).toBe("?");
  });

  it("writes them in white, or in ink on a colour too light for white", () => {
    expect(inkOn("#2b4a7a")).toBe("#ffffff");
    expect(inkOn("#1f9d8f")).toBe("#ffffff");
    expect(inkOn("#d6a01d")).toBe("#1c1c1a");
    for (const icon of PERSON_ICONS)
      expect(["#ffffff", "#1c1c1a"]).toContain(inkOn(ICON_LOOK[icon].ring));
  });

  it("names a colour for every kept icon, and the Owner menu shows names, never an emoji", () => {
    for (const icon of PERSON_ICONS) expect(ICON_LOOK[icon].label).toMatch(/^[A-Z][a-z]+$/);
    const items = ownerMenu({}, [{ handle: "duy", name: "Duy Tran", icon: "dolphin" }]);
    expect(items.some((m) => "label" in m && m.label === "Duy Tran")).toBe(true);
  });
});
