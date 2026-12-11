import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { listTree, Markdown } from "./Markdown.tsx";

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

describe("a code block in a reply", () => {
  it("has its language and a Copy button over the code as written", () => {
    const out = html("Run:\n\n```bash\npnpm release:brew 0.1.0\n  --flag <x>\n```");
    expect(out).toContain('<span class="md-codeblock-lang">bash</span>');
    expect(out).toContain('aria-label="Copy code"');
    expect(out).toContain("<code>pnpm release:brew 0.1.0\n  --flag &lt;x&gt;</code>");
  });

  it("has Copy with no language too, and while it's still streaming", () => {
    const out = html("```\nName: Daily X drafts\nSchedule: 0 10 * * *");
    expect(out).toContain('aria-label="Copy code"');
    expect(out).toContain("<code>Name: Daily X drafts\nSchedule: 0 10 * * *</code>");
  });

  it("drops a list's indent from a block fenced inside it", () => {
    const out = html("1. Run:\n   ```\n   pnpm test\n     nested\n   ```");
    expect(out).toContain("<code>pnpm test\n  nested</code>");
  });

  it("keeps Markdown inside code as written", () => {
    const out = html("```md\n- **not bold**\n# not a heading\n```");
    expect(out).toContain("<code>- **not bold**\n# not a heading</code>");
    expect(out).not.toContain("md-bold");
  });
});

describe("lists in a reply", () => {
  it("keeps a numbered list's numbers, starting where it starts", () => {
    expect(html("1. One\n2. Two")).toContain('<ol class="think-list"><li>');
    expect(html("3. Three\n4. Four")).toContain('<ol class="think-list" start="3">');
  });

  it("nests an indented list inside its item", () => {
    const out = html("- Fruit\n  - Apple\n  - Pear\n- Veg");
    expect(out).toBe(
      '<div class="md-lists"><ul class="think-list"><li><span>Fruit</span><ul class="think-list">' +
        "<li><span>Apple</span></li><li><span>Pear</span></li></ul></li>" +
        "<li><span>Veg</span></li></ul></div>",
    );
  });

  it("nests bullets under numbers, and numbers under bullets", () => {
    const tree = listTree(["1. Steps", "   - a", "   - b", "2. Then", "    1. x"]);
    expect(tree).toEqual([
      {
        ordered: true,
        start: 1,
        items: [
          {
            text: "Steps",
            task: null,
            lists: [
              {
                ordered: false,
                start: 1,
                items: [
                  { text: "a", task: null, lists: [] },
                  { text: "b", task: null, lists: [] },
                ],
              },
            ],
          },
          {
            text: "Then",
            task: null,
            lists: [{ ordered: true, start: 1, items: [{ text: "x", task: null, lists: [] }] }],
          },
        ],
      },
    ]);
  });

  it("goes back out a level, and three deep", () => {
    const tree = listTree(["- a", "  - b", "    - c", "- d"]);
    expect(tree[0]?.items.map((i) => i.text)).toEqual(["a", "d"]);
    expect(tree[0]?.items[0]?.lists[0]?.items[0]?.lists[0]?.items[0]?.text).toBe("c");
  });

  it("starts a new list where bullets follow numbers", () => {
    expect(listTree(["1. a", "- b"]).map((l) => l.ordered)).toEqual([true, false]);
  });

  it("continues an item with a line under it that isn't one", () => {
    expect(listTree(["- a long", "  item", "- b"])[0]?.items.map((i) => i.text)).toEqual([
      "a long item",
      "b",
    ]);
  });

  it("shows a task's box, ticked or not", () => {
    const out = html("- [ ] Draft\n- [x] Send");
    expect(out).toContain('<li class="md-task"><input type="checkbox" disabled=""');
    expect(out).toContain('aria-label="Done"');
    expect(out).toContain('aria-label="Not done"');
    expect(out).toContain("<span>Draft</span>");
  });

  it("keeps inline styles inside items", () => {
    expect(html("- **Did drafts arrive** in `#self`?")).toContain(
      '<span class="md-bold">Did drafts arrive</span>',
    );
  });
});

describe("other blocks in a reply", () => {
  it("draws a rule for ---, *** and * * *", () => {
    for (const r of ["---", "***", "* * *", "___"])
      expect(html(`Above\n\n${r}\n\nBelow`)).toContain('<hr class="md-rule"/>');
  });

  it("reads --- under a line of text as a rule, not more text", () => {
    expect(html("Title\n---")).toBe(
      '<p><span><span><span>Title</span></span></span></p><hr class="md-rule"/>',
    );
  });

  it("gives a heading its level", () => {
    expect(html("## Steps")).toContain('class="think-heading h2"');
  });

  it("still draws tables and callouts", () => {
    expect(html("| a | b |\n|---|---|\n| 1 | 2 |")).toContain("<table");
    expect(html("> [!tip] Hi\n> body")).toContain("md-callout green");
  });
});

describe("links in a reply", () => {
  it("makes a Markdown link to the web a link", () => {
    expect(html("See [the tap](https://github.com/HiAnur/homebrew-tap).")).toContain(
      '<a class="md-link" href="https://github.com/HiAnur/homebrew-tap" title="https://github.com/HiAnur/homebrew-tap">the tap</a>',
    );
  });

  it("keeps a link's bold text bold, and drops a title after its address", () => {
    const out = html('[**PR**](https://x.test/1 "title")');
    expect(out).toContain('<a class="md-link md-bold" href="https://x.test/1"');
  });

  it("makes a bare web address a link, without the full stop after it", () => {
    const out = html("Open https://apps.heyanur.ai/mac/Anur.dmg.");
    expect(out).toContain('href="https://apps.heyanur.ai/mac/Anur.dmg"');
    expect(out).toContain("</a><span>.</span>");
  });

  it("never links javascript:, files or wiki links", () => {
    expect(html("[x](javascript:alert(1))")).not.toContain("<a");
    expect(html("[x](file:///etc/passwd)")).not.toContain("<a");
    expect(html("[[Folder/Plan]]")).not.toContain("<a");
  });

  it("leaves an address in inline code as code", () => {
    const out = html("`https://x.test/a`");
    expect(out).not.toContain("<a");
    expect(out).toContain('<span class="md-code">https://x.test/a</span>');
  });

  it("leaves snake_case and an image's source alone", () => {
    expect(html("a_b_c")).toContain("<span>a_b_c</span>");
    expect(html("![shot](https://x.test/p.png)")).not.toContain("<a");
  });
});

describe("text that looks like HTML", () => {
  it("is shown, never run", () => {
    const out = html('<script>alert(1)</script> <img src=x onerror="alert(1)">');
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;script&gt;");
  });

  it("can't break out of a link's address", () => {
    const out = html('[x](https://a.test/"onmouseover="alert(1))');
    expect(out).not.toContain('onmouseover="');
  });
});
