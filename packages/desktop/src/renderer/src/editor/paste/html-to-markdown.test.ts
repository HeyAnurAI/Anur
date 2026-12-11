import { describe, expect, it } from "vitest";
import { htmlToMarkdown, looksLikeMarkdown, markdownFromClipboard } from "./html-to-markdown.ts";

/** What Google Docs puts on the clipboard: a "not bold" wrapper, and every style on a span. */
const docs = (body: string) =>
  `<meta charset='utf-8'><meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1">${body}</b>`;
const span = (text: string, style = "font-weight:400;font-style:normal") =>
  `<span style="font-size:11pt;font-family:Arial;${style};white-space:pre;white-space:pre-wrap;">${text}</span>`;

describe("a paste from Google Docs", () => {
  it("keeps headings, bold, italic, struck text and links", () => {
    const html = docs(
      `<h1 dir="ltr">${span("Launch plan", "font-weight:700")}</h1>` +
        `<p dir="ltr">${span("We ship on ")}${span("Friday ", "font-weight:700")}${span("maybe", "font-style:italic")}${span(" not ")}${span("Monday", "text-decoration:line-through")}${span(", see ")}<a href="https://example.com/a_b">${span("the plan", "text-decoration:underline")}</a></p>`,
    );
    expect(htmlToMarkdown(html)).toBe(
      "# Launch plan\n\nWe ship on **Friday** *maybe* not ~~Monday~~, see [the plan](https://example.com/a_b)",
    );
  });

  it("nests a list that sits beside its item, and keeps the list tight", () => {
    const li = (text: string) =>
      `<li dir="ltr"><p dir="ltr" role="presentation">${span(text)}</p></li>`;
    const html = docs(
      `<ul>${li("One")}<ul>${li("Under one")}<ul>${li("Deeper")}</ul></ul>${li("Two")}</ul><ol>${li("First")}${li("Second")}</ol>`,
    );
    expect(htmlToMarkdown(html)).toBe(
      "- One\n    - Under one\n        - Deeper\n- Two\n\n1. First\n2. Second",
    );
  });

  it("makes a table's first row its header, and escapes a bar in a cell", () => {
    const td = (text: string) => `<td><p dir="ltr">${span(text)}</p></td>`;
    const html = docs(
      `<div dir="ltr"><table><colgroup><col width="100"/><col width="100"/></colgroup><tbody><tr>${td("Name")}${td("Owner")}</tr><tr>${td("Spec")}${td("A | B")}</tr></tbody></table></div>`,
    );
    expect(htmlToMarkdown(html)).toBe("| Name | Owner |\n| --- | --- |\n| Spec | A \\| B |");
  });

  it("leaves no blank lines piled up between paragraphs", () => {
    const html = docs(`<p>${span("One")}</p><br /><br /><p>${span("Two")}</p>`);
    expect(htmlToMarkdown(html)).toBe("One\n\nTwo");
  });
});

