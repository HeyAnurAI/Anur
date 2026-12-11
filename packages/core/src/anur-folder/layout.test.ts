import { describe, expect, it } from "vitest";
import { FORMAT_VERSION } from "../format.ts";
import {
  ANUR_KINDS,
  DEVICE_ONLY,
  accessFor,
  anurPaths,
  formatFileText,
  gitignoreWithDeviceOnly,
  isLooksPath,
} from "./layout.ts";

describe("the .anur/ layout", () => {
  it("puts the writing device in every file that changes often", () => {
    expect(anurPaths.open("dev1")).toBe("open/dev1.json");
    expect(anurPaths.settings("dev1")).toBe("settings/dev1.json");
    expect(anurPaths.deletedSnapshots("dev1")).toBe("snapshots/deleted/dev1.jsonl");
    expect(anurPaths.ids("d1", "dev1")).toBe("docs/d1/ids/dev1.jsonl");
    expect(anurPaths.layout("d1", "dev1")).toBe("docs/d1/layout/dev1.offsets.json");
    expect(anurPaths.ink("d1", "dev1")).toBe("docs/d1/layout/dev1.ink.json");
    expect(anurPaths.tableWidths("d1", "dev1")).toBe("docs/d1/layout/dev1.tables.json");
    expect(anurPaths.thread("d1", "t1", "dev1")).toBe("docs/d1/threads/t1/dev1.jsonl");
    expect(anurPaths.inputs("d1", "dev1")).toBe("docs/d1/inputs/dev1.jsonl");
    expect(anurPaths.preview("d1", "dev1", "p1")).toBe("docs/d1/previews/dev1/p1.json");
    expect(anurPaths.history("d1", "s1", "dev1")).toBe("docs/d1/history/s1/dev1.jsonl");
    expect(anurPaths.snapshot("ab12cd")).toBe("snapshots/ab12cd");
  });

  it.each(["", "..", ".", "a/b", "a\\b", ".hidden", "-flag", "a b", "é", "x".repeat(129)])(
    "refuses %j as a name, so nothing climbs out of .anur/",
    (bad) => {
      expect(() => anurPaths.thread("d1", bad, "dev1")).toThrow(/unsafe/);
      expect(() => anurPaths.ids(bad, "dev1")).toThrow(/unsafe/);
    },
  );
});

describe("what each thing in .anur/ is", () => {
  // Every path, made with plain names, so its place can be read.
  const made = Object.fromEntries(
    Object.entries(anurPaths).map(([name, make]) => [name, make("a1", "b2", "c3")]),
  ) as Record<keyof typeof anurPaths, string>;

  it("keeps every look in a doc's layout folder, and nothing else there", () => {
    for (const [name, where] of Object.entries(made)) {
      const kind = ANUR_KINDS[name as keyof typeof anurPaths];
      // Ink's old place is only read, to move it.
      if (name === "inkBefore") continue;
      expect([name, isLooksPath(where)]).toEqual([name, kind === "looks"]);
    }
  });

  it("gives each look its own file name in that folder, so one never reads another's", () => {
    const looks = Object.entries(made)
      .filter(([name]) => ANUR_KINDS[name as keyof typeof anurPaths] === "looks")
      .filter(([name]) => name !== "inkBefore")
      .map(([, where]) => where.split("/").pop()?.replace("b2", ""));
    expect(new Set(looks).size).toBe(looks.length);
    expect(looks.every((n) => /^\.[a-z]+\.json$/.test(n ?? ""))).toBe(true);
  });
});

describe("format.json", () => {
  it("is written with the current format number", () => {
    expect(JSON.parse(formatFileText())).toEqual({ format: FORMAT_VERSION });
  });

  it("opens a folder of this format or older for writing, keeping unknown fields fine", () => {
    expect(accessFor('{"format":1}')).toEqual({ mode: "writable", format: 1 });
    expect(accessFor('{"format":1,"addedLater":true}').mode).toBe("writable");
  });

  it("opens a newer folder read-only, saying why", () => {
    const access = accessFor(JSON.stringify({ format: FORMAT_VERSION + 1 }));
    expect(access.mode).toBe("read-only");
    expect(access.mode === "read-only" && access.reason).toMatch(/Update Anur/);
  });

  it.each(["not json", "{}", '{"format":"1"}', '{"format":0}', "[]"])(
    "opens read-only, never overwriting, when format.json is %j",
    (text) => {
      expect(accessFor(text).mode).toBe("read-only");
    },
  );
});

describe("a person's own rules for their agent (2026-12-11)", () => {
  it("live in personal/, which every .anur/.gitignore keeps on the Mac", () => {
    expect(anurPaths.personal("sam")).toBe("personal/sam.jsonl");
    expect(ANUR_KINDS.personal).toBe("device");
    expect(DEVICE_ONLY).toContain("personal/");
    expect(gitignoreWithDeviceOnly("open/\n")).toContain("personal/\n");
    // A folder that keeps all of .anur/ out still keeps it out.
    expect(gitignoreWithDeviceOnly("*\n!decisions/\n")).toMatch(
      /^\*\n!decisions\/\n[\s\S]*personal\/\n$/,
    );
  });
});
