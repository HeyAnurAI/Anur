import { describe, expect, it } from "vitest";
import { keepSet, keptSet } from "./map-view-state.ts";

const memory = (): Storage => {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => {
      m.clear();
    },
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => m.delete(k),
    setItem: (k, v) => m.set(k, v),
  };
};

describe("map view state", () => {
  it("keeps each set per doc and per kind", () => {
    const store = memory();
    keepSet("unfolded", "a.md", new Set(["x"]), store);
    keepSet("folded", "a.md", new Set(["y"]), store);
    expect([...keptSet("unfolded", "a.md", store)]).toEqual(["x"]);
    expect([...keptSet("folded", "a.md", store)]).toEqual(["y"]);
    expect(keptSet("unfolded", "b.md", store).size).toBe(0);
  });

  it("reads branch folds saved before under the same key", () => {
    const store = memory();
    store.setItem("anur.map-folded:a.md", JSON.stringify(["old", 3]));
    expect([...keptSet("folded", "a.md", store)]).toEqual(["old"]);
  });

  it("forgets an emptied set and survives bad data", () => {
    const store = memory();
    keepSet("folded", "a.md", new Set(["y"]), store);
    keepSet("folded", "a.md", new Set(), store);
    expect(store.length).toBe(0);
    store.setItem("anur.map-unfolded:a.md", "{not json");
    expect(keptSet("unfolded", "a.md", store).size).toBe(0);
  });
});