describe("a paste from a web page, Notion or Slack", () => {
  it("keeps what plain HTML says", () => {
    const html =
      "<html><head><style>p{color:red}</style></head><body><!--StartFragment--><h2>Scope</h2><p>Hi <strong>there</strong>, <em>you</em> and <code>x_y</code></p><blockquote><p>Quoted</p></blockquote><hr><!--EndFragment--></body></html>";
    expect(htmlToMarkdown(html)).toBe(
      "## Scope\n\nHi **there**, *you* and `x_y`\n\n> Quoted\n\n---",
    );
  });

  it("numbers a list, nests one inside an item and keeps ticked boxes", () => {
    const html =
      '<ol><li>a</li><li>b<ul><li>c</li></ul></li></ol><ul><li><input type="checkbox" checked> done</li><li><input type="checkbox"> to do</li></ul>';
    expect(htmlToMarkdown(html)).toBe("1. a\n2. b\n    - c\n\n- [x] done\n- [ ] to do");
  });

  it("keeps a code block with its language", () => {
    expect(htmlToMarkdown('<pre><code class="language-js">let a = 1;\n</code></pre>')).toBe(
      "```js\nlet a = 1;\n```",
    );
  });

  it("keeps a table with its header and a picture on the web", () => {
    const html =
      '<table><thead><tr><th>Q</th><th>Revenue</th></tr></thead><tbody><tr><td>Q1</td><td>10</td></tr></tbody></table><p><img src="https://example.com/a.png" alt="Chart"><img src="data:image/png;base64,AAAA" alt="Pasted"></p>';
    expect(htmlToMarkdown(html)).toBe(
      "| Q | Revenue |\n| --- | --- |\n| Q1 | 10 |\n\n![Chart](https://example.com/a.png)",
    );
  });

  it("escapes only what would change how the text reads", () => {
    const html =
      "<p>snake_case and 5 * 3 stay; *stars* and _unders_ and [[link]] and <b>b</b> &lt;div&gt;</p><p># not a heading</p><p>1. not a list</p><p>- not a bullet</p>";
    expect(htmlToMarkdown(html)).toBe(
      "snake_case and 5 * 3 stay; \\*stars\\* and \\_unders\\_ and \\[[link]] and **b** \\<div>\n\n\\# not a heading\n\n1\\. not a list\n\n\\- not a bullet",
    );
  });
});

describe("a paste from Word", () => {
  it("reads its list paragraphs as a list", () => {
    const item = (cls: string, level: number, mark: string, text: string) =>
      `<p class=${cls} style='text-indent:-.25in;mso-list:l0 level${String(level)} lfo1'><![if !supportLists]><span style='font-family:Symbol'>${mark}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;</span></span><![endif]>${text}</p>`;
    const html =
      `<p class=MsoNormal>Steps:</p>` +
      item("MsoListParagraphCxSpFirst", 1, "·", "Write the <b>spec</b>") +
      item("MsoListParagraphCxSpMiddle", 2, "o", "Review it") +
      item("MsoListParagraphCxSpLast", 1, "·", "Ship") +
      item("MsoListParagraphCxSpFirst", 1, "1.", "First") +
      item("MsoListParagraphCxSpLast", 1, "2.", "Second");
    expect(htmlToMarkdown(html)).toBe(
      "Steps:\n\n- Write the **spec**\n    - Review it\n- Ship\n\n1. First\n2. Second",
    );
  });
});

describe("choosing between the HTML and the plain text", () => {
  it("takes the HTML when it says more than the text", () => {
    expect(markdownFromClipboard("<p>Hi <b>there</b></p>", "Hi there")).toBe("Hi **there**");
  });

  it("keeps the space copied before or after a few words", () => {
    expect(markdownFromClipboard("<span> and </span><b>this </b>", " and this ")).toBe(
      " and **this** ",
    );
  });

  it("takes the plain text when the HTML adds nothing", () => {
    expect(markdownFromClipboard('<span style="color:red">Hi there</span>', "Hi there")).toBeNull();
    expect(markdownFromClipboard("", "Hi")).toBeNull();
  });

  it("takes the plain text when it is Markdown already", () => {
    const plain = "## Scope\n\nSee [[Pricing]] and **this**";
    expect(looksLikeMarkdown(plain)).toBe(true);
    expect(markdownFromClipboard("<h2>Scope</h2><p>See <a>Pricing</a></p>", plain)).toBeNull();
    expect(looksLikeMarkdown("A plain line.\nAnother - with a dash, 2 * 3 and a_b")).toBe(false);
  });

  it("takes the plain text from a code editor", () => {
    const html =
      '<meta charset=\'utf-8\'><div style="color: #d4d4d4;background-color: #1e1e1e;font-family: Menlo, monospace;font-weight: normal;white-space: pre;"><div><span style="color: #569cd6;font-weight: bold;">const</span><span> a = 1;</span></div></div>';
    expect(markdownFromClipboard(html, "const a = 1;")).toBeNull();
  });
});
