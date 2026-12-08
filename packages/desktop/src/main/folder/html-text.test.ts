import { describe, expect, it } from "vitest";
import { htmlText } from "./html-text.ts";

describe("the words an HTML page shows", () => {
  it("are its title and text, a line for each block", () => {
    const html = `<!doctype html><html><head><title>Mock - Breadth Parity</title>
      <meta name="viewport" content="width=device-width"></head>
      <body><h1>Breadth parity, <em>around</em> the map</h1>
      <p>Dates on tasks,<br>and the map by date.</p>
      <ul><li>Launch email</li><li>Pricing page</li></ul></body></html>`;
    expect(htmlText(html).split("\n")).toEqual([
      "Mock - Breadth Parity",
      "Breadth parity, around the map",
      "Dates on tasks,",
      "and the map by date.",
      "Launch email",
      "Pricing page",
    ]);
  });

  it("leave out what the page runs or styles itself with, and its comments", () => {
    const html = `<style>.by-date { color: red }</style><p>Shown</p>
      <script>const hidden = "by date in a script";</script>
      <!-- by date in a comment --><svg><text>by date in a drawing</text></svg>
      <template><p>by date in a template</p></template><p title="by date in a tag">Also shown</p>`;
    expect(htmlText(html)).toBe("Shown\nAlso shown");
  });

  it("read the characters a page writes as codes", () => {
    expect(
      htmlText("<p>R&amp;D &lt;3 &quot;plans&quot;&nbsp;&mdash; caf&#233; &#x2713; &bogus;</p>"),
    ).toBe('R&D <3 "plans" — café ✓ &bogus;');
  });

  it("are nothing for a page with no words", () => {
    expect(htmlText("<html><body><div><img src='a.png'></div></body></html>")).toBe("");
    expect(htmlText("")).toBe("");
  });
});
