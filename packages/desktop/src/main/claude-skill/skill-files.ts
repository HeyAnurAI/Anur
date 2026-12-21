/**
 * The `/anur` skill Anur installs into the person's Claude Code (6.1), as
 * files under `~/.claude/skills/anur/`. Anur keeps the installed copy equal
 * to this one (6.3): a changed or corrupted file is rewritten on launch.
 * Its text is the Claude Code plugin's skill, so both say the same.
 */
import SKILL from "../../../../../plugins/anur/skills/anur/SKILL.md?raw";

/** Each file, by its path under the skill's folder. */
export const SKILL_FILES: Readonly<Record<string, string>> = { "SKILL.md": SKILL };
