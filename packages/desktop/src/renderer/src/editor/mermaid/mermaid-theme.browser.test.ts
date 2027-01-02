import { afterEach, describe, expect, it } from "vitest";
import "../../../../../../../brand/tokens.css";
import { mermaidSvg } from "./mermaid-svg.ts";
import { mermaidColours } from "./mermaid-theme.ts";

const theme = (t: "light" | "dark") => {
  document.documentElement.dataset.theme = t;
};
afterEach(() => {
  delete document.documentElement.dataset.theme;
});

describe("a diagram's colours", () => {
  it.each(["light", "dark"] as const)("are all plain colours Mermaid can read, in %s", (t) => {
    theme(t);
    const { darkMode, ...colours } = mermaidColours(t === "dark");
    expect(darkMode).toBe(t === "dark");
    for (const [name, c] of Object.entries(colours))
      for (const one of Array.isArray(c) ? c : [c]) expect(one, name).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("are Anur's tokens, in the theme showing", async () => {
    theme("light");
    expect(mermaidColours(false)).toMatchObject({ primaryColor: "#ededeb", lineColor: "#5e5e5a" });
    expect(await mermaidSvg("flowchart LR\n  A --> B")).toContain("#ededeb");
    theme("dark");
    expect(mermaidColours(true)).toMatchObject({ primaryColor: "#252524", lineColor: "#a6a6a1" });
    expect(await mermaidSvg("flowchart LR\n  A --> B")).toContain("#252524");
  });

  it("give way to a theme the diagram names itself", async () => {
    theme("light");
    const own = await mermaidSvg('%%{init: {"theme":"forest"}}%%\nflowchart LR\n  A --> B');
    expect(own).not.toContain("#ededeb");
  });
});
