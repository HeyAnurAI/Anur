/**
 * The chat voice mode is talking in, while it is on: for what follows that chat's
 * work without being part of the session, as the page going to the section its
 * agent is changing (editor/Page.tsx). Null with voice mode off, or before the
 * session's first line has made its chat.
 */
let chat: string | null = null;

export const voiceChat = (): string | null => chat;

export function setVoiceChat(thread: string | null): void {
  chat = thread;
}

/**
 * The ideas and tasks voice mode's chat has just put on the map, by box id, under whichever box
 * they're for (2026-12-12): the camera goes to them, as it goes to a box a turn acts on. `seen`
 * holds every idea seen before, and takes these.
 */
export function newFromVoiceChat(
  ideas: readonly { id: string; thread: string }[],
  chat: string | null,
  seen: Set<string>,
): string[] {
  const fresh = chat ? ideas.filter((i) => i.thread === chat && !seen.has(i.id)) : [];
  for (const i of ideas) seen.add(i.id);
  return fresh.map((i) => i.id);
}
