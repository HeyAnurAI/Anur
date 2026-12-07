import { describe, expect, it } from "vitest";
import { pictureEmbed, pictureIn, picturesIn } from "./box-picture.ts";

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
