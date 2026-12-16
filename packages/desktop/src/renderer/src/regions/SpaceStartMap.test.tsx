import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SpaceStartMap } from "./SpaceStartMap.tsx";

const draw = (peek: Parameters<typeof SpaceStartMap>[0]["peek"]) =>
  renderToStaticMarkup(<SpaceStartMap peek={peek} />);

describe("Open a space's map", () => {
  it("starts its story with the three beats, before any box is drawn", () => {
    const html = draw(null);
    expect(html).toContain("Plan on a map");
    expect(html).toContain("Deep dive with your agent");
    expect(html).not.toContain("space-start-peek");
  });

  it("draws a hovered space from what its files say, and hides the story", () => {
    const html = draw({
      name: "Launch plan",
      docs: [
        { name: "Launch the beta", headings: 6, open: 2, done: 1 },
        { name: "Press kit", headings: 1, open: 0, done: 0 },
      ],
    });
    expect(html).toContain("<b>Launch plan</b> · its newest docs");
    expect(html).toContain("6 headings · 2 open · 1 done");
    expect(html).toContain("1 heading<");
    expect(html).toContain('class="space-start-stage off"');
  });

  it("says when a space has no docs yet", () => {
    expect(draw({ name: "Empty", docs: [] })).toContain(" · no docs yet");
  });
});
