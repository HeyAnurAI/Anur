import { describe, expect, it } from "vitest";
import { marksFrom } from "../../../main/threads/agent-marks.ts";
import { dayOf, quickDays } from "../layout/marks.tsx";
import { monthGrid } from "./DuePicker.tsx";

describe("due dates (35.4)", () => {
  it("lays a month out Monday first, with blanks before the 1st", () => {
    // April 2027 starts on a Thursday: three blanks, then the 1st to the 30th.
    const april = monthGrid(2027, 3);
    expect(april.slice(0, 4)).toEqual([null, null, null, "2027-04-01"]);
    expect(april.filter(Boolean)).toHaveLength(30);
    expect(april.at(-1)).toBe("2027-04-30");
  });

  it("offers today, tomorrow, Friday and a week on", () => {
    // A Wednesday.
    const days = quickDays(new Date(2027, 2, 31));
    expect(days).toEqual([
      { label: "Today", day: "2027-03-31" },
      { label: "Tomorrow", day: "2027-04-01" },
      { label: "Friday", day: "2027-04-02" },
      { label: "Next week", day: "2027-04-07" },
    ]);
    // On a Friday, Friday is the next one.
    expect(quickDays(new Date(2027, 3, 2))[2]).toEqual({ label: "Friday", day: "2027-04-09" });
    expect(dayOf(new Date(2027, 0, 5))).toBe("2027-01-05");
  });

  it("takes a due date from the agent, and none to clear it, and refuses a vague one", () => {
    expect(marksFrom({ marks: [{ section: "Launch email", due: "2027-04-14" }] })).toEqual([
      { section: "Launch email", due: "2027-04-14" },
    ]);
    expect(marksFrom({ marks: [{ section: "Launch email", due: "none" }] })).toEqual([
      { section: "Launch email", due: null },
    ]);
    expect(marksFrom({ marks: [{ section: "Launch email", due: "next Tuesday" }] })).toEqual({
      error: "A due date is written YYYY-MM-DD, such as 2027-04-14, or none.",
    });
  });
});
