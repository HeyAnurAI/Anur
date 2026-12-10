# Threads

How a person moves between threads, and what a thread does on its own. Read this before changing the thread panel (`renderer/src/regions/Think.tsx` and the files beside it it's built from), how a thread starts, or what a Build does. What a thread's agent may read is in `docs/thread-context.md`; this doc is what the person sees. A rule changes only with a dated entry and its why.

## Why threads

One long chat holding many directions pollutes: an idea rejected on one branch leaks into the next (the context eval's "never WhatsApp", `docs/decisions.md`). So a thread is one direction on one section, and it never sees another thread's chat.

```
a section
  ├─ thread: one direction ─── its chat, its options, its edits
  ├─ thread: another ───────── never sees the first one's chat
  └─ Build / Check ─────────── a thread too, started from an action
```

- A follow-up on the same direction stays in the thread: you reply in it.
- A new direction is a new thread, started on purpose. Anur never guesses which a message is, so it never moves a message into another thread.

## The rule: you stay where you are

Nothing but your own click on a thread moves you out of the thread you're in.

| What you do                                            | What happens                                                   |
| ------------------------------------------------------ | -------------------------------------------------------------- |
| Type in the thread                                     | Replies in it                                                  |
| Click another box on the map                           | Selects it; your thread stays open (30.37)                     |
| Move the cursor to another section on the page         | The same: your thread stays open                               |
| ▶ Run on a proposed action                             | The Build runs beside you; the action's title opens it (30.36) |
| New chat, in a section's card (⌘-click its box, or ⌘I) | Selects the section, with its box to type in focused (30.37)   |
| ← in the thread's header (its tooltip names the box)   | The selected box's threads                                     |
| Click a choice, a thread label or a capsule            | Opens that thread: you asked for it                            |

- No toast, banner or caption says where you are or what changed (`docs/ux.md`). The panel simply doesn't move.

## What a thread does on its own

| Rule                                                                                                                                                      | Why                                                                                                    | Where                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| The agent is told each turn whether its edits land at once or wait                                                                                        | In Auto it said "ready for you to use" over an edit already in the doc                                 | `landingNote` in `main/threads/turn-notes.ts` (30.38)                 |
| A turn's edits that landed read as one line per doc                                                                                                       | Five "Used as it landed" lines for one answer read as noise                                            | `layout/landed-notes.ts` (30.38)                                      |
| A page a thread changed is one line: its name, the sections, then Undo or Open                                                                            | A sentence per page repeated what the reply had just said                                              | `ChangeRow` in `regions/OfferRows.tsx`                                |
| An option in a thread offers Use (Use instead once one is used) and Explore this, nothing more                                                            | Add as subsection and Also add squeezed the name into a column and cut Explore off                     | `regions/Think.tsx`                                                   |
| An edit that lands on its own shows no toast; its row's Undo takes it back, keeping typing since                                                          | The toast repeated the row and offered Undo where the row said ⌘Z                                      | `editor/landed-undo.ts`                                               |
| Run all, and Build this section on a section with planned actions, run the plan in order; a failure, a stop or an open pick ends it, a question pauses it | Run all started only the first step; a free Build then did the rest, leaving them planned to run again | `regions/plan-queue.ts`                                               |
| A Build or Check proposes no further actions                                                                                                              | Each Build ended by planning more; three Builds left two new ones                                      | `proposeAction` (30.39)                                               |
| A proposal matching work already planned, running or done isn't added                                                                                     | Builds side by side proposed each other's work                                                         | `main/threads/same-work.ts` (30.39)                                   |
| A page a thread makes goes beside the doc, never into attachments                                                                                         | Attachments hold what people add; a Build put Metrics.md in one                                        | `main/threads/page-home.ts` (30.41)                                   |
| An edit lands once; an agent's copy merges like git, newer text winning a clash                                                                           | A Build's older copy brought back three removed sections, four times over                              | `partsFromCopy` in core, `useAsTheyLand` in `editor/Page.tsx` (30.42) |
| A split or replaced page is removed, to the Trash, with Undo in the thread                                                                                | A split left the old page beside the two new ones                                                      | `anur_remove_doc`, the hook's `removeDoc` (30.43)                     |
| A page made for a section removed while the thread ran isn't kept; Keep it brings it in                                                                   | A Build made notes for pages removed while it ran                                                      | `main/threads/stale-page.ts` (30.43)                                  |

- A thread is listed under every section it proposed work on, so a Build that proposed on another section showed there too. With 30.39 a Build proposes nothing, which closed that.

## How to check a change

- Live, in Anur Dev: open a thread, click three other boxes on the map and type on the page; the thread stays. Run a proposed action from the thread and from the map; you stay. ⌘-click a section, press New chat in its card and type: a new thread on that section. Or, with a thread open, click another section, press ← and type.
- Replay a real session as a person would, recorded, before changing how threads start or move (see "Checking a change in the real app" in `docs/patterns.md`).

## History

- 2026-12-10: Open in Claude, in a chat's ••• menu, opens its Claude Code conversation in the Claude app (`claude://resume?session=<id>`, as Anur My Team's Open Claude). It shows for a Claude Code chat that has run, is greyed while the chat works, so two places never type into one conversation, and greyed when no conversation file is on this Mac ("It ran on another Mac"). Which Mac holds it is read from the file in Claude Code's `projects/` folder, not the device: Anur and Anur Dev are two devices on one Mac. No notice follows the click (`docs/ux.md`): the Claude app coming forward says it. In Claude, Anur's guard (`docs/thread-context.md`) is off, and what is said there doesn't show in Anur's chat.
- 2026-11-24: a section's card no longer opens on hover in the app: it covered the boxes beside it (Duy, dragging on the map). It opens when asked for, with ⌘-click, ⌘I or Description in the box's menu, and New chat is still in it. A new thread on another section is also a click on its box, then ← in the open thread's header, which names that box.
- 2026-11-22: a doc renamed or moved takes its threads with it between turns (`Threads.moved`); mid-turn a thread keeps the old path, where its working copy is. A map made from "What's on your mind?" is renamed to the agent's name for its thread once the first turn ends, so this now happens on most new maps.
- 2026-11-20 (30.43): a thread removes pages it replaced, recoverably, and skips pages for sections removed while it ran.
- 2026-11-20 (30.42): two threads in Auto on one doc no longer multiply sections; clashes merge like git with the newer text winning, so the person is never asked.
- 2026-11-20 (30.38–30.41): the agent says how its edits landed; one landed line per turn; Builds plan no more work and duplicates aren't added; pages never go into attachments. All found in the same replay.
- 2026-11-20 (30.37): picking a box or moving the cursor no longer closes the open thread; Start a new thread in a section's hover card starts one. Found replaying a GTM brainstorm: every box click swapped the panel and the thread you were in vanished.
- 2026-11-20 (30.36): ▶ Run no longer switches the panel to the Build it starts.
