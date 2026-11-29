import { describe, expect, it } from "vitest";
import { cleanAddress, linkMarkdown, linkRemoval, opensOutside, webLinks } from "./web.ts";

describe("webLinks", () => {
  it("reads each outside link with its label and where it is", () => {
    const text = "See [Site](https://heyanur.ai) and [chat](claude://claude.ai/epitaxy/local_1).";
    const links = webLinks(text);
    expect(links.map((l) => [l.label, l.url])).toEqual([
      ["Site", "https://heyanur.ai"],
      ["chat", "claude://claude.ai/epitaxy/local_1"],
    ]);
    const first = links[0];
    expect(first && text.slice(first.from, first.to)).toBe("[Site](https://heyanur.ai)");
  });

  it("leaves out images, links to docs, and links shown in code", () => {
    const text = [
      "![logo](https://x.com/a.png)",
      "[Plan](Plan.md)",
      "`[a](https://in.code)`",
      "```",
      "[b](https://in.fence)",
      "```",
      "[kept](https://kept.com)",
    ].join("\n");
    expect(webLinks(text).map((l) => l.url)).toEqual(["https://kept.com"]);
  });

  it("reads an address in angle brackets and an escaped label", () => {
    expect(webLinks("[a \\[b\\]](<https://x.com/a b>)")).toMatchObject([
      { label: "a [b]", url: "https://x.com/a b" },
    ]);
  });

  it("reads what linkMarkdown writes", () => {
    const md = linkMarkdown("Logo [v2]", "https://x.com/a (1)");
    expect(webLinks(md)).toMatchObject([{ label: "Logo [v2]", url: "https://x.com/a (1)" }]);
    expect(linkMarkdown("", "https://x.com")).toBe("[https://x.com](https://x.com)");
  });
});

describe("opensOutside", () => {
  it("opens the web, mail, Claude and Obsidian, and nothing that runs on the Mac", () => {
    for (const url of ["https://a.com", "mailto:a@b.co", "claude://x", "obsidian://open?v=1"])
      expect(opensOutside(url)).toBe(true);
    for (const url of ["file:///etc/passwd", "javascript:alert(1)", "ssh://x", "Plan.md"])
      expect(opensOutside(url)).toBe(false);
  });
});

describe("cleanAddress", () => {
  it("takes off the brackets and quotes an address is pasted in, keeping the first of several", () => {
    expect(cleanAddress(" <claude://claude.ai/a><claude://claude.ai/a> ")).toBe(
      "claude://claude.ai/a",
    );
    expect(cleanAddress("<https://x.com>")).toBe("https://x.com");
    expect(cleanAddress('"heyanur.ai"')).toBe("heyanur.ai");
    expect(cleanAddress("https://x.com/a")).toBe("https://x.com/a");
  });

  it("reads a link already written with brackets inside its address as the address in them", () => {
    const stored = "[Hyperlink 1](<https://<claude://claude.ai/a><claude://claude.ai/a>>)";
    expect(webLinks(stored)).toMatchObject([{ label: "Hyperlink 1", url: "claude://claude.ai/a" }]);
  });
});

describe("linkRemoval", () => {
  const cut = (doc: string) => {
    const l = webLinks(doc)[0];
    if (!l) throw new Error("no link");
    const r = linkRemoval(doc, l.from, l.to);
    return doc.slice(0, r.from) + doc.slice(r.to);
  };

  it("takes a link alone on its line out with its line, leaving no gap", () => {
    expect(cut("## A\n\nText.\n\n[Hyperlink 1](https://x.com)\n\n## B\n")).toBe(
      "## A\n\nText.\n\n## B\n",
    );
    expect(cut("## A\n\n[Hyperlink 1](https://x.com)\n")).toBe("## A\n");
  });

  it("takes a link among words out with the space before it", () => {
    expect(cut("See it [here](https://x.com) now.\n")).toBe("See it now.\n");
  });
});
