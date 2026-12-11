/**
 * The strip of keys on a map. It grows with the map, so a new one isn't met with
 * keys for things it doesn't have yet: adding boxes and the actions first, the key
 * to a box's chats once there is a chat, the marks' keys once a box is a task.
 * Every key works whether shown or not; Help ▸ Map Shortcuts lists them all.
 */
export type MapKey = readonly [key: string, what: string, needs?: "chat" | "task" | "focus"];

const KEYS: readonly MapKey[] = [
  ["Tab", "add under"],
  ["Enter", "add below"],
  ["/", "actions"],
  ["Esc", "up one level", "focus"],
  ["⌘-click", "chats", "chat"],
  ["⌘S", "status", "task"],
  ["⌘A", "owner", "task"],
  ["⌘⇧P", "priority", "task"],
  ["⌘⇧D", "due", "task"],
];

export function mapKeys(has: {
  /** A chat on any box. */
  chats: boolean;
  /** A box with a status, where the folder keeps marks. */
  tasks: boolean;
  /** The map shows one branch. */
  focused?: boolean;
}): readonly MapKey[] {
  const on = { chat: has.chats, task: has.tasks, focus: !!has.focused };
  return KEYS.filter(([, , needs]) => !needs || on[needs]);
}
