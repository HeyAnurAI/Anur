import { defaultIcon, type PersonIcon } from "@anur/core";
import { ICON_LOOK } from "./marks.tsx";
/**
 * Who works in the open folder (people), for the page: an `owner` property
 * holds handles, and the page shows each as the name its person goes by.
 */
export type KnownPerson = { handle: string | null; name: string; icon?: PersonIcon };

let known: KnownPerson[] = [];

/** The open folder's people, as App reads them whenever the folder changes. */
export function setPeople(people: readonly KnownPerson[]): void {
  known = [...people];
  // Owner chips already on the page take their names now, not on the next redraw.
  for (const chip of document.querySelectorAll<HTMLElement>("[data-owner]")) {
    fillOwnerChip(chip, chip.dataset.owner ?? "");
  }
}

/** An owner chip: their icon, as the map shows it, then the name they go by (owners). */
export function fillOwnerChip(chip: HTMLElement, key: string): void {
  const p = known.find((x) => (x.handle ?? x.name) === key);
  const { emoji, ring } = ICON_LOOK[p?.icon ?? defaultIcon(key)];
  const icon = document.createElement("span");
  icon.className = "cm-lp-owner-icon";
  icon.style.boxShadow = `inset 0 0 0 1.5px ${ring}`;
  icon.textContent = emoji;
  const name = nameOfHandle(key);
  chip.replaceChildren(icon, name);
  chip.title = name === key ? "" : key;
}

/** A handle's name, else the handle as written. */
export const nameOfHandle = (handle: string) =>
  known.find((p) => p.handle === handle)?.name ?? handle;

/** Everyone to suggest as an owner, by the value an `owner` list stores. */
export const ownerChoices = () => known.map((p) => ({ value: p.handle ?? p.name, name: p.name }));
