import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { around, searchSections, sectionHitsText } from "./section-search.ts";

function folder() {
  const root = mkdtempSync(path.join(tmpdir(), "anur-sections-"));
  mkdirSync(path.join(root, "notes"));
  writeFileSync(
    path.join(root, "Plan.md"),
    "# Plan\n\nThe launch.\n\n## Retry timing\n\nEach retry waits 30 seconds.\nThen they back off.\n\n### Limits\n\nAt most five, and retry timing doubles.\n\n## Pricing\n\nNo retry here, but timing matters.\n",
  );
  writeFileSync(
    path.join(root, "notes", "Ops.md"),
    "# Ops\n\n## Pager\n\nRetry the page after timing out.\n",
  );
  writeFileSync(path.join(root, "Cloud.md"), "# Cloud\n\nRetry timing in the cloud.\n");
  return { path: root, docs: ["Plan.md", "notes/Ops.md", "Cloud.md"], offloaded: ["Cloud.md"] };
}

describe("anur_search_sections", () => {
  it("finds the sections whose own text has every word, with the matching lines", async () => {
    const found = await searchSections(folder(), "retry timing");
    expect(found.hits.map((h) => [h.doc, h.path.join(" > ")])).toEqual([
      ["Plan.md", "Plan > Retry timing"],
      // A subsection is a section of its own, found on its own words.
      ["Plan.md", "Plan > Retry timing > Limits"],
      ["Plan.md", "Plan > Pricing"],
      ["notes/Ops.md", "Ops > Pager"],
    ]);
    expect(found.hits[0]?.lines).toEqual([
      { line: 5, text: "## Retry timing" },
      { line: 7, text: "Each retry waits 30 seconds." },
    ]);
    expect(found.skipped).toBe(1);
  });

  it("shows a long section's lines with the most of the words, cut around the match", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "anur-sections-"));
    const filler =
      "We talked about the weather and the garden for a while, then the menu, then the guests, then music. ";
    writeFileSync(
      path.join(root, "Chats.md"),
      [
        "# Chats",
        "## Dinner",
        "Korean BBQ dishes for a crowd.",
        "Korean side dishes: kimchi.",
        "More Korean ideas.",
        `${filler}${filler}By the way, I've tried three Korean restaurants in my city.`,
      ].join("\n\n"),
    );
    const found = await searchSections(
      { path: root, docs: ["Chats.md"], offloaded: [] },
      "korean restaurant",
    );
    const lines = found.hits[0]?.lines.map((l) => l.text) ?? [];
    // The fourth mention, but the only line with both words: it's shown, ahead of the third.
    expect(lines).toHaveLength(3);
    expect(lines).not.toContain("More Korean ideas.");
    expect(lines[2]).toMatch(/^….*three Korean restaurants in my city\.$/);
  });

  it("shows a long line's whole sentences from the match on, so the fact after it shows", () => {
    const line =
      "We talked about the weather and the garden for a while, then the menu, then music. I'll go with the customized jewelry option. I found a necklace like the one I got for my sister's birthday, which was $75. Then we talked budgets for a long while, and the rest of the evening.";
    expect(around(line, ["jewelry"])).toBe(
      "…I'll go with the customized jewelry option. I found a necklace like the one I got for my sister's birthday, which was $75. Then we talked budgets for a long while, and the rest of the evening.",
    );
  });

  it("cuts one very long sentence around the match", () => {
    const shown = around(`${"x ".repeat(300)}jewelry ${"y ".repeat(300)}`, ["jewelry"]);
    expect(shown).toContain("jewelry");
    expect(shown.length).toBeLessThan(410);
  });

  it("shows the sections with most of the words when none has them all", async () => {
    const found = await searchSections(folder(), "retry timing doubles nowhere");
    expect(found.partial).toBe(true);
    expect(found.hits.map((h) => [h.path.at(-1), h.has])).toEqual([
      ["Limits", ["retry", "timing", "doubles"]],
      ["Retry timing", ["retry", "timing"]],
      ["Pricing", ["retry", "timing"]],
      ["Pager", ["retry", "timing"]],
    ]);
    const text = sectionHitsText("retry timing doubles nowhere", found);
    expect(text).toMatch(
      /^No section has every word of "retry timing doubles nowhere"\. The 4 with the most/,
    );
    expect(text).toContain(
      "- Plan.md > Plan > Retry timing > Limits (has: retry, timing, doubles)",
    );
  });

  it("finds a word where a word starts, never inside another", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "anur-sections-"));
    writeFileSync(
      path.join(root, "Calls.md"),
      "# Calls\n\n## Delta\n\nLesson: offline mode.\n\n## Acme\n\nThey need SSO, and renewals.\n",
    );
    const at = (q: string) =>
      searchSections({ path: root, docs: ["Calls.md"], offloaded: [] }, q).then((f) =>
        f.hits.map((h) => h.path.at(-1)),
      );
    expect(await at("sso")).toEqual(["Acme"]);
    expect(await at("renewal")).toEqual(["Acme"]);
  });

  it("finds nothing past a one-word search that misses", async () => {
    const found = await searchSections(folder(), "nowhere");
    expect(found.hits).toEqual([]);
    expect(found.partial).toBeUndefined();
  });

  it("leaves out docs still in iCloud, and says so", async () => {
    const found = await searchSections(folder(), "cloud");
    expect(found.hits).toEqual([]);
    expect(sectionHitsText("cloud", found)).toBe(
      'No section has every word of "cloud". 1 docs still in iCloud weren\'t searched.',
    );
  });

  it("asks for every hit to be read when there are several, as a later one may update an earlier", async () => {
    expect(sectionHitsText("retry timing", await searchSections(folder(), "retry timing"))).toMatch(
      /^4 sections with every word of "retry timing": read every one that could hold the answer/,
    );
    expect(sectionHitsText("pager", await searchSections(folder(), "pager"))).toMatch(
      /^1 section with every word of "pager" \(read it with anur_read_section\):/,
    );
  });

  it("answers with doc and heading path, then each line", async () => {
    const text = sectionHitsText("pager", await searchSections(folder(), "pager"));
    expect(text).toContain("- notes/Ops.md > Ops > Pager\n  3: ## Pager");
  });
});

describe("sections close in meaning", () => {
  const close = [
    {
      doc: "Me.md",
      path: ["Me", "Education"],
      line: 3,
      text: "## Education\n\nI did my BS at UCLA.",
      score: 0.71,
    },
  ];

  it("follow the word hits, each with its first line after the heading, at its own line", async () => {
    const text = sectionHitsText("pager", await searchSections(folder(), "pager"), close);
    expect(text).toMatch(/notes\/Ops\.md > Ops > Pager[\s\S]*1 more close in meaning/);
    expect(text).toContain("- Me.md > Me > Education\n  5: I did my BS at UCLA.");
  });

  it("show when no section has the words", async () => {
    const text = sectionHitsText("degree", await searchSections(folder(), "degree"), close);
    expect(text).toMatch(/^No section has every word of "degree"\.\n1 more close in meaning/);
  });
});
