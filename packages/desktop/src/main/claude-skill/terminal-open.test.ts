import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { terminalHandler, type TerminalDeps } from "./terminal.ts";

/**
 * A folder open in Anur with one doc and a link to a vault elsewhere, whose
 * docs the folder's list doesn't hold (2026-12-08: a vault reached through a
 * symlink couldn't be opened).
 */
function setup(over: Partial<TerminalDeps> = {}, { closed = false } = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), "anur-term-open-"));
  writeFileSync(path.join(folder, "plan.md"), "# Plan\n\n## Risks\n");
  const vault = mkdtempSync(path.join(tmpdir(), "anur-term-vault-"));
  mkdirSync(path.join(vault, "fundraising"));
  writeFileSync(path.join(vault, "fundraising", "Checklist.md"), "# Checklist\n\n## Team\n");
  symlinkSync(vault, path.join(folder, "vault"));
  const opened: { rel: string; section: string | null }[] = [];
  const files: { file: string; section: string | null }[] = [];
  const deps = {
    front: () => ({ folder, docs: ["plan.md"], webContentsId: 1 }),
    open: (_id: number, rel: string, section: string | null) => {
      opened.push({ rel, section });
      return true;
    },
    openFile: (file: string, section: string | null) => {
      files.push({ file, section });
      return Promise.resolve(null);
    },
    ...over,
  } as Record<string, unknown>;
  if (closed) delete deps.openFile;
  return { call: terminalHandler(deps as unknown as TerminalDeps), folder, vault, opened, files };
}

describe("anur_open", () => {
  it("opens a doc in the open folder as before", async () => {
    const { call, opened, files } = setup();
    expect(await call("anur_open", { doc: "plan", section: "Risks" })).toEqual({
      text: 'Opened plan.md in Anur, at "Risks".',
    });
    expect(opened).toEqual([{ rel: "plan.md", section: "Risks" }]);
    expect(files).toEqual([]);
  });

  it("opens a file through a link, from the session's folder", async () => {
    const { call, folder, files } = setup();
    const r = await call("anur_open", {
      doc: "vault/fundraising/Checklist",
      _cwd: folder,
    });
    const file = path.join(folder, "vault", "fundraising", "Checklist.md");
    expect(r).toEqual({ text: `Opened ${file} in Anur.` });
    expect(files).toEqual([{ file, section: null }]);
  });

  it("opens a file outside the open folder by its full path, at a section", async () => {
    const { call, vault, files } = setup();
    const file = path.join(vault, "fundraising", "Checklist.md");
    expect(await call("anur_open", { doc: file, section: "Team" })).toEqual({
      text: `Opened ${file} in Anur, at "Team".`,
    });
    expect(files).toEqual([{ file, section: "Team" }]);
  });

  it("still says there's no such doc when no file is there", async () => {
    const { call, folder, files } = setup();
    const r = await call("anur_open", { doc: "nowhere/Missing.md", _cwd: folder });
    expect("error" in r && r.error).toMatch(/There's no nowhere\/Missing\.md/);
    expect(files).toEqual([]);
  });

  it("says why when Anur can't open the file's folder", async () => {
    const held = "Another Anur on this Mac has it open.";
    const { call, vault } = setup({ openFile: () => Promise.resolve(held) });
    const file = path.join(vault, "fundraising", "Checklist.md");
    expect(await call("anur_open", { doc: file })).toEqual({
      error: `Anur couldn't open ${file}: ${held}`,
    });
  });

  it("says Anur is closed when nothing can show the file", async () => {
    const { call, vault } = setup({}, { closed: true });
    const r = await call("anur_open", { doc: path.join(vault, "fundraising", "Checklist.md") });
    expect("error" in r && r.error).toMatch(/Anur is closed/);
  });
});

describe("anur_shown", () => {
  it("names the folder and the doc on screen", async () => {
    const { call } = setup({ shown: () => ({ folder: "/f", doc: "plans/launch.md" }) });
    expect(await call("anur_shown", {})).toEqual({
      text: "Anur shows plans/launch.md, in the folder /f.",
    });
  });

  it("says when a folder is open but no doc is", async () => {
    const { call } = setup({ shown: () => ({ folder: "/f", doc: null }) });
    expect(await call("anur_shown", {})).toEqual({
      text: "Anur has the folder /f open and shows no doc.",
    });
  });

  it("says when Anur shows nothing", async () => {
    const { call } = setup({ shown: () => null });
    const r = await call("anur_shown", {});
    expect("error" in r && r.error).toMatch(/shows no doc/);
  });
});
