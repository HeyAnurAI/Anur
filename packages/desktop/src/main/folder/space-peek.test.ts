import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PEEK_DOCS, peekSpace } from "./space-peek.ts";

function space() {
  const root = mkdtempSync(path.join(tmpdir(), "anur-peek-"));
  const write = (rel: string, text: string, ageS: number) => {
    const file = path.join(root, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
    const t = new Date(Date.now() - ageS * 1000);
    utimesSync(file, t, t);
  };
  write(
    "Launch.md",
    [
      "# Launch the beta",
      "## Email the waitlist 🚧",
      "## Book the venue ◌",
      "## Pay the deposit ✅",
      "## Legal review ❌",
      "## Notes",
    ].join("\n"),
    10,
  );
  write("notes/Plain.md", "No heading here.\n", 20);
  for (let i = 0; i < PEEK_DOCS; i++) write(`old/Old ${String(i)}.md`, "# Old\n", 100 + i);
  write(".anur/threads/Hidden.md", "# Hidden\n", 1);
  return root;
}

describe("peekSpace", () => {
  it("draws the newest docs first, each with its title and the headings and tasks its file has", async () => {
    const docs = await peekSpace(space());
    expect(docs).toHaveLength(PEEK_DOCS);
    expect(docs[0]).toEqual({ name: "Launch the beta", headings: 5, open: 2, done: 1 });
    // A doc with no title heading is called by its file's name.
    expect(docs[1]).toEqual({ name: "Plain", headings: 0, open: 0, done: 0 });
    expect(docs.map((d) => d.name)).not.toContain("Hidden");
  });
});
