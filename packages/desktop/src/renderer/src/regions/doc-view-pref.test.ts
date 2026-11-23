import { describe, expect, it } from "vitest";
import { loadDocView, saveDocView } from "./doc-view-pref.ts";

const store = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
  };
};

describe("which view a doc opens in", () => {
  it("is the map unless the page was picked", () => {
    const at = (v: string | null) => ({ getItem: () => v });
    expect(loadDocView(at(null), "/a")).toBe("map");
    expect(loadDocView(at("page"), "/a")).toBe("page");
    expect(loadDocView(at("nonsense"), "/a")).toBe("map");
    expect(
      loadDocView(
        {
          getItem: () => {
            throw new Error("blocked");
          },
        },
        "/a",
      ),
    ).toBe("map");
  });

  it("is kept per space, a space without its own taking the earlier, app-wide one", () => {
    const s = store();
    s.setItem("anur.docView", "page");
    saveDocView(s, "map", "/work/Engineering");
    expect(loadDocView(s, "/work/Engineering")).toBe("map");
    expect(loadDocView(s, "/home/Party")).toBe("page");
    saveDocView(s, "map", "/home/Party");
    saveDocView(s, "page", "/work/Engineering");
    expect([loadDocView(s, "/work/Engineering"), loadDocView(s, "/home/Party")]).toEqual([
      "page",
      "map",
    ]);
  });
});
