# Spaces, homes and `.anur/`

Three different things share one folder name. Mixing them up is how a parent folder once became a git repo over its own child repos, so read this before changing how folders open, what's committed, or what a plugin acts on.

## The three

| Thing        | What marks it                                                                | What it is                                                                                                                                    | Committed                                   |
| ------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **Space**    | `.anur/space.json` at its root                                               | The folder a window works in. It gathers every `.anur/` inside it, its repos' too. Its plugins and Git act on it alone. One per window.       | **Never.** Each Mac chooses its own spaces. |
| **Home**     | A folder inside a space with `.anur/` or `.git`; the space's root is one too | Where a doc's threads, decisions, section IDs and history are kept: the nearest home above the doc (18.15). A repo's home goes with the repo. | Yes, with its repo                          |
| **`.anur/`** | The folder itself                                                            | What Anur keeps beside a home's docs: the files listed below.                                                                                 | Yes, but the per-Mac files below            |

**Having a `.anur/` doesn't make a folder a space.** Every repo has one, for its decisions, and a repo can be a space on one Mac and a part of `~/workspace` on another. Only `space.json` says "space". Code must never treat "has `.anur/`" as "is a space".

`space.json` stays on each Mac because the same repo is shared: committed, a teammate who cloned it into their own `~/workspace` space would get a space inside a space. A test fails if it's ever committed (`spaces.test.ts`).

## Opening a folder

- **It is a space**: it opens.
- **It's inside a space**: Anur asks first (Harshit, 2026-12-02): "“Launch” is in the “anur-product” space. Open just “Launch”, or all of “anur-product”?", with Open Just “Launch”, Open All of “anur-product”, and Cancel.
  - On its own, the space around it stops being one (only its marker goes, as when a parent takes a space over) and Launch opens as a space. Not while that space is open in a window, which comes forward with "Close “anur-product” first", or held by another copy of Anur: two windows never work on the same docs.
  - As part of the space, that space opens and the page says once "Launch is part of the anur-product space, opened there".
  - Reopening windows at launch never asks: a folder that is now inside a space opens that space.
- **Anything else** becomes a space (`space.json` written). A space inside it stops being one, with no question asked: only its marker goes. Its `.anur/` stays as it is: its threads and decisions are read by the new space as part of it, its plugin settings sit unused while it's part of the bigger space, and opening it on its own again makes it a space again with everything it had.
- **No space sits inside another.**

## Removing a space (2026-12-10)

- **Hovering a space shows an ×**, on "Open a space" and in the space switcher. It takes the space off Anur's list of spaces (`recent-folders.json`, which Open Recent and the Dock read too) at once, with no question (Harshit: nothing is deleted, so nothing to warn about). The folder, its `space.json` and `.anur/` stay: opening it again brings it back as it was.
- **A space open in a window has no ×**, and `spaces:forget` refuses one: close its window first.

The engineering workspace (`~/workspace`, many repos) is one space; its code repos are homes and parts on its system map, not spaces.

## What's in `.anur/`

| Path                                        | What                                                                                                                                                                                                 | Committed                                               |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `format.json`                               | The folder's format number                                                                                                                                                                           | Yes                                                     |
| `.ignore`                                   | `*`, so searches skip `.anur/`                                                                                                                                                                       | Yes                                                     |
| `.gitignore`                                | The per-Mac files below; a `*` line keeps all of `.anur/` out of git (Settings), decisions still committed                                                                                           | Yes                                                     |
| `.gitattributes`                            | Marks `.anur/` as generated, so GitHub folds it away in PR diffs; has git keep both sides' lines of its logs (`*.jsonl merge=union`)                                                                 | Yes                                                     |
| `home-id`                                   | The home's own ID, so doc IDs are the same on every clone                                                                                                                                            | Yes                                                     |
| `decisions/<person>.jsonl`                  | Decisions and kept findings, one file per person                                                                                                                                                     | Yes, always                                             |
| `personal/<person>.jsonl`                   | A person's own: rules for how their agent works here (`concerns: "work"`) and what their private chats kept; read only for them (see [`what-counts-as-a-decision.md`](what-counts-as-a-decision.md)) | **No**                                                  |
| `people/<device>.json`                      | Who uses each device: handle and name                                                                                                                                                                | Yes                                                     |
| `people/added/<device>.json`                | People added by name, and the icon and name someone gave a person; a name changes only what shows, never the key owner lists store                                                                   | Yes                                                     |
| `plugins/enabled.json`, `plugins/<id>.json` | Which plugins are on, and each one's settings                                                                                                                                                        | Yes, unless that plugin's settings are kept on this Mac |
| `docs/<doc-id>/…`                           | Knowledge: threads, inputs, previews, section IDs, history                                                                                                                                           | Yes, unless a public repo's owner chose not to (18.13)  |
| `docs/<doc-id>/layout/`                     | **Looks only**: where boxes were moved on the map (`.offsets.json`), pen strokes on it (`.ink.json`), how wide a table's columns were dragged (`.tables.json`)                                       | As the row above                                        |
| `snapshots/`                                | Files and pages a thread read, by hash                                                                                                                                                               | Yes                                                     |
| `system/review.jsonl`, `tasks/`             | The system map's reviews and task reports                                                                                                                                                            | Yes                                                     |
| `space.json`                                | This folder is a space on this Mac                                                                                                                                                                   | **No**                                                  |
| `open/<device>.json`                        | When this Mac opened and quit the folder                                                                                                                                                             | **No**                                                  |
| `system/last-read.json`                     | The system map as this Mac last read it                                                                                                                                                              | **No**                                                  |

