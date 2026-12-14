/**
 * Map marks: a section's status (right of its name) and its owner (left of
 * it), as the mock has them. Stored in `.anur` by section ID (main/folder/map-marks.ts).
 */
import {
  defaultIcon,
  dueLabel,
  overdue,
  type PersonIcon,
  type SectionMarks,
  type SectionPriority,
  type SectionStatus,
} from "@anur/core";
import type { MenuEntry } from "../../../shared/ipc-contract.ts";

export type Marks = SectionMarks;

export const PRIORITIES: readonly { id: SectionPriority; label: string }[] = [
  { id: "one-thing", label: "One thing" },
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
  { id: "low", label: "Low" },
];

/** When a box is due (35.4): "Apr 14" after its name, red once the day has passed. */
export function DueMark({ due }: { due: string }) {
  const late = overdue(due);
  return (
    <span
      className={`map-due${late ? " late" : ""}`}
      role="img"
      aria-label={`Due ${dueLabel(due)}${late ? ", past due" : ""}`}
    >
      {dueLabel(due)}
    </span>
  );
}

/** A date as a due date is kept: `YYYY-MM-DD` on this Mac's calendar. */
export function dayOf(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The days a due date is most often set to, from today: today, Friday, a week on. */
export function quickDays(today: Date = new Date()): { label: string; day: string }[] {
  const plus = (n: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + n);
    return dayOf(d);
  };
  const toFriday = (5 - today.getDay() + 7) % 7 || 7;
  return [
    { label: "Today", day: plus(0) },
    { label: "Tomorrow", day: plus(1) },
    { label: "Friday", day: plus(toFriday) },
    { label: "Next week", day: plus(7) },
  ];
}

/** A box's priority, a flag in its colour right of its name, as Living Map draws a flag. */
export function PriorityMark({ priority }: { priority: SectionPriority }) {
  const label = PRIORITIES.find((p) => p.id === priority)?.label ?? priority;
  return (
    <span
      className="map-look priority"
      data-priority={priority}
      role="img"
      aria-label={`${label} priority`}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M5.5 12V4.2m0 .3c2-1.3 2.7 1.3 5.3 0v3.6c-2.6 1.3-3.3-1.3-5.3 0"
          fill="#fff"
          stroke="#fff"
          strokeWidth="1.3"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

/**
 * In the order people pick them, each with its key while the list is open: the
 * statuses Linear and most trackers use, Pending to Done, then Blocked and Cancelled.
 */
export const STATUSES: readonly { id: SectionStatus; label: string; key: string }[] = [
  { id: "pending", label: "Pending", key: "1" },
  { id: "in_progress", label: "In progress", key: "2" },
  { id: "done", label: "Done", key: "3" },
  { id: "blocked", label: "Blocked", key: "4" },
  { id: "cancelled", label: "Cancelled", key: "5" },
];

/** Where the steps toward Done end and Blocked and Cancelled begin, for the line between. */
export const isProgress = (s: SectionStatus) => s !== "blocked" && s !== "cancelled";

/** 25% and 75%, kept by marks set while progress had steps, read as In progress. */
const shown = (s: SectionStatus): SectionStatus =>
  s === "quarter" || s === "three_quarters" ? "in_progress" : s;

export const statusLabel = (s: SectionStatus) =>
  STATUSES.find((x) => x.id === shown(s))?.label ?? s;

const IN_PROGRESS =
  '<circle cx="8" cy="8" r="6.5" fill="none" stroke="var(--mark-progress)" stroke-width="1.6"/><path d="M8 3.2a4.8 4.8 0 0 1 0 9.6z" fill="var(--mark-progress)"/>';

/** Each status's icon, drawn in a 16×16 box, for the map and the page. */
export const STATUS_SVG: Record<SectionStatus, string> = {
  pending:
    '<circle cx="8" cy="8" r="6.5" fill="none" stroke="var(--mark-pending)" stroke-width="1.6" stroke-dasharray="2.4 2"/>',
  in_progress: IN_PROGRESS,
  quarter: IN_PROGRESS,
  three_quarters: IN_PROGRESS,
  blocked:
    '<circle cx="8" cy="8" r="7" fill="var(--mark-blocked)"/><rect x="4" y="7" width="8" height="2" rx="1" fill="#fff"/>',
  cancelled:
    '<circle cx="8" cy="8" r="7" fill="var(--mark-cancelled)"/><path d="M5.5 5.5l5 5M10.5 5.5l-5 5" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>',
  done: '<circle cx="8" cy="8" r="7" fill="var(--mark-done)"/><path d="M4.8 8.2l2.2 2.2 4.2-4.6" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
};

export function StatusIcon({ status }: { status: SectionStatus }) {
  return (
    <svg
      className="map-mark-status"
      viewBox="0 0 16 16"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: STATUS_SVG[status] }}
    />
  );
}

/**
 * Each person's colour, by the icon value kept for them (owners). A person shows as their
 * initials on it, 16px as the other marks are (Harshit, 2026-12-12: an animal emoji in a 22px
 * ring read as bigger than the rest and not professional). The values stay as they were kept,
 * so older Anurs, which draw the animal, read the same people in the same colours.
 */
