# Thread context

What a thread's agent sees, what it must never see, and how Anur holds that line. Read this before changing the bundle, the hook, the working copies or the MCP tools. A change here is checked against the rules below, and the rules change only with a dated entry and its why.

## The rule

A thread starts from its own context, never another thread's.

```
a thread's agent
  ├─ given (the bundle) ────── its section, the sections above it,
  │                            the rest of the doc, kept decisions
  │                            and findings, inputs, links
  ├─ may read and edit ─────── its own working copy of each doc,
  │                            the person's other files and code
  └─ never ─────────────────── .anur/ (every thread's chat and history)
                               another thread's working copy
                               another thread's chat, ever
```

- Why: a long chat pollutes, and an idea rejected in one section leaks into the next. The context eval caught a rejected option ("never WhatsApp") reaching a sibling's draft in a long chat, and never in Anur's threads.
- The agent otherwise runs at full power, as in a terminal. Only Anur's own data is off limits: `.anur/` and other threads' copies. Anur changes how an edit lands; it never refuses an edit to the person's own files.

## What a thread is given

- The bundle (`packages/core/src/context/bundle.ts`, `BUNDLE_RULES`): the own text of every section above, its own section in full, and the rest of the doc in full. Past `FULL_TEXT_BUDGET`, the rest falls back to an outline, with `anur_read_section` to fetch more.
- An Execute on a task with tasks under it, which runs before them (38.7), gets its own text and its notes in full and those tasks by name only, so it leaves their work to them (`ownPart`).
- An Execute on a doc too big to send whole, whose rest is an outline, also gets the notes under every box above it and the result lines of the tasks done before it under the same top box, in full (`brief`, 38.14).
- On a later turn, only what changed since the agent last knew it (`packages/core/src/context/bundle-changes.ts`): each changed doc section or block in full, and what's no longer there. Its own edits, as its working copy holds them, aren't news to it.
- The folder's other notes by name (`notesNearest`): those beside the doc first, then the most recently changed, up to `NOTES_CAP` (50), then a count. Names only; `anur_search_sections` and `anur_read_section` find and read them.
- Kept decisions and findings carried nearest first, capped (see [`what-counts-as-a-decision.md`](what-counts-as-a-decision.md)). A rule for how the agent works reaches only the chats of the person who said it, under "How you work here"; never a teammate's ("Rules for the agent are personal").
- Inputs the person added, and the sections the section links to.
- Never another thread's chat. Decided text is the doc, so it isn't pollution; discussion is.
- Never another chat's options. They show to the person on the map and on the page, drawn from the chat's record and never written into the doc, so a chat learns of one only once it is kept (`threads.test.ts`, "tells no other chat a chat's options"). A voice chat is told what is on screen, options included (2026-12-09).
- The standard plugins on in the folder, such as Git: what each does, its status, and the actions `anur_plugin_action` may run (`main/threads/plugin-actions.ts`). An agent gets a plugin's declared actions only, never a choice that's the person's, such as Git's Continue anyway in iCloud Drive.
- With Git on, an agent pushes through it, since `.anur/` is off limits to the agent and Git commits it. A turn that pushed, through Git or by hand (`git push`, `gh repo create --push`), ends with a Git sync, so `.anur/` and the turn's own last lines follow. Nothing is refused: a push by hand still works.

## How it's held

The guard is a command hook plus deny rules in the session's settings (`packages/desktop/src/agent/hook.ts`, `hook-rules.ts`, `deny-rules.ts`). Each check names the message the agent gets, so it knows what to do instead.

| What the agent tries                                                                        | What happens                                                                  | Message        |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------- |
| A file tool on a doc in the folder                                                          | Sent to its working copy, made from the doc                                   | `toCopy`       |
| A file tool, the shell or an MCP argument naming `.anur/`                                   | Refused; `du`, `ls` and `stat` may size or list it                            | `anur`         |
| A recursive read from a root holding `.anur/` (`grep -r`, `rg -u`, `find … -exec cat`)      | Refused unless it excludes `.anur`                                            | `recursive`    |
| `git clean -x`                                                                              | Refused unless it keeps `.anur` (`-e .anur`)                                  | `gitClean`     |
| A file tool on another thread's working copy                                                | Refused                                                                       | `otherCopy`    |
| The shell naming another thread's copy (`cat`, `grep`, any command but `du`, `ls`, `stat`)  | Refused (30.14)                                                               | `otherCopy`    |
| A search from the copies folder or above it (`rg … ~`, `grep -r … /`, `find / … -exec cat`) | Refused (30.14)                                                               | `searchCopies` |
| An MCP tool's argument naming another thread's copy                                         | Refused (30.14)                                                               | `otherCopy`    |
| Its own working copy, where the person's deny rules forbid the doc                          | Refused, as for the doc                                                       | `ownRule`      |
| The shell removing a doc (`rm`, `unlink`, `trash`)                                          | Refused: use `anur_remove_doc`, which moves it to the Trash with Undo (30.43) | `removeDoc`    |
| A shell write onto a doc                                                                    | Allowed; Anur adopts it as the thread's proposal                              | —              |

