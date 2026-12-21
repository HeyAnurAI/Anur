/**
 * A chat's name from the message that starts it: its first line with words in it, as plain
 * words. A message is written in Markdown and shown that way (2026-12-13), so its marks
 * (**bold**, `code`, [links](…), a heading's #, a list's -) would read as clutter in a name.
 */
export const CHAT_TITLE_MAX = 140;

export function chatTitle(message: string): string {
  const line =
    message
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l !== "" && !/^(`{3,}|~{3,})/.test(l)) ?? "";
  // A name is short: what it's made from is too, however long the line.
  return line
    .slice(0, 2000)
    .replace(/^(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[\[([^\]|#]*)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, page: string, alias?: string) =>
      (alias ?? page).trim(),
    )
    .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])[*_](\S(?:.*?\S)?)[*_](?![\w*])/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CHAT_TITLE_MAX);
}
