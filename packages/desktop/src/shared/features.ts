/**
 * The Core features as modules (group 12; Architecture, "Features as
 * modules"): one registry, read by Settings, the page and main. Two are
 * always on; the rest have a switch, kept in app settings, and start on.
 * Since 2026-12-12 none can be turned off: Settings shows each switch on and greyed.
 * Anything that signs in to an outside service, as Linear does, is a
 * downloaded plugin instead (Settings → Plugins), never a module here.
 */
export const FEATURES = [
  {
    id: "page-map",
    name: "Page and map",
    what: "Every doc as a page and as a map drawn from its headings: boxes to move, add, link and open.",
    always: true,
  },
  {
    id: "think",
    name: "Chats",
    what: "Chats with your agent on each box: ideas and tasks to keep, edits to use, what it read kept with them.",
    always: true,
  },
  {
    id: "links",
    name: "Links as context",
    what: "A link to another section draws a line on the map, and a chat on that box reads the linked text too.",
    always: false,
  },
  {
    id: "history",
    name: "Section history",
    what: "Keeps every version of a box's text: History, in the box's panel, shows each one with Restore.",
    always: false,
  },
  {
    id: "actions",
    name: "Go deeper, Plan, Fact-check, Execute",
    what: "Press / on a box, or ask its chat: your agent breaks it down, plans its tasks, tests its claims against its sources, or does what it says.",
    always: false,
  },
] as const;

export type FeatureId = (typeof FEATURES)[number]["id"];
export type SwitchableId = Extract<(typeof FEATURES)[number], { always: false }>["id"];
export type FeatureFlags = Record<SwitchableId, boolean>;

export const SWITCHABLE: SwitchableId[] = ["links", "history", "actions"];

export const isSwitchable = (id: string): id is SwitchableId =>
  (SWITCHABLE as string[]).includes(id);

/** Every switchable module is on until it's turned off. */
export const DEFAULT_FLAGS: FeatureFlags = {
  links: true,
  history: true,
  actions: true,
};

/**
 * The flags in saved settings; anything missing or not a yes-or-no takes its default.
 * `sectionHistory` is the switch from before the registry, read once.
 */
export function flagsFrom(
  _raw?: unknown,
  _legacy: { sectionHistory?: unknown } = {},
): FeatureFlags {
  // Every feature is on and can't be turned off (2026-12-12): one turned off before reads as on.
  return { ...DEFAULT_FLAGS };
}
