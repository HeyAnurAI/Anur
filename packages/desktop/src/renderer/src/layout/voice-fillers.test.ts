import { describe, expect, it } from "vitest";
import { FILLERS, fillerShown, nextFiller } from "./voice-fillers.ts";

describe("what Anur says while an answer takes a moment", () => {
  it("never says the same one twice running", () => {
    let last: number | null = null;
    for (let n = 0; n < 200; n++) {
      const next = nextFiller(last);
      expect(next).not.toBe(last);
      expect(FILLERS[next]).toBeDefined();
      last = next;
    }
  });

  it("gets to every one of them", () => {
    const said = new Set<number>();
    for (let n = 0; n < FILLERS.length; n++)
      said.add(nextFiller(null, FILLERS.length, () => n / FILLERS.length));
    expect(said.size).toBe(FILLERS.length);
    // The last of the others, however close to 1 the pick is.
    expect(nextFiller(0, 4, () => 0.9999)).toBe(3);
  });

  it("shows its words in the bar without the full stop", () => {
    expect(fillerShown(FILLERS.indexOf("One sec."))).toBe("One sec");
    expect(fillerShown(99)).toBe("Checking");
  });

  it("says nothing that is heard as yes", () => {
    for (const f of FILLERS) expect(f).not.toMatch(/uh-huh|mm-hm|^yes|^okay/i);
  });
});