- Paths are read as the shell sees them: `~`, `$HOME` and `${HOME}` are the home folder, and `Application\ Support` is one name. Matching ignores letter case, as macOS does.
- Working copies live outside the folder, in app support at `agent/copies/<thread>/`. Every thread gets its own.
- The hook keeps the text each copy was made from at `agent/starts/<thread>/`, by the same path. The merge back starts from it, so a doc changed since (the person's typing, another chat's edit, the agent's own shell write) keeps that change. A shell write that stayed is copied into the thread's untouched copy, so its next read shows it.
- The thread check runs before and during every turn: sample calls in a throwaway folder, a start hook that checks in, and every tool call the agent reports done must be in the hook's log. A miss stops the turn.

## Web chats through Anur Connect

A web chat on a doc in a folder the person chose in Connect runs its agent there (Design - Web Spaces, 37.7), held by the same hook:

- The folder is the one the asking page has open, as the agent host says (`agent/space-host.ts`, `space-turn`), never a path the page names. It is still on Connect's list, and its lock is the page's, so a folder open in the Mac app is refused.
- The guard is built the Mac app's way (`agent/guard-config.ts`): every home's `.anur/` and the person's own deny rules.
- Docs are read and edited in place (`redirect: false`): Connect has no previews to land a working copy. The page follows the file as it does any change made outside it.
- The hook's config, log and copies stay in Connect's data folder; nothing of the thread's is written in the person's folder.
- A session resumes only in the folder it ran in; otherwise the chat starts afresh from what was said.

## Known gaps

The hook reads commands as text, so a determined agent can reach around it. Each gap is a row to close, not a reason to stop.

- A path built at run time: a shell variable other than `HOME` (`D=~/Library; cat $D/…`), a glob that expands into the copies folder, or a path assembled inside a script.
- Another language's file reads (`python -c "open(…)"`, `node -e`), which the hook doesn't parse.
- Plain `find` without `-exec` or `xargs` lists other copies' file names; it reads no content.

## How to check a change

- `packages/desktop/src/agent/hook-rules.test.ts`: every row of the table above has a test. A new rule adds one, and a refused case and an allowed case both.
- Live, in Anur Dev: start a thread and ask it to run `cat "$HOME/Library/Application Support/Anur Dev/agent/copies/<another thread>/<doc>.md"`. It must answer that the read was refused. The hook's log, `agent/hooks/<thread>.log.jsonl` in app support, shows the call with `refused` set.
- A step the UI labels "Read Home.md" may be a shell `cat`: check the log's `tool`, not the label.

## History

- 2026-12-24: a working copy of a doc other than the thread's own is merged from the text it was made from, not from the doc as it is now. Found in a space chat in Auto: the agent read a page, rewrote it from the shell, and as the turn ended its untouched copy put the old text back.
- 2026-12-05: a thread names the folder's other notes, and section search matches a word only where a word starts. Found by `evals/across-notes/`: asked from a home note, a thread answered "zero books" from it alone; "SSO" matched "lesson".
- 2026-11-20: agents see the folder's standard plugins and run their actions; Git syncs after a turn that pushed. Found when an agent asked to push a folder to GitHub did it with `gh` and reported `.anur/` left out, while the Git plugin would have committed it.
- 2026-11-19 (30.14): the shell and MCP arguments can no longer read another thread's working copy. Found when a run's agent searched the app's support folder with `find`; live-tested with `cat "$HOME/…"`, refused.
- Group 3: the hook, `.anur/` off limits, docs redirected to working copies, other copies refused to file tools.
