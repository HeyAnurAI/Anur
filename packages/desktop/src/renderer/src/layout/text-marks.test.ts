import { buildSectionTree } from "@anur/core";
import { describe, expect, it } from "vitest";
import { marksInText } from "./text-marks.ts";

const key = (text: string) => marksInText(buildSectionTree(text, { fileName: "Party.md" }));

describe("marksInText", () => {
  const before = "# Party\n\n## Gifts\n\nWrap them.\n\n## Food ✅\n";
  const after = "# Party\n\n## Gifts 🚧\n\nWrap them.\n\n## Food ✅\n";

  it("changes when a mark written to the file reaches the page's text", () => {
    // anur_set_mark writes the file, then tells the map. The map's text is still
    // `before` when told: the same key, so nothing new to read yet. When the page
    // takes the file's new text, the key changes and the map reads the mark.
    expect(key(before)).toBe(key(before));
    expect(key(after)).not.toBe(key(before));
  });

  it("changes for an owner or a priority, and when a mark is cleared", () => {
    const owned = "# Party\n\n## Gifts @duy\n\nWrap them.\n\n## Food ✅\n";
    const cleared = "# Party\n\n## Gifts\n\nWrap them.\n\n## Food\n";
    expect(key(owned)).not.toBe(key(before));
    expect(key(cleared)).not.toBe(key(before));
  });

  it("stays the same when only words under the headings change", () => {
    expect(key("# Party\n\n## Gifts\n\nWrap them all.\n\n## Food ✅\n")).toBe(key(before));
  });
});
