import { describe, expect, it } from "vitest";
import { followDocMoves } from "./doc-moves.ts";
import { loadPlace, savePlace } from "./doc-place.ts";
import { mapPlaces } from "./map-place.ts";
import { keepSet, keptSet } from "./map-view-state.ts";

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => {
      data.clear();
    },
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => {
      data.delete(k);
    },
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

describe("a moved doc's kept things", () => {
  it("follow it to its new path: Page or Map, the map's folds and where the map was", () => {
    const store = memory();
    savePlace(store, "/space", "product/Strategy.md", {
      view: "map",
      section: ["Strategy", "Plans"],
    });
    keepSet("folded", "product/Strategy.md", new Set(["a1"]), store);
    mapPlaces.set("tab1|product/Strategy.md", { x: 1 } as never);
    followDocMoves(
      [{ from: "product/Strategy.md", to: "product/b2b/Strategy.md" }],
      "/space",
      store,
    );
    expect(loadPlace(store, "/space", "product/b2b/Strategy.md")).toEqual({
      view: "map",
      section: ["Strategy", "Plans"],
    });
    expect([...keptSet("folded", "product/b2b/Strategy.md", store)]).toEqual(["a1"]);
    expect(mapPlaces.get("tab1|product/b2b/Strategy.md")).toEqual({ x: 1 });
  });
});
