import { describe, expect, it } from "vitest";
import { elementLines, isAction, keyOf, pointOf } from "./web-elements.ts";

describe("a page's elements for an agent", () => {
  it("are one line each: number, role, name, value and where", () => {
    expect(
      elementLines([
        { ref: 1, role: "link", name: "Pricing", value: "", password: false, off: false },
        { ref: 2, role: "textbox", name: "Email", value: "a@b.c", password: false, off: false },
        { ref: 3, role: "textbox", name: "Password", value: "", password: true, off: true },
        { ref: 4, role: "button", name: "", value: "", password: false, off: false },
      ]),
    ).toBe(
      '[1] link "Pricing"\n[2] textbox "Email" = "a@b.c"\n[3] textbox "Password" (password) (out of view)\n[4] button',
    );
    expect(elementLines([])).toBe("No elements to act on.");
  });
});

describe("what an agent may do", () => {
  it("presses only named keys, however written", () => {
    expect(keyOf("Enter")).toEqual({ key: "Enter", code: "Enter", vk: 13, text: "\r" });
    expect(keyOf("arrow_down")?.key).toBe("ArrowDown");
    expect(keyOf("Page Down")?.key).toBe("PageDown");
    expect(keyOf("cmd+q")).toBeNull();
    expect(keyOf(3)).toBeNull();
  });

  it("takes a point only with both x and y, as whole pixels", () => {
    expect(pointOf({ x: 120.4, y: 33.6 })).toEqual({ x: 120, y: 34 });
    expect(pointOf({ x: 120 })).toBeNull();
    expect(pointOf({ x: -1, y: 3 })).toBeNull();
    expect(pointOf({ x: "120", y: 3 })).toBeNull();
    expect(pointOf({ x: Number.NaN, y: 3 })).toBeNull();
  });

  it("knows its actions", () => {
    expect(isAction("click")).toBe(true);
    expect(isAction("download")).toBe(false);
  });
});
