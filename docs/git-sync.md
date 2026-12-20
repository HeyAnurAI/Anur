# Git sync

How the Git plugin (its own repo, HeyAnurAI/git-plugin) keeps a space in step with its GitHub repo, so teammates editing the same maps see each other's work.

## Sync

A sync commits what changed, fetches, merges `origin/<branch>` and pushes. **Pull now** does the same without the push. Both are in the Git panel, beside the repo and when it last synced.

What syncs by itself waits until the person has paused: no changed file written for 20 seconds, so a half-typed name is never committed and a pull never lands in a doc mid-word (Team Mindmap, 2026-12-03: "Make conte" and "New section" were committed mid-typing). Sync now and Pull now go at once.

- **When you pause** (the default since 1.3.0): changes are sent 30 seconds after the pause, and teammates' changes are checked each minute (a `fetch`, then a sync only when the repo is behind). Five minutes was too long for three people on one map.
- **Every 1, 5, 15 or 30 minutes**: as before, each waiting for a pause.
- When Anur opens it pulls, and when it quits it pushes, as set.

## Conflicts

Conflicts inside `.anur/` are never shown: the plugin settles them itself, keeping both sides' lines of a log and never losing a file (`docs/anur-folder.md`, "Nobody is asked to merge `.anur/`"). A conflict left by a merge in a doc shows on the page with its bar, and on the map as a badge on its box (`docs/maps.md`). The Git panel, while one is open, offers **Keep all mine** and **Keep all theirs**, which settle only the conflicting lines of every file (`keepSide`), so the rest of the merge stays, then finish the merge and sync; and **Undo this pull** (`git merge --abort`), which goes back to before that pull, keeps the person's changes and stops syncing by itself until Sync now.

The panel's notice lasts only as long as the clash. While a file still has markers, nothing syncs by itself. While a clash is open the plugin looks for markers every 2 seconds (`settled`), so the last choice shows at once as "Resolved · syncs when you pause", without the Keep all buttons. Once the last marker is gone, kept on the page or settled outside Anur (an agent's `git commit`, another syncer), the timer's next check after the usual pause finishes the merge and syncs; on When you choose, Sync now does.

## One syncer per repo

Obsidian's Git plugin committing the same repo ("vault backup") doubles the merges. When `.obsidian/community-plugins.json` has `obsidian-git`, Anur says so once and the panel keeps a line about it.

## On by itself for a GitHub folder

A folder whose `origin` is on GitHub gets Git turned on when Anur first opens it, as long as nobody has chosen its plugins yet (no `.anur/plugins/enabled.json`). It says so once, with where to turn it off. Once `enabled.json` exists, what it says stands, so turning Git off stays off for everyone who pulls (`plugins.ts`, `startFolder`).

## Merging Markdown by section

Git merges line by line, so two people adding to neighbouring sections clash when their new lines land at the same line of the file, though they touched different sections (Team Mindmap, 2026-12-03: Harshit added `#### Harshit` after `#### Duy` while Duy added children under it).

So the plugin gives every repo it syncs Anur's own merge for Markdown, as git's merge driver (`src/merge.ts`, `driver.ts` in HeyAnurAI/git-plugin):

- It's set in the repo's own git settings, never in its files: `merge.anur.driver` in `.git/config` and `*.md merge=anur` in `.git/info/attributes`. Someone pulling with plain git, Obsidian Git or GitHub's website gets git's own merge.
- Git runs it as `<Anur> <the plugin's file> anur-merge %O %A %B` with `ELECTRON_RUN_AS_NODE=1`. With Anur or the plugin file gone, the command falls back to `git merge-file`, so a merge never fails for it.
- Each version is split at its headings (outside code and front matter). A section is matched across the three by its heading line, or by its path where that heading line appears more than once. Sections only one side changed take that side; new sections from both are kept, each after the section it followed; a section both changed goes through `git merge-file`, so a conflict is left only where two people changed the same lines of the same section. A section one side removed and the other changed is kept, as a conflict.
- It returns to git's own merge for the whole file when it can't be sure: a version it can't split, both sides moving sections differently, or a result whose sections don't land once each under a parent one side gave them.

Checked on 8,850 random two-sided edits of the vault's real docs (adds, edits, deletes, moves): no line either side added was ever lost; where git also merged cleanly, the result was git's own text in all but 10 (two headings added at the same place, kept in the other order); it merged cleanly in 8,503 where git did in 5,135.

## History

- 2026-12-08 (1.3.4): a clash settled on the page or outside Anur clears by itself. The Team Mindmap's "1 to resolve" stayed for 38 minutes after its merge was finished with git, and nothing synced meanwhile: the timer skipped every check while a clash was showing.
- 2026-12-08: conflicts in `.anur/` are settled by Anur, never put to a person. A teammate kept getting conflicts in `.anur/` while working in other folders than everyone else, on files named by IDs, with no way to tell which side to keep; Keep all mine or Keep all theirs would have dropped one side's lines of a log.

- 2026-12-04: Pull now; syncing waits for a pause and runs when you pause by default; Keep all mine, Keep all theirs and Undo this pull in the panel; a note when Obsidian Git also syncs. Harshit's list after the Team Mindmap day.
- 2026-12-04: Markdown merges by section, Harshit's call after three people's edits to the Team Mindmap clashed in sections none of them shared.
- 2026-12-04: Git turns itself on for a GitHub folder whose plugins nobody chose, Harshit's call.
- 2026-12-10: a settled clash says Resolved within 2 seconds; "1 to resolve" had stayed about a minute after Keep both on the map (Harshit).
