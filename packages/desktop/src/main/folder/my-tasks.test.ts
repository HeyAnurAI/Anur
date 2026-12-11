import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { closedAt, myTasks } from "./my-tasks.ts";

function folder() {
  const root = mkdtempSync(path.join(tmpdir(), "anur-my-tasks-"));
  writeFileSync(
    path.join(root, "Launch.md"),
    [
      "# Launch",
      "",
      "## Email the waitlist 🚧 @sam 🔺 📅 2026-12-11",
      "## Book the venue ◌ @Sam_Lee",
      "## Pay the deposit ✅ @sam",
      "## Legal review ❌ @sam",
      "## Write the press list ◌ @priya",
      "## Plan the party ◌",
      "",
    ].join("\n"),
  );
  writeFileSync(path.join(root, "Away.md"), "# Away\n\n## Sync ⛔ @sam\n");
  writeFileSync(path.join(root, "Plain.md"), "# Plain\n\nNo tasks here.\n");
  return { path: root, docs: ["Launch.md", "Away.md", "Plain.md"], offloaded: ["Away.md"] };
}

describe("myTasks", () => {
  it("lists every task owned by any of the person's names, open and closed, across docs", async () => {
    const found = await myTasks(folder(), ["sam", "Sam Lee"]);
    expect(found.map((t) => [t.path.at(-1), t.marks.status, t.closed])).toEqual([
      ["Email the waitlist", "in_progress", false],
      ["Book the venue", "pending", false],
      ["Pay the deposit", "done", true],
      ["Legal review", "cancelled", true],
    ]);
    expect(found[0]).toMatchObject({
      doc: "Launch.md",
      path: ["Launch", "Email the waitlist"],
      marks: { priority: "one-thing", due: "2026-12-11" },
    });
  });

  it("skips iCloud's offloaded docs, and finds nothing for a person with no names", async () => {
    const f = folder();
    expect((await myTasks(f, ["sam"])).some((t) => t.doc === "Away.md")).toBe(false);
    expect(await myTasks(f, ["", ""])).toEqual([]);
  });
});

describe("closedAt", () => {
  const v = (at: string, heading: string) => ({ at, text: `## ${heading}\n\nBody.\n` });

  it("is when the current status began: the oldest of its latest run", () => {
    expect(
      closedAt(
        [
          v("2026-12-10T12:00:00Z", "Pay the deposit ✅ @sam"),
          v("2026-12-09T12:00:00Z", "Pay the deposit ✅ @sam"),
          v("2026-12-08T12:00:00Z", "Pay the deposit 🚧 @sam"),
          v("2026-12-01T12:00:00Z", "Pay the deposit ✅ @sam"),
        ],
        "done",
      ),
    ).toBe("2026-12-09T12:00:00Z");
  });

  it("is unknown when every version already had it, or there are none", () => {
    expect(closedAt([v("2026-12-09T12:00:00Z", "Pay ✅")], "done")).toBeNull();
    expect(closedAt([], "done")).toBeNull();
  });

  it("is unknown when the newest version doesn't have it yet", () => {
    expect(closedAt([v("2026-12-09T12:00:00Z", "Pay 🚧")], "done")).toBeNull();
  });
});
