import { describe, expect, it } from "vitest";
import { tintsOf } from "./box-tint.ts";

const box = (id: string, parent: string | null, color?: "blue" | "red", kind = "section") => ({
  id,
  kind,
  side: parent === null ? 0 : 1,
  parent,
  marks: color ? { color } : {},
});

describe("tintsOf (36.3)", () => {
  it("colors a box's branch, and a box with its own color keeps it", () => {
    const t = tintsOf([
      box("root", null, "red"),
      box("a", "root", "blue"),
      box("a1", "a"),
      box("a2", "a", "red"),
      box("a21", "a2"),
      box("b", "root"),
    ]);
    expect(Object.fromEntries(t)).toEqual({ a: "blue", a1: "blue", a2: "red", a21: "red" });
  });

  it("gives each of the title's branches a color in turn when asked, never over one of its own", () => {
    const boxes = [
      box("root", null),
      box("a", "root"),
      box("a1", "a"),
      box("b", "root", "red"),
      box("b1", "b"),
      box("c", "root"),
      box("c1", "c", "blue"),
      box("chat", "c", undefined, "thread"),
    ];
    // The second branch keeps its own red, and still takes its turn, so the third isn't the first's green.
    expect(Object.fromEntries(tintsOf(boxes, true))).toEqual({
      a: "blue",
      a1: "blue",
      b: "red",
      b1: "red",
      c: "yellow",
      c1: "blue",
    });
    // Not asked: only what the doc colors.
    expect(Object.fromEntries(tintsOf(boxes))).toEqual({ b: "red", b1: "red", c1: "blue" });
  });

  it("leaves the title, chats and options uncolored", () => {
    const t = tintsOf([
      box("root", null, "red"),
      box("a", "root", "blue"),
      box("chat", "a", undefined, "thread"),
      box("opt", "a", undefined, "option"),
    ]);
    expect([...t.keys()]).toEqual(["a"]);
  });

  it("gives a focused branch's top its whole-map color, and its branch takes it from there", () => {
    const boxes = [
      box("sales", null),
      box("pilots", "sales"),
      box("calls", "pilots"),
      box("own", "sales", "red"),
    ];
    // No turns start again from the focused top: every box keeps the branch's green.
    expect(Object.fromEntries(tintsOf(boxes, true, "green"))).toEqual({
      sales: "green",
      pilots: "green",
      calls: "green",
      own: "red",
    });
  });

  it("draws a loop without a color instead of hanging", () => {
    expect(tintsOf([box("x", "y"), box("y", "x")]).size).toBe(0);
  });
});
