import { describe, expect, it } from "vitest";
import { gitignoreCommitting } from "./anur-folder/layout.ts";
import { meaningWords } from "./decisions/repeats.ts";
import { BLOCK_BEGIN, withBlock } from "./decisions/claude-md.ts";
import { cleanAddress } from "./links/web.ts";
import { findingsInReply } from "./runs/pipeline/index.ts";
import { splitMarks } from "./sections/heading-marks.ts";
import { trimChars } from "./text/trim.ts";
import { chatTitle } from "./threads/chat-title.ts";
import { linksIn, readsOnly } from "./threads/captured.ts";

const N = 200_000;

describe("text made to be slow to read", () => {
  // Each took from 3 seconds to minutes as one pattern; read once, a few milliseconds.
  const cases: Record<string, () => unknown> = {
    "a .gitignore of blank lines": () => gitignoreCommitting(`a${"\n".repeat(N)}b`, true),
    "a word of dots": () => meaningWords(`a${".".repeat(N)}b`),
    "blank lines before the decisions": () =>
      withBlock(`a${"\n".repeat(N)}b`, `${BLOCK_BEGIN}\nx`, "team"),
    "an address of quotes": () => cleanAddress(`a${'"'.repeat(N)}b`),
    "a finding of tabs": () => findingsInReply(`Finding: a${"\t".repeat(N)}b`),
    "a heading of tabs": () => splitMarks(`a${"\t".repeat(N)}b`),
    "a message of brackets": () => chatTitle("[](".repeat(N / 3)),
    "a command of quotes": () => readsOnly(`cat ${'\\"'.repeat(N / 2)}`),
    "a link of exclamation marks": () => linksIn(`https://a${"!".repeat(N)}b`),
  };
  it.each(Object.entries(cases))("%s is read at once", (_, run) => {
    const from = Date.now();
    run();
    expect(Date.now() - from).toBeLessThan(1000);
  });
});

describe("trimChars", () => {
  it("takes the characters off each end only", () => {
    expect(trimChars("..a..b..", ".", ".")).toBe("a..b");
    expect(trimChars("..a.", "", ".")).toBe("..a");
    expect(trimChars("....", ".", ".")).toBe("");
  });
});
