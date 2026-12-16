import { describe, expect, it } from "vitest";
import { shortSpacePath } from "./space-path.ts";

describe("shortSpacePath", () => {
  it("puts ~ for the home folder and keeps a short path whole", () => {
    expect(shortSpacePath("/Users/sam/workspace/Anur")).toBe("~/workspace/Anur");
    expect(shortSpacePath("C:\\Users\\sam\\Docs\\Plans")).toBe("~\\Docs\\Plans");
  });

  it("keeps the last two folders of a long path", () => {
    expect(shortSpacePath("/Users/sam/Documents/work/2026/Q1 launch")).toBe("…/2026/Q1 launch");
    expect(shortSpacePath("/private/tmp/a/b/spaces/Hiring plan")).toBe("…/spaces/Hiring plan");
    expect(shortSpacePath("D:\\team\\plans\\Hiring")).toBe("…\\plans\\Hiring");
  });
});
