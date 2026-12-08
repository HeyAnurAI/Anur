import { describe, expect, it } from "vitest";
import { boxBounds, docHtml, docTitle, printable, shareableMarkdown } from "./map-share.ts";

const doc = `---
created: 2026-12-06
---
# Spring Launch Plan

## Goal and the number ✅ @riya 🔺

300 teams on a trial by May 15.

## Who it's for

- Finance leads at **50 to 500** person companies
- Not the CFO yet; see [the personas](https://example.com/personas)
`;

describe("sharing a map with people without Anur (35.3)", () => {
  it("crops the picture to the boxes, in map pixels, with room around them", () => {
    // Two boxes on screen at zoom 2, the world's origin at (100, 50).
    const at = boxBounds(
      [
        { left: 140, top: 90, right: 240, bottom: 130 },
        { left: 300, top: 210, right: 400, bottom: 250 },
      ],
      { left: 100, top: 50 },
      2,
    );
    expect(at).toEqual({ x: -20, y: -20, width: 210, height: 160 });
    expect(boxBounds([], { left: 0, top: 0 }, 1)).toBeNull();
  });

  it("leaves out what's only Anur's: properties and the marks on headings", () => {
    const md = shareableMarkdown(doc);
    expect(md.startsWith("# Spring Launch Plan")).toBe(true);
    expect(md).toContain("## Goal and the number\n");
    expect(md).not.toContain("@riya");
    expect(md).not.toContain("created:");
    expect(docTitle(doc, "Map")).toBe("Spring Launch Plan");
    expect(docTitle("No heading here", "Map")).toBe("Map");
  });

  it("copies the doc as HTML that keeps headings, lists, bold and links", () => {
    const html = docHtml(doc);
    expect(html).toContain("<h2>Goal and the number</h2>");
    expect(html).toContain("<li>Finance leads at <strong>50 to 500</strong> person companies</li>");
    expect(html).toContain('<a href="https://example.com/personas">the personas</a>');
  });

  it("prints the map on its own page, then the doc", () => {
    const page = printable("Spring Launch Plan", doc, "data:image/png;base64,AAAA");
    expect(page.indexOf('<div class="map"><img src="data:image/png;base64,AAAA"')).toBeLessThan(
      page.indexOf("<h1>Spring Launch Plan</h1>"),
    );
    expect(printable("Doc", doc, null)).not.toContain('class="map"');
    expect(printable('A "quoted" <title>', "", null)).toContain(
      "<title>A &quot;quoted&quot; &lt;title&gt;</title>",
    );
  });
});
