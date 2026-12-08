import { describe, expect, it } from "vitest";
import { MAX_ANSWER_BYTES, readSections } from "./read-section.ts";

describe("readSections", () => {
  it("stays under the size limit and names the sections left, to read next", () => {
    const body = "word ".repeat(Math.ceil(MAX_ANSWER_BYTES / 2 / 5));
    const text = ["# Chats", "## A", body, "## B", body, "## C", body].join("\n\n");
    const answer = readSections(text, "Chats.md", ["A", "B", "C"], false);
    if (!("text" in answer)) throw new Error("no text");
    expect(Buffer.byteLength(answer.text)).toBeLessThan(MAX_ANSWER_BYTES + 500);
    expect(answer.text).toContain("Chats > A");
    expect(answer.text).not.toContain("Chats > C (in");
    expect(answer.text).toMatch(
      /Not included, to keep this answer under the size limit \(2 of 3\): B; C\./,
    );
  });

  it("gives every section when they fit", () => {
    const text = "# Chats\n\n## A\n\nOne.\n\n## B\n\nTwo.\n";
    const answer = readSections(text, "Chats.md", ["A", "B"], false);
    expect("text" in answer && answer.text).toMatch(/One\.[\s\S]*Two\./);
    expect("text" in answer && answer.text).not.toContain("Not included");
  });
});
