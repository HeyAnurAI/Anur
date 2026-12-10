import { describe, expect, it } from "vitest";
import { conflictsIn } from "@anur/core";
import { clashPlace, kept, sideText } from "./MapClashPick.tsx";

const doc = [
  "# Launch",
  "## Launch day",
  "<<<<<<< yours",
  "Tuesday.",
  "=======",
  "Wednesday.",
  ">>>>>>> theirs",
  "## Channels",
  "<<<<<<< yours",
  "",
  "=======",
  "Email first.",
  ">>>>>>> theirs",
  "",
].join("\n");

describe("a conflict's picker on the map", () => {
  const all = conflictsIn(doc);

  it("numbers each conflict by its place in the doc", () => {
    expect(all.map((c) => clashPlace(c, all))).toEqual(["Conflict 1 of 2", "Conflict 2 of 2"]);
  });

  it("shows a side's text, and says so when a side is empty", () => {
    expect(sideText(all[0]?.ours ?? "")).toBe("Tuesday.");
    expect(sideText(all[1]?.ours ?? "")).toBe("(nothing)");
  });

  it("fades only the side a hovered choice would drop", () => {
    expect([kept(null, "ours"), kept(null, "theirs")]).toEqual([true, true]);
    expect([kept("ours", "ours"), kept("ours", "theirs")]).toEqual([true, false]);
    expect([kept("theirs", "ours"), kept("theirs", "theirs")]).toEqual([false, true]);
    expect([kept("both", "ours"), kept("both", "theirs")]).toEqual([true, true]);
  });
});
