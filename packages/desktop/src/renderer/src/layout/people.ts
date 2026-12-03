import { defaultIcon, type PersonIcon } from "@anur/core";
import { ICON_LOOK, personKey } from "./marks.tsx";
/**
 * Who works in the open folder (people), for the page: an `owner` property
 * holds handles, and the page shows each as the name its person goes by.
 */
export type KnownPerson = { handle: string | null; key?: string; name: string; icon?: PersonIcon };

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
  const p = known.find((x) => personKey(x) === key);
  const { emoji, ring } = ICON_LOOK[p?.icon ?? defaultIcon(key)];
  const icon = document.createElement("span");
  icon.className = "cm-lp-owner-icon";
  icon.style.boxShadow = `inset 0 0 0 1.5px ${ring}`;
  icon.textContent = emoji;
  const name = nameOfHandle(key);
  chip.replaceChildren(icon, name);
  chip.title = name === key ? "" : key;
}

/** The name of the person an owner key names, else the key as written. */
export const nameOfHandle = (key: string) => known.find((p) => personKey(p) === key)?.name ?? key;

/** Everyone to suggest as an owner, by the value an `owner` list stores. */
export const ownerChoices = () => known.map((p) => ({ value: personKey(p), name: p.name }));

/** The open folder's people, each with the icon the map gives them. */
export const knownPeople = () =>
  known.map((p) => ({ ...p, icon: p.icon ?? defaultIcon(personKey(p)) }));
