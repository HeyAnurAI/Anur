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
