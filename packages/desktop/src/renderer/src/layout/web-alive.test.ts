import { describe, expect, it } from "vitest";
import { aliveWebTabs, shownNow } from "./web-alive.ts";
import { noTabs, open, openBehind, select, type Tabs } from "./tabs.ts";

/** Tabs a.md, then sites 1 to n, each in its own tab, with a.md in front. */
function withSites(n: number): Tabs {
  let t = open(noTabs, "a.md");
  for (let i = 1; i <= n; i++) t = open(t, `https://site${String(i)}.com/`, true);
  return select(t, t.tabs[0]?.id ?? "");
}

describe("web tabs kept alive", () => {
  it("keeps the one in front, though never shown before", () => {
    const t = withSites(1);
    const front = select(t, t.tabs[1]?.id ?? "");
    expect(aliveWebTabs(front, []).map((x) => x.url)).toEqual(["https://site1.com/"]);
  });

  it("keeps the person's 4 most recently shown, and lets older ones unload", () => {
    const t = withSites(6);
    const ids = t.tabs.slice(1).map((x) => x.id);
    let recent: string[] = [];
    for (const id of ids) recent = shownNow(recent, id);
    // Shown 1 to 6, so 3 to 6 are the newest four; a.md is in front.
    expect(aliveWebTabs(t, recent).map((x) => x.url)).toEqual([
      "https://site3.com/",
      "https://site4.com/",
      "https://site5.com/",
      "https://site6.com/",
    ]);
  });

  it("keeps every tab in an agent's group, however many", () => {
    let t = open(noTabs, "a.md");
    for (let i = 1; i <= 6; i++)
      t = openBehind(t, `https://agent${String(i)}.com/`, { thread: "th1", name: "One" });
    expect(aliveWebTabs(t, [])).toHaveLength(6);
  });

  it("leaves out docs, and a tab whose page has gone back to a doc", () => {
    const t = withSites(1);
    const id = t.tabs[1]?.id ?? "";
    const back = {
      ...t,
      tabs: t.tabs.map((x) =>
        x.id === id ? { ...x, index: 0, history: ["b.md", "https://site1.com/"] } : x,
      ),
    };
    expect(aliveWebTabs(back, [id])).toEqual([]);
  });

  it("orders by tab id, so dragging tabs never moves a page", () => {
    const t = withSites(3);
    const recent = t.tabs.slice(1).map((x) => x.id);
    const dragged = {
      ...t,
      tabs: [t.tabs[0], t.tabs[3], t.tabs[1], t.tabs[2]].filter((x) => x !== undefined),
    };
    expect(aliveWebTabs(dragged, recent)).toEqual(aliveWebTabs(t, recent));
  });
});
