import { describe, expect, it } from "vitest";
import { mapLayout } from "./layout.ts";

const NOTE = `# Launch plan

## Goals

Ship it.

### Faster installs

## Risks

## Open questions
`;

describe("mapLayout", () => {
  it("puts the title in the middle and its headings on both sides", () => {
    const { boxes, lines } = mapLayout(NOTE);
    expect(boxes.map((b) => b.name)).toEqual([
      "Launch plan",
      "Goals",
      "Faster installs",
      "Risks",
      "Open questions",
    ]);
    const title = boxes[0];
    expect(title).toMatchObject({ id: 0, parent: null, level: 0, side: 0 });
    const sides = new Set(boxes.filter((b) => b.parent === 0).map((b) => b.side));
    expect(sides).toEqual(new Set([1, -1]));
    expect(lines).toHaveLength(4);
    expect(lines.every((l) => l.d.startsWith("M "))).toBe(true);
  });

  it("colors the title's branches in turn as Anur does, and their sections with them", () => {
    // What Anur's own map gave this note (checked in the built app, 2026-12-21).
    const note =
      "# Launch plan\n\n## Goals\n\n### Faster installs\n\n## Risks\n\n## Open questions\n\n## Team\n";
    const { boxes } = mapLayout(note);
    const tint = (name: string) => boxes.find((b) => b.name === name)?.tint?.["--tint-line"];
    expect(tint("Launch plan")).toBeUndefined();
    expect(tint("Goals")).toBe("var(--tint-blue-line)");
    expect(tint("Faster installs")).toBe("var(--tint-blue-line)");
    expect(tint("Risks")).toBe("var(--tint-purple-line)");
    expect(tint("Team")).toBe("var(--tint-orange-line)");
    expect(tint("Open questions")).toBe(
      "light-dark(#3bc9db, color-mix(in oklab, #3bc9db 85%, #1b1916))",
    );
  });

  it("names a title with no heading after its file", () => {
    const { boxes } = mapLayout("## Only a section\n", { fileName: "notes/Weekly review.md" });
    expect(boxes[0]?.name).toBe("Weekly review");
  });

  it("draws nothing under a folded section, and counts what it hides", () => {
    const goals = mapLayout(NOTE).boxes.find((b) => b.name === "Goals");
    expect(goals?.under).toBe(1);
    const { boxes, lines } = mapLayout(NOTE, { folded: new Set([goals?.id ?? -1]) });
    expect(boxes.map((b) => b.name)).not.toContain("Faster installs");
    expect(boxes.find((b) => b.name === "Goals")?.folded).toBe(true);
    expect(lines).toHaveLength(3);
  });

  it("gives each box where its heading starts, to jump to", () => {
    const risks = mapLayout(NOTE).boxes.find((b) => b.name === "Risks");
    expect(risks?.from).toBe(NOTE.indexOf("## Risks"));
  });

  it("draws bullets past heading level six as boxes, as Anur does", () => {
    const deep = "# T\n\n## A\n### B\n#### C\n##### D\n###### E\n\n- F\n";
    const f = mapLayout(deep).boxes.find((b) => b.name === "F");
    expect(f?.level).toBeGreaterThan(6);
  });
});
