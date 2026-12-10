import { describe, expect, it } from "vitest";
import { ideasSeen } from "./voice-seen.ts";

describe("the offered ideas a voice chat is told", () => {
  it("names each under its box, with what it says", () => {
    expect(
      ideasSeen([
        {
          under: "Weaknesses",
          title: "Cost per session",
          text: "Each agent session costs more than a static map.",
        },
        { under: "Weaknesses", title: "Unproven demand", text: "" },
        { under: "Threats", title: "Platform risk", text: "**ChatGPT** may build maps in." },
      ]),
    ).toBe(
      'under "Weaknesses": Cost per session (Each agent session costs more than a static map.); Unproven demand. under "Threats": Platform risk (ChatGPT may build maps in.)',
    );
  });

  it("says nothing with no ideas", () => {
    expect(ideasSeen([])).toBe("");
  });

  it("gives less of each before it drops any name, and never passes the limit", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      under: "Ideas",
      title: `Idea ${String(i)}`,
      text: "words ".repeat(40),
    }));
    const told = ideasSeen(many);
    expect(told.length).toBeLessThanOrEqual(3000);
    expect(told).toContain("Idea 59");
  });
});
