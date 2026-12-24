import { frontChat, type ChatTabs } from "../regions/chat-tabs.ts";

/**
 * A chat about the whole space belongs to no file, so the file in front changing doesn't
 * move the panel off it (2026-12-24; mock: AnurObsidian `engineering/mocks/Mock - Space Chat
 * Across Tabs.html`, B). Only a chat that has started stays: an Ask the space box with
 * nothing sent follows the file, as the panel always has.
 */
export const staysOnSpace = (scope: "section" | "doc" | "folder", chatOpen: boolean) =>
  scope === "folder" && chatOpen;

/**
 * Ask the space, pressed while a file's chats show: the space chat left open comes back to
 * the front. With none open, or pressed while it shows, it is a box to ask anew.
 */
export const askBringsBack = (scope: "section" | "doc" | "folder", spaceTabs: ChatTabs) =>
  scope !== "folder" && frontChat(spaceTabs) !== null;
