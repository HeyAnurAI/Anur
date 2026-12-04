import { describe, expect, it } from "vitest";
import { KINDS, kindOf } from "./map-kinds.ts";

describe("what each kind on the map does with each gesture", () => {
  it("names a box, a task and an option as the design's table does", () => {
    expect(kindOf({ kind: "section" })).toBe("box");
    expect(kindOf({ kind: "section", marks: { status: "pending" } })).toBe("task");
    expect(kindOf({ kind: "option" })).toBe("option");
  });

  it("gives / and right-click the same commands, a task's without Deeper or Plan, an option's only Deeper", () => {
    expect(KINDS.box.commands).toEqual(["deeper", "check", "plan", "build"]);
    expect(KINDS.task.commands).toEqual(["check", "build"]);
    expect(KINDS.option.commands).toEqual(["deeper"]);
  });

  it("picks on a click and opens in the panel on ⌘-click, for a box, a task and an option", () => {
    for (const k of ["box", "task", "option"] as const) {
      expect(KINDS[k].click).toBe("pick");
      expect(KINDS[k].cmdClick).toBe("panel");
      expect(KINDS[k].newChat).toBe(true);
    }
  });

  it("opens a chat's label on a click: it is a chat", () => {
    expect(KINDS.chat.click).toBe("open");
  });
});
