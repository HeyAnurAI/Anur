import type { Channel } from "./ipc-contract.ts";

/** A chat's requests: Connect runs the folder's chats as the Mac app does (threads/thread-requests.ts). */
export const THREAD_CALLS = [
  "thread:list",
  "thread:recent",
  "thread:start",
  "runs:free",
  "thread:send",
  "thread:stop",
  "thread:step-status",
  "thread:open-in-claude",
  "thread:permission",
  "thread:agent",
  "thread:option",
  "thread:rename",
  "thread:close",
  "thread:private",
  "thread:delete",
  "thread:lands",
  "thread:skip-option",
  "thread:explore-option",
  "thread:unuse-option",
  "thread:use-option",
  "preview:list",
  "preview:update",
  "preview:unsaved",
  "preview:apply",
  "thread:page-back",
  "thread:undo-created",
  "thread:use-all",
  "thread:undo-all",
  "thread:auto-undo",
  "thread:auto-taken-back",
  "thread:auto-used",
  "thread:note",
] as const satisfies readonly Channel[];
export type ThreadCall = (typeof THREAD_CALLS)[number];

/** Decisions and My tasks, as the Mac app answers them (decision-requests.ts, task-requests.ts). */
export const KEPT_CALLS = [
  "decisions:all",
  "decision:edit",
  "findings:list",
  "finding:decide",
  "decision:revise",
  "tasks:mine",
  "task:execute",
  "task:reopen",
] as const satisfies readonly Channel[];
export type KeptCall = (typeof KEPT_CALLS)[number];

/** Plugins: the core ones on for a folder, and those from Anur's feed (folder-plugins.ts). */
export const PLUGIN_CALLS = [
  "plugins:list",
  "plugin:statuses",
  "plugin:action",
  "plugin:panels",
  "plugin:media",
  "plugin:settings",
  "plugin:set-setting",
  "plugin:keep-on-mac",
  "market:list",
  "market:install",
  "market:update",
  "market:uninstall",
  "market:set",
] as const satisfies readonly Channel[];
export type PluginCall = (typeof PLUGIN_CALLS)[number];
/** A folder's requests beyond its docs and maps (folder-requests.ts). */
export const FOLDER_CALLS = [
  "folder:search",
  "history:restored",
  "journal:list",
  "journal:keep",
  "journal:drop",
  "links:plan",
  "recovery:read",
  "recovery:write",
  "recovery:clear",
  "base:read",
  "drawing:save",
  "templates:read",
  "storage:read",
  "storage:clean",
  "anur:publicRepo",
] as const satisfies readonly Channel[];
export type FolderCall = (typeof FOLDER_CALLS)[number];

/** Task trackers, such as Linear: headings linked to issues (folder-trackers.ts). */
export const TRACKER_CALLS = [
  "tracker:view",
  "tracker:connect",
  "tracker:disconnect",
  "tracker:create",
  "tracker:set-status",
  "tracker:search",
  "tracker:set-home",
  "tracker:sync",
] as const satisfies readonly Channel[];
export type TrackerCall = (typeof TRACKER_CALLS)[number];

/**
 * The Mac app's requests Anur Connect answers for the web map (Design - Web
 * Spaces), by their own names: its agent host answers these, and its own
 * picker answers `folder:choose`. No Node here: the page imports it.
 */
export const HOST_SPACE_CALLS = [
  "folder:current",
  "doc:open",
  "doc:read",
  "doc:shown",
  "doc:kept",
  "doc:save",
  "spaces:list",
  "spaces:peek",
  "spaces:forget",
  "spaces:open",
  "doc:create",
  "folder:create",
  "file:move",
  "file:duplicate",
  "file:trash",
  "file:restore",
  "link:text",
  "map:read",
  "map:mark",
  "map:save",
  "map:ink",
  "map:ink-change",
  "table:widths",
  "table:set-widths",
  "links:update",
  // The page's answer to an agent's action Connect handed it (`actions:run`).
  "actions:done",
  // A new chat's mode, model and effort, as its agent's last session left them.
  "agent:options",
  // The agent's commands and skills, for the chat's `/` list.
  "agent:commands",
  // The agent's tools, for a plan's check before start (38.26).
  "agent:tools",
  ...THREAD_CALLS,
  ...KEPT_CALLS,
  ...PLUGIN_CALLS,
  ...TRACKER_CALLS,
  ...FOLDER_CALLS,
] as const satisfies readonly Channel[];

/** Everything a page may ask Connect by the Mac app's names. */
export const SPACE_CALLS = [
  ...HOST_SPACE_CALLS,
  "folder:choose",
  "folder:new",
] as const satisfies readonly Channel[];
export type SpaceCall = (typeof SPACE_CALLS)[number];
