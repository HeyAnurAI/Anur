import { describe, expect, it } from "vitest";
import type { MenuItemConstructorOptions } from "electron";
import { textMenuItems, type TextMenuActions } from "./text-menu.ts";

const flags = {
  canUndo: true,
  canRedo: true,
  canCut: true,
  canCopy: true,
  canPaste: true,
  canDelete: true,
  canSelectAll: true,
  canEditRichly: false,
};
const base = {
  isEditable: false,
  selectionText: "",
  misspelledWord: "",
  dictionarySuggestions: [] as string[],
  linkURL: "",
  editFlags: flags,
};
const calls: string[] = [];
const act: TextMenuActions = {
  replaceMisspelling: (w) => calls.push(`fix ${w}`),
  learnSpelling: (w) => calls.push(`learn ${w}`),
  lookUp: () => calls.push("look up"),
  search: (t) => calls.push(`search ${t}`),
  openLink: (u) => calls.push(`open ${u}`),
  copyLink: (u) => calls.push(`copy ${u}`),
};
const names = (items: MenuItemConstructorOptions[]) =>
  items.map((i) => i.label ?? i.role ?? i.type);

describe("the right-click text menu", () => {
  it("shows nothing off text, so a right-click on empty chrome stays quiet", () => {
    expect(textMenuItems(base, act)).toEqual([]);
  });

  it("offers cut, copy, paste and Look Up on a selection in a doc", () => {
    const items = textMenuItems({ ...base, isEditable: true, selectionText: "Assort Health" }, act);
    expect(names(items)).toEqual([
      "Look Up “Assort Health”",
      "Search with Google",
      "separator",
      "cut",
      "copy",
      "paste",
      "selectAll",
    ]);
  });

  it("puts spelling fixes first and runs the one picked", () => {
    calls.length = 0;
    const items = textMenuItems(
      { ...base, isEditable: true, misspelledWord: "teh", dictionarySuggestions: ["the", "tech"] },
      act,
    );
    expect(names(items).slice(0, 4)).toEqual(["the", "tech", "Learn Spelling", "separator"]);
    (items[0]?.click as () => void)();
    expect(calls).toEqual(["fix the"]);
  });

  it("offers a web link but never a link that would run something on the Mac", () => {
    expect(names(textMenuItems({ ...base, linkURL: "https://heyanur.ai" }, act))).toEqual([
      "Open Link",
      "Copy Link",
    ]);
    expect(textMenuItems({ ...base, linkURL: "file:///Applications/Calculator.app" }, act)).toEqual(
      [],
    );
  });

  it("follows the page's edit flags, so Paste is off when there's nothing to paste", () => {
    const items = textMenuItems(
      {
        ...base,
        isEditable: true,
        editFlags: { ...flags, canCut: false, canCopy: false, canPaste: false },
      },
      act,
    );
    expect(items.find((i) => i.role === "paste")?.enabled).toBe(false);
    expect(items.find((i) => i.role === "selectAll")?.enabled).toBe(true);
  });
});
