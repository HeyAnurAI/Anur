import { describe, expect, it } from "vitest";
import { chatTitle } from "./chat-title.ts";

describe("a chat's name from its first message", () => {
  it("is the first line's words, without Markdown's marks", () => {
    expect(chatTitle("Can you check **pricing** and `plans.md`?\n\n- free for 5")).toBe(
      "Can you check pricing and plans.md?",
    );
    expect(chatTitle("## Look at [the doc](https://example.com) and [[Plan#Risks|risks]]")).toBe(
      "Look at the doc and risks",
    );
    expect(chatTitle("- [ ] *Quickly* fix ~~this~~ that")).toBe("Quickly fix this that");
  });

  it("skips blank lines and a fence, and keeps plain text as typed", () => {
    expect(chatTitle("\n```ts\nconst a = 1;\n```")).toBe("const a = 1;");
    expect(chatTitle("2 * 3 = 6, file_name_here")).toBe("2 * 3 = 6, file_name_here");
    expect(chatTitle("x".repeat(200))).toHaveLength(140);
  });
});
