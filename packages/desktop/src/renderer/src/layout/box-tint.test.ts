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

  it("leaves the title, chats and options uncolored", () => {
    const t = tintsOf([
      box("root", null, "red"),
      box("a", "root", "blue"),
      box("chat", "a", undefined, "thread"),
      box("opt", "a", undefined, "option"),
    ]);
    expect([...t.keys()]).toEqual(["a"]);
  });

  it("draws a loop without a color instead of hanging", () => {
    expect(tintsOf([box("x", "y"), box("y", "x")]).size).toBe(0);
  });
});
