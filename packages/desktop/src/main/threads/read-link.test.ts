import { describe, expect, it } from "vitest";
import { htmlText } from "../folder/html-text.ts";
import { pageText, readLink } from "./read-link.ts";

describe("a link a person added", () => {
  it("reads a page as its words, without scripts or tags", () => {
    expect(
      pageText(
        "<html><head><style>p{}</style><script>evil()</script></head><body><h1>Spec</h1><p>Ship &amp; test.</p></body></html>",
      ),
    ).toBe("Spec\n Ship & test.");
  });

  it("says why when a page can't be read", async () => {
    const notFound = (() => Promise.resolve(new Response("nope", { status: 404 }))) as typeof fetch;
    expect(await readLink("https://example.com/x", notFound)).toEqual({
      error: "https://example.com/x answered 404.",
    });
    const image = (() =>
      Promise.resolve(
        new Response("x", { status: 200, headers: { "content-type": "image/png" } }),
      )) as typeof fetch;
    expect(await readLink("https://example.com/x.png", image)).toEqual({
      error: "https://example.com/x.png isn't a page of text (image/png).",
    });
  });
});

describe("a page made to be slow to read", () => {
  // Anur takes 2 MB of a page: made of "<", it froze the app.
  it.each(["<", "<script ", "<!--", "</script ", "<svg></script>"])(
    "of %s is read at once",
    (s) => {
      const page = s.repeat(Math.ceil((2 * 1024 * 1024) / s.length));
      const from = performance.now();
      pageText(page);
      htmlText(page);
      expect(performance.now() - from).toBeLessThan(2000);
    },
  );

  it("keeps the text after an element never closed", () => {
    expect(pageText("<p>a</p><script>x</script><style>b <b>c</b>")).toBe("a\n b c");
  });

  it("reads an entity once: a page writing &lt; keeps it", () => {
    expect(pageText("<p>&amp;lt;b&amp;gt; &lt;i&gt;</p>")).toBe("&lt;b&gt; <i>");
  });
});