The per-Mac files are `DEVICE_ONLY` in `packages/core/src/anur-folder/layout.ts`, written into each `.anur/.gitignore`.

## Knowledge, looks, team: the kinds stay apart (2026-12-10)

`.anur/` is everything Anur keeps beside a home's docs, not only context and decisions. So that it stays readable as it grows, every path in it has a kind (`ANUR_KINDS` in `packages/core/src/anur-folder/layout.ts`):

| Kind             | What                                                                                                                                                                              | Where                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Knowledge**    | What was said, read, proposed and decided, and the IDs and history those hang on. What an agent's context is built from.                                                          | `decisions/`, `snapshots/`, `docs/<doc-id>/` but for `layout/`, `system/`, `tasks/` |
| **Looks**        | How a doc is shown: where a box was moved, what was drawn on the map, how wide a column is. Never read for context. Delete it and the doc, its chats and its decisions are whole. | `docs/<doc-id>/layout/`, and nowhere else                                           |
| **Team**         | Who the people are and how the folder is set up.                                                                                                                                  | `people/`, `plugins/`, `settings/`                                                  |
| **This Mac's**   | Never committed.                                                                                                                                                                  | `open/`, `space.json`, `system/last-read.json`, `personal/`                         |
| **Housekeeping** | What makes `.anur/` a well-behaved folder.                                                                                                                                        | `format.json`, `.gitignore`, `.ignore`, `.gitattributes`, `home-id`                 |

- **A new look goes in `layout/`**, as `<device>.<what>.json`, each device writing its own file and the newest entry winning when read. A new path without a kind fails the typecheck, and `layout.test.ts` fails when a look sits outside `layout/` or anything else is put in it.
- **Looks are committed with the rest.** One switch, Settings → Commit Anur's data with git, takes all of `.anur/` or none but its decisions; there is no second one for looks (Harshit, 2026-12-10: one toggle). What is one Mac's own stays out of git either way.
- **Nobody runs anything for the move.** Box places were in `layout/` already. Pen strokes were in `docs/<doc-id>/ink/`: that place is still read, and a Mac's own file moves the next time it draws or erases on that map. An older Anur reads only the old place, so it doesn't see ink drawn by a newer one until it updates.
- **A look is never in the Markdown.** A Markdown table has no place for a column's width, and a box no place for where it was dragged: both are kept here so the file stays what it says.

## Nobody is asked to merge `.anur/`

Every file that changes often has its writing device in its name, so two people working in one folder never write the same file. Three things broke that in practice (found 2026-12-08, in a shared vault's history), and each is now closed:

- **One Mac, two copies of a folder.** The device's ID is the Mac's, so both copies add lines to the same logs, and git's line merge clashes on two additions at a file's end. The logs only grow, and every reader orders lines by time and counts each once by its ID (`mergeLines`), so the right merge is always both sides' lines: `.anur/.gitattributes` says `*.jsonl merge=union`, git's own merge, which works in any git client. A folder made before that gets the line when Anur next opens it.
- **A device deleting another's files.** The tidy of a gone section's history removed every device's file, while the other device was still adding to its own. It now removes this device's file only (`versions.ts`, `forget`); each device clears its own when its tidy runs.
- **Whatever is left.** The Git plugin settles any conflict inside an `.anur/` folder itself, before it reports anything (`settleAnur` in HeyAnurAI/git-plugin): a log keeps both sides' lines, any other file keeps this Mac's, and a file one side deleted and the other changed is kept. A person is only ever asked about their own docs, never about a path made of IDs.

A new kind of file in `.anur/` follows the same rules: one writer per file, a log if it grows, and nothing that removes or rewrites another device's file.

## What acts on what

- **Plugins, Git included,** act on the space. Their settings live in the space's own `.anur/plugins/`.
- **Git** syncs the space's own repo. It won't make a repo of a space that holds repos (each repo there syncs itself), nor sync a space that sits inside another repo; it says why in its status panel.
- **Threads and decisions** go to the nearest home above a doc, so a repo's go with the repo, whichever space it's opened in.
