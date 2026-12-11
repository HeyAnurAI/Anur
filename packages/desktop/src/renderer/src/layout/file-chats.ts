/**
 * Whose chats the panel lists. On the whole folder's doc, a file with no map (a
 * drawing, a picture, a page, a website's tab) lists only the chats started about
 * it, and the space only its own, those started with no file; a doc lists all its own.
 */
import { FOLDER_DOC } from "@anur/core";

export function chatsOfBox<T extends { about?: string | undefined }>(
  threads: readonly T[],
  docPath: string | null,
  about: string | null,
): readonly T[] {
  if (docPath !== FOLDER_DOC) return threads;
  return threads.filter((t) => (t.about ?? null) === about);
}
