import { describe, expect, it } from "vitest";
import { claimOf } from "./usage.ts";

const token = (claims: object) =>
  `h.${btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(claims))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")}.s`;

describe("claimOf", () => {
  it("reads the person's id and name from their sign-in token", () => {
    const t = token({ sub: "abc-123", name: "Zoë Ångström" });
    expect(claimOf(t, "sub")).toBe("abc-123");
    expect(claimOf(t, "name")).toBe("Zoë Ångström");
  });
  it("is null for a token without the claim, or not a token", () => {
    expect(claimOf(token({ sub: "x" }), "name")).toBeNull();
    expect(claimOf("nonsense", "sub")).toBeNull();
  });
});
