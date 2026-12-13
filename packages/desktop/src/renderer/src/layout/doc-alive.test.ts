import { describe, expect, it } from "vitest";
import { aliveDocs, KEEP_RECENT_DOCS } from "./doc-alive.ts";
import { shownNow } from "./web-alive.ts";
import { close, noTabs, open, select, type Tabs } from "./tabs.ts";

/** Each doc in its own tab, the last in front. */
function tabsOn(...docs: string[]): Tabs {
  let t = noTabs;
  for (const d of docs) t = open(t, d, true);
  return t;
}
/** Shown in this order, so the last is the newest. */
const shownIn = (...docs: string[]) => docs.reduce<string[]>((r, d) => shownNow(r, d), []);

describe("doc tabs kept alive", () => {
  it("keeps 3, the one in front among them", () => {
    expect(KEEP_RECENT_DOCS).toBe(3);
    const t = tabsOn("a.md", "b.md", "c.md", "d.md", "e.md");
    expect(aliveDocs(t, shownIn("a.md", "b.md", "c.md", "d.md"), "e.md")).toEqual([
      "c.md",
      "d.md",
      "e.md",
    ]);
  });

  it("keeps the most recently shown, not the tabs beside the one in front", () => {
    const t = tabsOn("a.md", "b.md", "c.md", "d.md", "e.md");
    // Back and forth between a and e, which sit at either end of the strip.
    expect(aliveDocs(t, shownIn("b.md", "a.md", "e.md"), "a.md")).toEqual(["a.md", "b.md", "e.md"]);
  });

  it("keeps the 3 last shown while a web tab or another view is in front", () => {
    const t = open(tabsOn("a.md", "b.md", "c.md", "d.md"), "https://site.com/", true);
    expect(aliveDocs(t, shownIn("a.md", "b.md", "c.md", "d.md"), null)).toEqual([
      "b.md",
      "c.md",
      "d.md",
    ]);
  });

  it("lets a doc go once no tab shows it, and the next most recent takes its place", () => {
    const t = tabsOn("a.md", "b.md", "c.md", "d.md");
    const shown = shownIn("a.md", "b.md", "c.md", "d.md");
    const gone = close(t, t.tabs.find((x) => x.history[0] === "c.md")?.id ?? "");
    expect(aliveDocs(gone, shown, "d.md")).toEqual(["a.md", "b.md", "d.md"]);
  });

  it("lets a doc go when its tab moves on to another, as a link followed in the tab", () => {
    const t = tabsOn("a.md", "b.md");
    const moved = open(t, "z.md");
    expect(aliveDocs(moved, shownIn("a.md", "b.md"), "z.md")).toEqual(["a.md", "z.md"]);
  });

  it("keeps one page for a doc shown in two tabs", () => {
    let t = tabsOn("a.md", "b.md");
    t = open(t, "a.md", true);
    t = select(t, t.tabs[2]?.id ?? "");
    expect(aliveDocs(t, shownIn("b.md", "a.md"), "a.md")).toEqual(["a.md", "b.md"]);
  });

  it("orders by path, so switching never moves a page in the DOM", () => {
    const t = tabsOn("a.md", "b.md", "c.md");
    const one = aliveDocs(t, shownIn("a.md", "b.md", "c.md"), "c.md");
    const other = aliveDocs(t, shownIn("c.md", "b.md", "a.md"), "a.md");
    expect(one).toEqual(other);
  });

  it("keeps none with no tabs", () => {
    expect(aliveDocs(noTabs, shownIn("a.md"), null)).toEqual([]);
  });
});
