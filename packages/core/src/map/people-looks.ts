import { z } from "zod";
import { DeviceId } from "../ids.ts";

/**
 * People added by name, and the icon and name each person goes by (owners),
 * in `.anur/people/added/<device>.json`. A person is keyed as an `owner` list
 * stores them: their handle, else the name they were added by; a new name
 * changes only what shows, never the key. Newest entry on any device wins.
 */
export const PERSON_ICONS = [
  "fox",
  "turtle",
  "octopus",
  "owl",
  "bee",
  "dolphin",
  "butterfly",
  "whale",
  "lion",
  "panda",
  "penguin",
  "giraffe",
] as const;
export const PersonIcon = z.enum(PERSON_ICONS);
export type PersonIcon = z.infer<typeof PersonIcon>;

const At = z.iso.datetime({ precision: 3 });
const Key = z.string().min(1).max(80);

export const PeopleAddedFile = z.object({
  v: z.literal(1),
  dev: DeviceId,
  /** Added by name: their name, as `owner` lists store it. */
  added: z.record(Key, z.object({ at: At }).strict()),
  /** Each person's icon, by key. */
  icons: z.record(Key, z.object({ at: At, icon: PersonIcon }).strict()),
  /** The name each person goes by, by key, as someone edited it; newer than their own note wins. */
  names: z.record(Key, z.object({ at: At, name: Key }).strict()).default({}),
});
export type PeopleAddedFile = z.infer<typeof PeopleAddedFile>;

/** Everyone added by name, and each key's newest icon and edited name, across devices' files. */
export function mergePeopleAdded(files: readonly PeopleAddedFile[]): {
  added: string[];
  icons: Map<string, PersonIcon>;
  names: Map<string, { at: string; name: string }>;
} {
  const added = new Set<string>();
  const icons = new Map<string, { at: string; icon: PersonIcon }>();
  const names = new Map<string, { at: string; name: string }>();
  for (const f of files) {
    for (const k of Object.keys(f.added)) added.add(k);
    for (const [k, e] of Object.entries(f.icons)) {
      const had = icons.get(k);
      if (!had || had.at < e.at) icons.set(k, e);
    }
    for (const [k, e] of Object.entries(f.names)) {
      const had = names.get(k);
      if (!had || had.at < e.at) names.set(k, e);
    }
  }
  return { added: [...added], icons: new Map([...icons].map(([k, e]) => [k, e.icon])), names };
}

/** A person's icon until they pick one: the same on every Mac, from their key. */
export function defaultIcon(key: string): PersonIcon {
  let h = 0;
  for (const ch of key) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return PERSON_ICONS[h % PERSON_ICONS.length] ?? "fox";
}
