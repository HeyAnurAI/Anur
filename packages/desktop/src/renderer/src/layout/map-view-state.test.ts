import { describe, expect, it } from "vitest";
import {
  focusIndex,
  keepFocus,
  keptFocus,
  followBoxes,
  keepPlaces,
  keepSet,
  keptPlaces,
  keptSet,
  mapRenamed,
  sameChoice,
} from "./map-view-state.ts";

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

  it("stays as arranged when the doc's file is renamed", () => {
    const store = memory();
    keepSet("folded", "a.md", new Set(["y"]), store);
    keepPlaces("folded", "a.md", { y: "A" }, store);
    keepFocus("a.md", { id: "y", place: "A" }, store);
    keepSet("unfolded", "1. a.md", new Set(["old"]), store);
    mapRenamed("a.md", "1. a.md", store);
    expect([...keptSet("folded", "1. a.md", store)]).toEqual(["y"]);
    expect(keptPlaces("folded", "1. a.md", store)).toEqual({ y: "A" });
    expect(keptFocus("1. a.md", store)).toEqual({ id: "y", place: "A" });
    expect(keptSet("unfolded", "1. a.md", store).size).toBe(0);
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

  it("keeps each box's place beside its ID, and leaves the list of IDs as it was", () => {
    const store = memory();
    keepSet("folded", "a.md", new Set(["x"]), store);
    keepPlaces("folded", "a.md", { x: "Plan\u0000Old\u00010" }, store);
    expect(store.getItem("anur.map-folded:a.md")).toBe('["x"]');
    expect(keptPlaces("folded", "a.md", store)).toEqual({ x: "Plan\u0000Old\u00010" });
    keepPlaces("folded", "a.md", {}, store);
    expect(keptPlaces("folded", "a.md", store)).toEqual({});
    store.setItem("anur.map-folded-at:a.md", '["not", "places"]');
    expect(keptPlaces("folded", "a.md", store)).toEqual({});
  });
});

describe("a kept box is found again", () => {
  const old = "Plan\u0000Old\u00010";
  const live = new Map([
    ["Plan\u00010", "t1"],
    [old, "b2"],
  ]);

  it("notes the place of a box that is on the map", () => {
    const r = followBoxes(new Set(["b2"]), {}, live);
    expect([...r.ids]).toEqual(["b2"]);
    expect(r.places).toEqual({ b2: old });
  });

  it("follows a rename: the same ID at a new place", () => {
    const r = followBoxes(new Set(["b2"]), { b2: "Plan\u0000Before\u00010" }, live);
    expect([...r.ids]).toEqual(["b2"]);
    expect(r.places).toEqual({ b2: old });
  });

  it("moves to the box now at its place when its ID is gone from the map", () => {
    // Another Mac gave "Old" a new ID: the fold was kept under b1.
    const r = followBoxes(new Set(["b1"]), { b1: old }, live);
    expect([...r.ids]).toEqual(["b2"]);
    expect(r.places).toEqual({ b2: old });
  });

  it("moves a box folded before its ID was read", () => {
    const r = followBoxes(new Set([`new:${old}`]), {}, live);
    expect([...r.ids]).toEqual(["b2"]);
    expect(r.places).toEqual({ b2: old });
  });

  it("keeps one that is nowhere on the map, so an undo brings its fold back", () => {
    const gone = "Plan\u0000Gone\u00010";
    const r = followBoxes(new Set(["b9", "b8"]), { b9: gone }, live);
    expect([...r.ids]).toEqual(["b9", "b8"]);
    expect(r.places).toEqual({ b9: gone });
    const back = followBoxes(r.ids, r.places, new Map([...live, [gone, "b10"]]));
    expect([...back.ids]).toEqual(["b10", "b8"]);
  });

  it("is one fold when two kept IDs are the same box now", () => {
    const r = followBoxes(new Set(["b1", "b2"]), { b1: old }, live);
    expect([...r.ids]).toEqual(["b2"]);
  });

  it("changes nothing while no IDs are read", () => {
    const r = followBoxes(new Set(["b1"]), { b1: old }, new Map());
    expect([...r.ids]).toEqual(["b1"]);
    expect(r.places).toEqual({ b1: old });
  });
});

describe("the section chosen", () => {
  it("is the same one at a new index: by its ID, or by its place before its ID is read", () => {
    expect(sameChoice(null, { id: "a", key: "k" })).toBe(false);
    expect(sameChoice({ id: "a", key: "k" }, { id: "a", key: "k2" })).toBe(true);
    expect(sameChoice({ id: "new:k", key: "k" }, { id: "a", key: "k" })).toBe(true);
    expect(sameChoice({ id: "a", key: "k" }, { id: "b", key: "k2" })).toBe(false);
  });
});

describe("the branch a map is focused on", () => {
  const key = (...path: string[]) => `${path.join("\u0000")}\u00010`;
  const keys = [key("Plan"), key("Plan", "Product"), key("Plan", "Product", "Onboarding")];
  const ids = ["t", "p", "o"];

  it("is kept per doc, and nothing kept is the whole map", () => {
    const store = memory();
    keepFocus("a.md", { id: "o", place: keys[2] ?? "" }, store);
    expect(keptFocus("a.md", store)).toEqual({ id: "o", place: keys[2] });
    expect(keptFocus("b.md", store)).toBeNull();
    keepFocus("a.md", null, store);
    expect(keptFocus("a.md", store)).toBeNull();
  });

  it("follows its section by ID through a rename, and by place before IDs are read", () => {
    expect(focusIndex(keys, ids, { id: "o", place: key("Plan", "Product", "Old name") })).toBe(2);
    expect(focusIndex(keys, ["new:a", "new:b", "new:c"], { id: "o", place: keys[2] ?? "" })).toBe(
      2,
    );
  });

  it("goes up to the nearest heading left when its branch is deleted", () => {
    const gone = { id: "x", place: key("Plan", "Product", "Pricing") };
    expect(focusIndex(keys, ids, gone)).toBe(1);
    expect(focusIndex(keys, ids, { id: "y", place: key("Plan", "Sales", "Leads") })).toBeNull();
  });

  it("is the whole map when focused on the title", () => {
    expect(focusIndex(keys, ids, { id: "t", place: keys[0] ?? "" })).toBeNull();
  });
});
