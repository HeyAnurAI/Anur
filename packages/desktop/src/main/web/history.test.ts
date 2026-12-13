import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HistoryStore, KEEP_PAGES, matchHistory } from "./history.ts";

const store = () => new HistoryStore(mkdtempSync(path.join(tmpdir(), "anur-history-")));

describe("a person's page history", () => {
  it("keeps pages that opened, newest first, one row an address, with their titles", async () => {
    const h = store();
    await h.note("https://linear.app/team", "Team", 1);
    await h.note("https://github.com/", "", 2);
    await h.retitle("https://github.com/", "GitHub");
    await h.note("https://linear.app/team", "", 3);
    expect(await h.search("")).toEqual([
      { url: "https://linear.app/team", title: "Team", at: 3 },
      { url: "https://github.com/", title: "GitHub", at: 2 },
    ]);
  });

  it("leaves out anything that isn't a web page", async () => {
    const h = store();
    await h.note("file:///etc/hosts");
    await h.note("anur://open");
    expect(await h.all()).toEqual([]);
  });

  it("is read again from this Mac, and cleared", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "anur-history-"));
    await new HistoryStore(dir).note("https://linear.app/", "Linear", 1);
    const again = new HistoryStore(dir);
    expect((await again.all()).map((p) => p.url)).toEqual(["https://linear.app/"]);
    await again.clear();
    expect(await new HistoryStore(dir).all()).toEqual([]);
  });

  it("keeps the newest pages only", async () => {
    const h = store();
    for (let i = 0; i <= KEEP_PAGES; i++) await h.note(`https://site${String(i)}.com/`, "", i);
    const all = await h.all();
    expect(all).toHaveLength(KEEP_PAGES);
    expect(all.at(-1)?.url).toBe("https://site1.com/");
  });
});

describe("history offered for what's typed", () => {
  const pages = [
    { url: "https://linear.app/team/issue/ANU-12", title: "Fix tabs", at: 1 },
    { url: "https://github.com/hianur/anur", title: "Anur", at: 3 },
    { url: "https://linear.app/team", title: "Team", at: 2 },
  ];

  it("matches every word in the address or title, newest first", () => {
    expect(matchHistory(pages, "linear").map((p) => p.at)).toEqual([2, 1]);
    expect(matchHistory(pages, "linear tabs").map((p) => p.at)).toEqual([1]);
    expect(matchHistory(pages, "ANUR").map((p) => p.at)).toEqual([3]);
    expect(matchHistory(pages, "", 2).map((p) => p.at)).toEqual([3, 2]);
  });
});