export const ICON_LOOK: Record<PersonIcon, { ring: string; label: string }> = {
  fox: { ring: "#e07b39", label: "Orange" },
  turtle: { ring: "#3b9c4a", label: "Green" },
  octopus: { ring: "#c2417a", label: "Pink" },
  owl: { ring: "#b8860b", label: "Gold" },
  bee: { ring: "#d6a01d", label: "Yellow" },
  dolphin: { ring: "#2f6fde", label: "Blue" },
  butterfly: { ring: "#7b5bd6", label: "Violet" },
  whale: { ring: "#1f9d8f", label: "Teal" },
  lion: { ring: "#d6453d", label: "Red" },
  panda: { ring: "#555555", label: "Grey" },
  penguin: { ring: "#2b4a7a", label: "Navy" },
  giraffe: { ring: "#a8742c", label: "Brown" },
};

/** A person's initials: the first letters of their first and last names, else of their one name. */
export function initialsOf(name: string): string {
  const words = name
    .replace(/@.*$/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  const first = firstLetter(words[0] ?? "");
  const last = words.length > 1 ? firstLetter(words.at(-1) ?? "") : "";
  return (first + last).toUpperCase() || "?";
}
/** A word's first letter as a person reads it, an accent or a non-Latin letter whole. */
const firstLetter = (word: string): string =>
  new Intl.Segmenter().segment(word)[Symbol.iterator]().next().value?.segment ?? "";

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
};
/**
 * The initials' colour on a person's colour: white, as Linear's and Notion's are, unless the
 * colour is too light for white to read (contrast under 2.4, Yellow); then the ink's dark.
 * Dark on every mid-tone, where it also measured higher, looked muddy (2026-12-12).
 */
export function inkOn(hex: string): string {
  return 1.05 / (luminance(hex) + 0.05) >= 2.4 ? "#ffffff" : "#1c1c1a";
}

/** An owner mark drawn outside React (the page's chips): initials on their colour. */
export function fillOwnerMark(el: HTMLElement, icon: PersonIcon, name: string): void {
  const { ring } = ICON_LOOK[icon];
  el.style.background = ring;
  el.style.color = inkOn(ring);
  // In their own span, which the style trims to the capitals so they sit centred.
  const initials = document.createElement("span");
  initials.textContent = initialsOf(name);
  el.replaceChildren(initials);
}

/** A person as the folder's people list has them (owners). */
export type Person = {
  handle: string | null;
  /** How an `owner` list stores them, when it isn't their handle or name (renamed). */
  key?: string;
  name: string;
  icon: PersonIcon;
  /** The person using this computer: who "me" is. */
  me?: boolean | undefined;
};

/** How an `owner` list stores a person: their handle, else the name they were added by. */
export const personKey = (p: { key?: string; handle: string | null; name: string }) =>
  p.key ?? p.handle ?? p.name;

/** The person an owner key names; someone not in the list yet shows by the key, with an icon from it. */
export const ownerOf = (key: string, people: readonly Person[]): Person =>
  people.find((p) => personKey(p) === key) ?? { handle: null, name: key, icon: defaultIcon(key) };

/** A person's mark: their initials on their colour; a plain dot of it with no name yet (choosing one). */
export function IconMark({
  icon,
  name,
  title,
}: {
  icon: PersonIcon;
  name?: string | undefined;
  title?: string | undefined;
}) {
  const { ring } = ICON_LOOK[icon];
  return (
    <span className="map-owner" title={title} style={{ background: ring, color: inkOn(ring) }}>
      {name?.trim() ? <span>{initialsOf(name)}</span> : null}
    </span>
  );
}

/** The Status menu's items; a pick's id is `status:<id>`, or `status:` for none. */
export const statusMenu = (now: Marks): MenuEntry[] => [
  { id: "status:", label: "No status", checked: !now.status, key: "0" },
  ...STATUSES.map((st) => ({
    id: `status:${st.id}`,
    label: st.label,
    checked: now.status === st.id,
    key: st.key,
  })),
];

/** The Owner menu's items, people already owning boxes on this map first; a pick's id is `owner:<key>`, or `owner:` for no one. */
export const ownerMenu = (
  now: Marks,
  people: readonly Person[],
  onMap: readonly string[] = [],
): MenuEntry[] => {
  const first = onMap.map((k) => ownerOf(k, people));
  const rest = people.filter((p) => !onMap.includes(personKey(p)));
  const item = (p: Person) => ({
    id: `owner:${personKey(p)}`,
    label: p.name,
    checked: now.owner === personKey(p),
  });
  return [
    ...first.map(item),
    ...(first.length && rest.length ? [{ separator: true as const }] : []),
    ...rest.map(item),
    { separator: true as const },
    { id: "owner:", label: "No owner", checked: !now.owner },
  ];
};

/** What a picked menu id sets, or null for an id that isn't a mark. */
export function markPicked(
  id: string | null,
): { status: SectionStatus | null } | { owner: string | null } | null {
  if (id?.startsWith("status:")) return { status: (id.slice(7) || null) as SectionStatus | null };
  if (id?.startsWith("owner:")) return { owner: id.slice(6) || null };
  return null;
}
