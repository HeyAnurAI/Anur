import { expect, test } from "vitest";
import { claudeWatch } from "./claude-watch.ts";

const gone = { claude: null, npm: null, looked: ["C:\\Users\\ana\\.local\\bin"] };
const found = { claude: "C:\\Users\\ana\\.local\\bin\\claude.exe", npm: null, looked: [] };

function watch(on = true) {
  const seen: string[] = [];
  const note = claudeWatch({
    log: (_level, line) => seen.push(`log ${line}`),
    changed: () => seen.push("changed"),
    on: () => on,
    sync: () => {
      seen.push("sync");
      return Promise.resolve();
    },
    reconnect: () => seen.push("reconnect"),
  });
  return { seen, note };
}

test("the log says what a look found once, until it changes", () => {
  const { seen, note } = watch();
  note(gone);
  note(gone);
  expect(seen).toEqual(["log Claude Code not found; looked in C:\\Users\\ana\\.local\\bin"]);
});

test("Claude Code installed while Anur is open is set up and connected", () => {
  const { seen, note } = watch();
  note(gone);
  note(found);
  expect(seen.slice(1)).toEqual([
    `log Claude Code found at ${found.claude}`,
    "changed",
    "sync",
    "reconnect",
  ]);
});

test("found at the first look, nothing is set up again", () => {
  const { seen, note } = watch();
  note(found);
  expect(seen).toEqual([`log Claude Code found at ${found.claude}`]);
});

test("switched off in Settings, an install only tells the windows", () => {
  const { seen, note } = watch(false);
  note(gone);
  note(found);
  expect(seen.slice(2)).toEqual(["changed"]);
});

test("an npm copy is named as one Anur can't start", () => {
  const { seen, note } = watch();
  note({ ...gone, npm: "C:\\npm\\claude.cmd" });
  expect(seen[0]).toContain("an npm copy Anur can't start is at C:\\npm\\claude.cmd");
});
