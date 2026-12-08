import { describe, expect, it } from "vitest";
import { staleFor } from "./stale-page.ts";

const before = "# Anur\n\n## Vision\n\n## Build Plan\n\n## Hosted and Teams\n";
const now = "# Anur\n\n## Vision\n";

describe("staleFor (30.43)", () => {
  it("finds a page made for a section removed while the thread ran", () => {
    expect(staleFor("Anur - Build Plan.md", "# Build Plan\n", "Anur.md", before, now)).toBe(
      "build plan",
    );
    expect(
      staleFor("Teams.md", "Back to [[Anur#Hosted and Teams]]\n", "Anur.md", before, now),
    ).toBe("hosted and teams");
  });

  // A run's ✅ on its own heading dropped the page it made as stale (2026-12-05).
  it("keeps a page when its section only gained a mark", () => {
    const was = "# Launch\n\n## Write the welcome note\n";
    const marked = "# Launch\n\n## Write the welcome note ✅ @sam\n";
    const page = '---\nrelated: ["[[Launch#Write the welcome note]]"]\n---\n# Welcome Note\n';
    expect(staleFor("Welcome Note.md", page, "Launch.md", was, marked)).toBeNull();
  });

  it("keeps a page whose section is still there, or that no removed section names", () => {
    expect(staleFor("Anur - Vision.md", "[[Anur#Vision]]\n", "Anur.md", before, now)).toBeNull();
    expect(staleFor("Pricing.md", "# Pricing\n", "Anur.md", before, now)).toBeNull();
    expect(
      staleFor("Anur - Build Plan.md", "# Build Plan\n", "Anur.md", before, before),
    ).toBeNull();
  });
});
