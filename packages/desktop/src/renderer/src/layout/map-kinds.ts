import type { Box } from "./map-boxes.ts";
import type { NameCommand } from "./name-command.ts";

/**
 * What each kind of thing on the map does with each gesture: the table in
 * Design - Smart Map, Gestures and placement, as code. Every gesture reads it,
 * so a new kind (31.7's faint tasks) gets all of them by adding one row.
 */
export type ItemKind = "box" | "task" | "option" | "edit" | "chat" | "link" | "fold";

export type KindSpec = {
  /** What `/` and right-click offer on it, in this order. */
  commands: readonly NameCommand[];
  /** The bar a click shows on it. */
  bar: readonly ("keep" | "drop" | "send" | "done" | "use")[];
  /** A click: picks it, opens what it is (a chat, a doc), or opens or shuts a fold. */
  click: "pick" | "open" | "fold";
  /** ⌘-click: it in the panel, its chat, or nothing more than a click. */
  cmdClick: "panel" | "chat" | null;
  /** Its hover card has New chat. */
  newChat: boolean;
  /** What right-click opens: a box's menu, its commands, or nothing. */
  menu: "box" | "commands" | null;
  /**
   * What Delete does to it (map-delete.ts): a solid box is the doc and goes with
   * what's under it; a pale one is a suggestion and is dropped; a chat's label
   * closes the chat. Each with ⌘Z.
   */
  delete: "remove" | "drop" | "close" | null;
};

export const KINDS: Record<ItemKind, KindSpec> = {
  box: {
    commands: ["deeper", "check", "plan", "build"],
    bar: [],
    click: "pick",
    cmdClick: "panel",
    newChat: true,
    menu: "box",
    delete: "remove",
  },
  task: {
    commands: ["check", "build"],
    // Send only while its run waits with something ready to go out (31.6).
    bar: ["send", "done"],
    click: "pick",
    cmdClick: "panel",
    newChat: true,
    menu: "box",
    delete: "remove",
  },
  option: {
    commands: ["deeper"],
    bar: ["keep", "drop"],
    click: "pick",
    cmdClick: "panel",
    newChat: true,
    menu: "commands",
    delete: "drop",
  },
  // An edit a chat proposed: Use, on the edit itself; it opens its chat.
  // A check's fix among them drops as its Drop does; another edit has no Drop.
  edit: {
    commands: [],
    bar: ["use"],
    click: "open",
    cmdClick: "chat",
    newChat: false,
    menu: null,
    delete: "drop",
  },
  // A chat's label on the map: a click opens it.
  chat: {
    commands: [],
    bar: [],
    click: "open",
    cmdClick: "chat",
    newChat: false,
    menu: null,
    delete: "close",
  },
  link: {
    commands: [],
    bar: [],
    click: "open",
    cmdClick: null,
    newChat: false,
    menu: null,
    delete: null,
  },
  fold: {
    commands: [],
    bar: [],
    click: "fold",
    cmdClick: null,
    newChat: false,
    menu: null,
    delete: null,
  },
};

/** Which row of the table a thing on the map is. */
export function kindOf(b: Pick<Box, "kind"> & Partial<Pick<Box, "fold" | "marks">>): ItemKind {
  if (b.fold) return "fold";
  if (b.kind === "section") return b.marks?.status ? "task" : "box";
  if (b.kind === "option") return "option";
  if (b.kind === "edit") return "edit";
  if (b.kind === "thread") return "chat";
  return "link";
}
