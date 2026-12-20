import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildSectionTree } from "@anur/core";
import { WELCOME_DOC, WELCOME_DRAWING } from "../../shared/welcome-doc.ts";
import { sceneOf } from "../drawings/drawing-file.ts";
import { FolderService } from "./folder-service.ts";

let base: string;
beforeEach(() => {
  base = realpathSync(mkdtempSync(path.join(tmpdir(), "anur-welcome-")));
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

const folder = (name: string, files: Record<string, string> = {}) => {
  const dir = path.join(base, name);
  mkdirSync(dir, { recursive: true });
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), text);
  }
  return dir;
};

describe("a new space's welcome", () => {
  it("is written into a brand-new folder, with a drawing it embeds, and named to open first", async () => {
    const dir = folder("Docs", { ".DS_Store": "" });
    const service = new FolderService(path.join(base, "support"), base);
    const opened = await service.open(1, dir);
    expect(opened).toMatchObject({ kind: "opened", folder: { welcome: WELCOME_DOC } });
    if (opened.kind === "opened") expect(opened.folder.docs).toContain(WELCOME_DOC);
    const text = readFileSync(path.join(dir, WELCOME_DOC), "utf8");
    expect(text).toContain(`![[${WELCOME_DRAWING}]]`);
    const names = buildSectionTree(text, { fileName: WELCOME_DOC }).sections.map((s) =>
      s.path.at(-1),
    );
    expect(names).toContain("Where to go?");
    const drawing = readFileSync(path.join(dir, WELCOME_DRAWING), "utf8");
    expect(drawing).toContain("%%\n## Drawing\n");
    const scene = JSON.parse(sceneOf(drawing, WELCOME_DRAWING) ?? "{}") as { elements: unknown[] };
    expect(scene.elements.length).toBeGreaterThan(8);
    // Still named after a file change, for a window that loads after the open.
    expect((await service.refresh(1))?.welcome).toBe(WELCOME_DOC);
    await service.closeAll();
  });

  it("isn't written into a folder with files, nor into one opened in Anur before", async () => {
    const service = new FolderService(path.join(base, "support"), base);
    const withNotes = folder("Notes", { "todo.txt": "milk" });
    expect(await service.open(1, withNotes)).toMatchObject({ kind: "opened" });
    expect(service.current(1)?.welcome).toBeUndefined();
    expect(() => readFileSync(path.join(withNotes, WELCOME_DOC))).toThrow();

    // Opened once and emptied: not new, so its welcome doesn't come back.
    const again = folder("Again");
    await service.open(2, again);
    await service.close(2);
    rmSync(path.join(again, WELCOME_DOC));
    rmSync(path.join(again, WELCOME_DRAWING));
    expect(await service.open(2, again)).toMatchObject({ kind: "opened" });
    expect(service.current(2)?.welcome).toBeUndefined();
    expect(() => readFileSync(path.join(again, WELCOME_DOC))).toThrow();
    await service.closeAll();
  });
});
