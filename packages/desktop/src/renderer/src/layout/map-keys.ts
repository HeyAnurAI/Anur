/**
 * The strip of keys on a map. It grows with the map, so a new one isn't met with
 * keys for things it doesn't have yet: adding boxes and the actions first, the key
 * to a box's chats once there is a chat. Every key works whether shown or not;
 * Help ▸ Map Shortcuts lists them all.
 *
 * The marks' keys (status, owner, priority, due) aren't here: Style, in the right
 * panel, says each beside its mark, where a person reaches for it (2026-12-08).
 */
export type MapKey = readonly [key: string, what: string, needs?: "chat" | "focus"];

/** A mark's key, as Style shows it in brackets after the mark's name. */
export const MARK_KEYS = {
  owner: "⌘A",
  status: "⌘S",
  priority: "⌘⇧P",
  due: "⌘⇧D",
} as const;

const KEYS: readonly MapKey[] = [
  ["Tab", "add under"],
  ["Enter", "add below"],
  ["/", "actions"],
  ["Esc", "up one level", "focus"],
  ["⌘-click", "chats", "chat"],
];

export function mapKeys(has: {
  /** A chat on any box. */
  chats: boolean;
  /** The map shows one branch. */
  focused?: boolean;
}): readonly MapKey[] {
  const on = { chat: has.chats, focus: !!has.focused };
  return KEYS.filter(([, , needs]) => !needs || on[needs]);
}
