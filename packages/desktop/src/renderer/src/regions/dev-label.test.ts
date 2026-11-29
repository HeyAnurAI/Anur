import { describe, expect, it } from "vitest";
import { devLabel, workOf } from "./dev-label.ts";

const dev = {
  count: 476,
  commit: "2a60771",
  subject: "Anur Dev's status bar shows the commit count",
  branch: "task/dev-version",
};

describe("Anur Dev's version in the status bar", () => {
  it("shows the commit count and what the branch is working on", () => {
    const { text, detail } = devLabel(dev);
    expect(text).toBe("Dev #476 · dev version");
    expect(detail).toEqual([
      "Commit 476 on task/dev-version (2a60771)",
      "Newest change: Anur Dev's status bar shows the commit count",
    ]);
  });

  it("names the work from the branch, in words", () => {
    expect(workOf("main")).toBe("main");
    expect(workOf("fix/pre-commit-non-shell-hook")).toBe("pre commit non shell hook");
    expect(workOf("anur-window-version")).toBe("anur window version");
    expect(workOf("HEAD")).toBe("no branch");
  });

  it("cuts a long branch name short", () => {
    const work = workOf(`task/${"a-".repeat(40)}end`);
    expect(work).toHaveLength(40);
    expect(work.endsWith("…")).toBe(true);
  });
});
