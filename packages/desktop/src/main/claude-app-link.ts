/**
 * The link that opens a chat's session in the Claude Code app: a Code session in the
 * chat's folder, its prompt box holding `/resume <session>` for the person to send.
 * The app has no link that resumes a session by itself (claude://code/new takes only
 * a folder and a prompt).
 */
export function claudeAppLink(folder: string, session: string | null): string {
  const q = new URLSearchParams({ folder });
  if (session) q.set("q", `/resume ${session}`);
  return `claude://code/new?${q.toString().replace(/\+/g, "%20")}`;
}
