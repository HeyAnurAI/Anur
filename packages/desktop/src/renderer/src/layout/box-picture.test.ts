import { describe, expect, it } from "vitest";
import { pictureEmbed, pictureIn, picturesIn, visualsIn } from "./box-picture.ts";

describe("a box's picture (36.4)", () => {
  it("finds the first image its text embeds, as Obsidian or Markdown writes it", () => {
    expect(pictureIn("The line we liked.\n\n![[launch-ad.png]]\n![[later.jpg]]")).toBe(
      "launch-ad.png",
    );
    expect(pictureIn("![[Pasted image 20261206.png|300]]")).toBe("Pasted image 20261206.png");
    expect(pictureIn('See ![ad](images/launch ad.png "x") and more')).toBe(null);
    expect(pictureIn("![ad](<images/launch-ad.png>)")).toBe("images/launch-ad.png");
    expect(pictureIn("![ad](https://x.y/ad.webp)")).toBe("https://x.y/ad.webp");
  });

  it("passes over embeds that aren't images, and links", () => {
    expect(pictureIn("![[Ideas.base]] [[launch-ad.png]] [ad](ad.png)")).toBe(null);
    expect(pictureIn("![[Plan.md]]\n![[photo.JPEG]]")).toBe("photo.JPEG");
  });

  it("lists every picture, for the box's +2 and the full-size view's arrows", () => {
    expect(picturesIn("![[a.png]] text ![[notes.md]]\n![b](b.jpg)")).toEqual(["a.png", "b.jpg"]);
  });

  it("writes the embed as Obsidian keeps one", () => {
    expect(pictureEmbed("whiteboard.png")).toBe("![[whiteboard.png]]");
  });
});

describe("a box's drawing or diagram", () => {
  it("finds drawings and Mermaid diagrams with the images, in the order they come", () => {
    const text = [
      "Intro.",
      "```mermaid",
      "flowchart LR",
      "  A --> B",
      "```",
      "![[Flow.excalidraw.md]]",
      "![[ad.png]]",
    ].join("\n");
    expect(visualsIn(text)).toEqual([
      { kind: "diagram", source: "flowchart LR\n  A --> B" },
      { kind: "drawing", target: "Flow.excalidraw.md" },
      { kind: "image", target: "ad.png" },
    ]);
    expect(picturesIn(text)).toEqual(["ad.png"]);
  });

  it("takes a plain .excalidraw file, and a ~~~ fence, and skips an empty diagram", () => {
    expect(visualsIn("![[Sketch.excalidraw]]")).toEqual([
      { kind: "drawing", target: "Sketch.excalidraw" },
    ]);
    expect(visualsIn("~~~mermaid\npie\n~~~")).toEqual([{ kind: "diagram", source: "pie" }]);
    expect(visualsIn("```mermaid\n\n```")).toEqual([]);
  });

  it("reads an embed inside a diagram's source as the diagram's text, and other code as code", () => {
    expect(visualsIn('```mermaid\nA["![[x.png]]"]\n```')).toHaveLength(1);
    expect(visualsIn("```js\nconst a = 1;\n```")).toEqual([]);
  });
});
