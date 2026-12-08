import { describe, expect, it } from "vitest";
import { draftCall, draftOver, draftWrite } from "./draft-write.ts";

describe("a file's text while the agent is still writing it", () => {
  it("a Write cut mid-line gives its whole lines", () => {
    expect(draftWrite('{"file_path": "/a/b.md", "content": "# T\\n\\n## One\\nhalf li')).toEqual({
      path: "/a/b.md",
      text: "# T\n\n## One\n",
      adds: false,
    });
  });
  it("a cut inside an escape still reads", () => {
    expect(draftWrite('{"file_path": "/a/b.md", "content": "# T\\n\\u00')?.text).toBe("# T\n");
  });
  it("nothing before the text has begun, or for another command", () => {
    expect(draftWrite('{"file_path": "/a/b.md", "con')).toBeNull();
    expect(draftWrite('{"command": "ls -la; cat x')).toBeNull();
  });
  it("a heredoc onto a file, added to its end", () => {
    expect(
      draftWrite('{"command": "cat >> \\"/a/New map.md\\" <<\'EOF\'\\n\\n## One\\nx\\nha'),
    ).toEqual({ path: "/a/New map.md", text: "\n## One\nx\n", adds: true });
  });
  it("a heredoc after a cd names the file from that folder", () => {
    expect(
      draftWrite('{"command": "cd \\"/a/copies\\"; cat > \\"New map.md\\" <<\'EOF\'\\n# T\\nx'),
    ).toEqual({
      path: "/a/copies/New map.md",
      text: "# T\n",
      adds: false,
    });
  });
});

describe("a doc part-way through being rewritten", () => {
  const start = "---\nowner: [a]\n---\n\n# New map\n";
  it("keeps what the rewrite hasn't reached: the title isn't gone while its properties are written", () => {
    expect(draftOver(start, "---\nowner: [a]\n")).toBe(start);
  });
  it("is the text so far once the rewrite is past what was there", () => {
    const draft = `${start}\nIntro.\n\n## One\n`;
    expect(draftOver(start, draft)).toBe(draft);
  });
  it("on a map from a template: its own headings written so far, then the ones still to come, none twice", () => {
    const template = "# Launch\n\n## Goal\n\n## Timeline\n\n## Risks\n";
    const draft = "# Launch\n\n## Goal\n\n200 users by March.\n\n## Timeline\n\nWeek 1: inv";
    expect(
      draftOver(
        template,
        draftWrite(`{"file_path": "/m.md", "content": ${JSON.stringify(draft).slice(0, -1)}`)
          ?.text ?? "",
      ),
    ).toBe("# Launch\n\n## Goal\n\n200 users by March.\n\n## Timeline\n\n## Risks\n");
  });
});

describe("a call still being written", () => {
  it("gives each change it has finished, none part-written", () => {
    const json =
      '{"changes": [{"op": "add", "under": [], "name": "Goal", "text": "200 users, {soon}"}, {"op": "add", "under": ["Go';
    expect(draftCall(json, "changes")).toEqual({
      changes: [{ op: "add", under: [], name: "Goal", text: "200 users, {soon}" }],
    });
  });
  it("nothing before the list has begun, and every item once it's closed", () => {
    expect(draftCall('{"chan', "changes")).toEqual({ changes: [] });
    expect(
      draftCall('{"changes": [{"op": "remove", "box": ["A"]}]}', "changes").changes,
    ).toHaveLength(1);
  });
  it("keeps the strings it has finished, and no key taken for a value", () => {
    const opts = '{"title": "A \\"q\\" [x]", "text": "t"}';
    expect(
      draftCall(`{"heading": "Launch date", "options": [${opts}, {"title": "B`, "options"),
    ).toEqual({
      heading: "Launch date",
      options: [{ title: 'A "q" [x]', text: "t" }],
    });
    expect(draftCall('{"heading": "Launch", "options"', "options")).toEqual({
      heading: "Launch",
      options: [],
    });
    expect(draftCall('{"heading": "Laun', "options")).toEqual({ options: [] });
  });
});
