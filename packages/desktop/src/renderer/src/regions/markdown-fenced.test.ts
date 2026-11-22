import { describe, expect, it } from "vitest";
import { fenced } from "./Markdown.tsx";

describe("code in an answer", () => {
  it("keeps a fenced block's lines as written, prose around it apart", () => {
    const text = "One box:\n\n```\n┌──────┐\n│ Paid │\n└──────┘\n```\n\nThat's all.";
    expect(fenced(text)).toEqual([
      { prose: "One box:" },
      { code: "┌──────┐\n│ Paid │\n└──────┘", lang: "" },
      { prose: "That's all." },
    ]);
  });

  it("keeps the language, and a block left open runs to the end", () => {
    expect(fenced("```ts\nconst a = 1;\n\nconst b = 2;")).toEqual([
      { code: "const a = 1;\n\nconst b = 2;", lang: "ts" },
    ]);
  });

  it("finds a block indented in a list", () => {
    expect(fenced("- Run:\n  ```\n  pnpm test\n  ```")).toEqual([
      { prose: "- Run:" },
      { code: "  pnpm test", lang: "" },
    ]);
  });
});
