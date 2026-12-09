import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readAnurLink } from "@anur/core";
import { describe, expect, it } from "vitest";
import { findLinked, linkTo } from "./anur-links.ts";

const temp = (p: string) => mkdtempSync(path.join(tmpdir(), p));

describe("Anur links between two copies of a space", () => {
  it("open the doc in the other copy, wherever it is", async () => {
    const mine = path.join(temp("anur-link-a-"), "Team Notes");
    mkdirSync(path.join(mine, "company", "fundraising"), { recursive: true });
    writeFileSync(path.join(mine, "company", "fundraising", "Pitch Q&A.md"), "# Pitch\n");
    execFileSync("git", ["-C", mine, "init", "-q"]);
    execFileSync("git", [
      "-C",
      mine,
      "remote",
      "add",
      "origin",
      "git@github.com:HiAnur/TeamNotes.git",
    ]);
    const url = await linkTo(mine, "company/fundraising/Pitch Q&A.md", "Traction");
    const link = readAnurLink(url);
    // The app's own link names the same doc, with no web page between.
    const appUrl = await linkTo(mine, "company/fundraising/Pitch Q&A.md", "Traction", "app");
    expect(appUrl.startsWith("anur://open?space=")).toBe(true);
    expect(readAnurLink(appUrl)).toEqual(link);
    expect(link).toMatchObject({
      file: "company/fundraising/Pitch Q&A.md",
      heading: "Traction",
      repo: "HiAnur/TeamNotes",
    });
    // The ID is committed with the folder, so a teammate's copy has it too.
    expect(readFileSync(path.join(mine, ".anur", "home-id"), "utf8").trim()).toBe(link?.space);
    const theirs = path.join(temp("anur-link-b-"), "elsewhere", "notes");
    cpSync(mine, theirs, { recursive: true });
    if (!link) throw new Error("no link");
    expect(await findLinked(link, ["/nowhere", theirs])).toEqual({
      home: theirs,
      file: path.join(theirs, "company", "fundraising", "Pitch Q&A.md"),
    });
    // Opened as part of a bigger folder: found among its homes.
    expect((await findLinked(link, [path.dirname(path.dirname(theirs))]))?.home).toBe(theirs);
    // Renamed since: the space opens alone.
    rmSync(path.join(theirs, "company", "fundraising", "Pitch Q&A.md"));
    expect(await findLinked(link, [theirs])).toEqual({ home: theirs, file: null });
    // Not on this Mac.
    expect(await findLinked(link, [temp("anur-link-c-")])).toBeNull();
  });

  it("names the repo inside an opened workspace, not the workspace", async () => {
    const workspace = temp("anur-link-ws-");
    const repo = path.join(workspace, "api");
    mkdirSync(path.join(repo, "docs"), { recursive: true });
    writeFileSync(path.join(repo, "docs", "Design.md"), "# Design\n");
    execFileSync("git", ["-C", repo, "init", "-q"]);
    const link = readAnurLink(await linkTo(workspace, "api/docs/Design.md", null));
    expect(link).toMatchObject({ file: "docs/Design.md", heading: null, repo: null });
    expect(readFileSync(path.join(repo, ".anur", "home-id"), "utf8").trim()).toBe(link?.space);
  });
});
