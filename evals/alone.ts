/**
 * An eval's Claude Code session, kept apart from the person's own setup: none of their
 * settings, `CLAUDE.md` files, plugins or MCP servers, only what the eval gives it.
 *
 * Without this the agent has the person's real Anur tools and global decisions. A line a
 * scenario scripts ("don't use WhatsApp anywhere") was recorded with `anur_note_decision`
 * as a real decision for every project, landed in `~/.claude/CLAUDE.md`, and reached the
 * eval's other sessions from outside their bundles (2026-12-09).
 *
 *   conn.agent.request(acp.methods.agent.session.new, { cwd, mcpServers, ...alone() })
 */
export const alone = (options: Record<string, unknown> = {}) => ({
  _meta: { claudeCode: { options: { ...options, settingSources: [], strictMcpConfig: true } } },
});
