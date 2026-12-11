import { describe, expect, it } from "vitest";
import { dictated, stretchEnds } from "./voice-dictate.ts";

describe("dictation", () => {
  it("joins the stretches' words into one line, leaving out the empty ones", () => {
    expect(dictated(["Send the email", "", " on Monday. "])).toBe("Send the email on Monday.");
    expect(dictated([""])).toBe("");
  });

  it("ends a stretch at a pause once it is long, and always before thirty seconds", () => {
    expect(stretchEnds(4_000, 2_000)).toBe(false);
    expect(stretchEnds(11_000, 100)).toBe(false);
    expect(stretchEnds(11_000, 600)).toBe(true);
    expect(stretchEnds(26_000, 0)).toBe(true);
  });
});
