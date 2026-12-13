import { describe, expect, it } from "vitest";
import { arranged, fileNames, movedOrder, parseOrder, placed, placedAmong } from "./file-order.ts";
import { buildTree, type FileOrder, type Sort } from "./file-tree.ts";

const DOCS = ["P/Apple.md", "P/Banana.md", "P/Cherry.md", "Q/One.md", "Q/Two.md", "Top.md"];

/** The files of `dir` as the panel lists them. */
function listed(dir: string, sort: Sort, order: FileOrder, docs = DOCS, times = {}) {
  const tree = buildTree(docs, [], sort, times, [], order);
  const at = tree.find((n) => n.path === dir);
  return fileNames(at?.kind === "folder" ? at.children : tree);
}

describe("the order files are dragged into", () => {
  it("places files before or after another, several together, and new ones too", () => {
    const names = ["a", "b", "c", "d"];
    expect(placed(names, ["d"], "a", false)).toEqual(["d", "a", "b", "c"]);
    expect(placed(names, ["a"], "c", true)).toEqual(["b", "c", "a", "d"]);
    expect(placed(names, ["a", "c"], "d", true)).toEqual(["b", "d", "a", "c"]);
    expect(placed(names, ["new"], "b", true)).toEqual(["a", "b", "new", "c", "d"]);
    // Dropped on itself, or one of those dragged: nothing else moves.
    expect(placed(names, ["b"], "b", true)).toEqual(names);
    expect(placed(names, ["b"], "a", true)).toEqual(names);
  });

  it("lists a folder in its order, a file not placed yet last, and other folders by name", () => {
    const order = { P: ["Cherry.md", "Gone.md", "Apple.md"] };
    expect(listed("P", "custom", order)).toEqual(["Cherry.md", "Apple.md", "Banana.md"]);
    expect(listed("Q", "custom", order)).toEqual(["One.md", "Two.md"]);
    expect(listed("P", "name", order)).toEqual(["Apple.md", "Banana.md", "Cherry.md"]);
    // A folder named as something every object has is only a folder.
    expect(listed("constructor", "custom", {}, ["constructor/a.md"])).toEqual(["a.md"]);
  });

  it("turns the sort Custom and leaves every other folder as it was shown", () => {
    const times = { "Q/Two.md": [9, 0], "Q/One.md": [1, 0] } as const;
    const shown = buildTree(DOCS, [], "modified", times);
    const names = ["Cherry.md", "Apple.md", "Banana.md"];
    const looks = arranged({ sort: "modified", order: {} }, "P", names, shown);
    expect(looks.sort).toBe("custom");
    expect(listed("P", "custom", looks.order)).toEqual(names);
    expect(listed("Q", "custom", looks.order)).toEqual(["Two.md", "One.md"]);
    // One arranged before keeps its own order.
    const before = { Q: ["One.md", "Two.md"] };
    expect(arranged({ sort: "modified", order: before }, "P", names, shown).order.Q).toEqual(
      before.Q,
    );
  });

  it("keeps the order a folder had when a file is dragged under another sort", () => {
    const order = { P: ["Cherry.md", "Gone.md", "Apple.md"] };
    const shown = listed("P", "name", order);
    const among = placedAmong(shown, order, "P");
    // Banana isn't placed yet, so it was last.
    expect(among).toEqual(["Cherry.md", "Apple.md", "Banana.md"]);
    expect(placed(among, ["Banana.md"], "Apple.md", false)).toEqual([
      "Cherry.md",
      "Banana.md",
      "Apple.md",
    ]);
    // A folder with no order of its own starts from what is shown.
    expect(placedAmong(["One.md", "Two.md"], order, "Q")).toEqual(["One.md", "Two.md"]);
    expect(placedAmong(["a.md"], {}, "constructor")).toEqual(["a.md"]);
  });

  it("keeps a renamed file's place, takes a moved folder's order along, and takes a file back", () => {
    const order = { P: ["c.md", "a.md"], "P/Sub": ["y.md", "x.md"] };
    expect(movedOrder(order, [{ from: "P/c.md", to: "P/z.md" }]).P).toEqual(["z.md", "a.md"]);
    expect(movedOrder(order, [{ from: "P", to: "R/P" }])).toEqual({
      "R/P": ["c.md", "a.md"],
      "R/P/Sub": ["y.md", "x.md"],
    });
    expect(movedOrder(order, [{ from: "P/c.md", to: "Q/c.md" }])).toEqual(order);
  });

  it("reads nothing from what it can't make out", () => {
    expect(parseOrder(null)).toEqual({});
    expect(parseOrder("no")).toEqual({});
    expect(parseOrder('{"P":["a.md"],"Q":[1],"R":"x"}')).toEqual({ P: ["a.md"] });
  });
});
