import type { Channel } from "./ipc-contract.ts";

/**
 * The Mac app's requests Anur Connect answers for the web map (Design - Web
 * Spaces), by their own names: its agent host answers these, and its own
 * picker answers `folder:choose`. No Node here: the page imports it.
 */
export const HOST_SPACE_CALLS = [
  "folder:current",
  "doc:open",
  "doc:shown",
  "doc:kept",
  "doc:save",
  "spaces:list",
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
] as const satisfies readonly Channel[];

/** Everything a page may ask Connect by the Mac app's names. */
export const SPACE_CALLS = [
  ...HOST_SPACE_CALLS,
  "folder:choose",
  "folder:new",
] as const satisfies readonly Channel[];
export type SpaceCall = (typeof SPACE_CALLS)[number];
