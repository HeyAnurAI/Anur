import { describe, expect, it } from "vitest";
import { helperCommand } from "./helper-command.ts";

describe("the helper's command", () => {
  it("is bare on localhost, and names a hosted page's address", () => {
    expect(helperCommand("http://localhost:4390")).toBe("pnpm map:helper");
    expect(helperCommand("https://web-live.example.amplifyapp.com")).toBe(
      "ANUR_MAP_URL=https://web-live.example.amplifyapp.com pnpm map:helper",
    );
  });
});
