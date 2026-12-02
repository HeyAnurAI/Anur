import type { ContextMenuParams, MenuItemConstructorOptions } from "electron";
import { opensOutside } from "@anur/core";

/** What a right-click on text can do beyond Electron's own edit roles. */
export type TextMenuActions = {
  replaceMisspelling: (word: string) => void;
  learnSpelling: (word: string) => void;
  lookUp: () => void;
  search: (text: string) => void;
  openLink: (url: string) => void;
  copyLink: (url: string) => void;
};

type Params = Pick<
  ContextMenuParams,
  | "isEditable"
  | "selectionText"
  | "misspelledWord"
  | "dictionarySuggestions"
  | "linkURL"
  | "editFlags"
>;

const SEP = { type: "separator" } as const;

/**
 * The menu a right-click on text opens, as in Notes or Safari: spelling first,
 * then the link, then cut, copy and paste, then Look Up. Empty where there's no text.
 */
export function textMenuItems(p: Params, act: TextMenuActions): MenuItemConstructorOptions[] {
  const selected = p.selectionText.trim();
  const link = p.linkURL && opensOutside(p.linkURL) ? p.linkURL : "";
  if (!p.isEditable && !selected && !link) return [];
  const groups: MenuItemConstructorOptions[][] = [];

  if (p.isEditable && p.misspelledWord) {
    const word = p.misspelledWord;
    const fixes = p.dictionarySuggestions.slice(0, 5);
    groups.push([
      ...(fixes.length
        ? fixes.map((s) => ({
            label: s,
            click: () => {
              act.replaceMisspelling(s);
            },
          }))
        : [{ label: "No Guesses Found", enabled: false }]),
      {
        label: "Learn Spelling",
        click: () => {
          act.learnSpelling(word);
        },
      },
    ]);
  }
  if (link)
    groups.push([
      {
        label: "Open Link",
        click: () => {
          act.openLink(link);
        },
      },
      {
        label: "Copy Link",
        click: () => {
          act.copyLink(link);
        },
      },
    ]);
  if (selected) {
    const short = selected.length > 24 ? `${selected.slice(0, 24).trimEnd()}…` : selected;
    groups.push([
      { label: `Look Up “${short}”`, click: act.lookUp },
      {
        label: `Search with Google`,
        click: () => {
          act.search(selected);
        },
      },
    ]);
  }
  const f = p.editFlags;
  groups.push(
    p.isEditable
      ? [
          { role: "cut", enabled: f.canCut },
          { role: "copy", enabled: f.canCopy },
          { role: "paste", enabled: f.canPaste },
          { role: "selectAll", enabled: f.canSelectAll },
        ]
      : selected
        ? [{ role: "copy" }]
        : [],
  );
  return groups.filter((g) => g.length).flatMap((g, i) => (i ? [SEP, ...g] : g));
}
