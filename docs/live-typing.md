# Live typing

Teammates with the same doc open see each other's letters and cursors as they are typed, as in Google Docs. Git still carries the doc to everyone who doesn't have it open, and still keeps its history. This is the first version: it runs against a live server on this Mac and is off unless `ANUR_LIVE_URL` is set.

## How it fits with the file and with git

- **Markdown files stay the truth.** The live server keeps a doc in memory only while someone has it open. Each Mac's editor still saves its own file (`autosave.ts`), and the Git plugin still commits and pushes it (`docs/git-sync.md`).
- **A room per doc.** Teammates meet on a doc when their folders are the same git repo, on the same branch, with the doc at the same place in it (`main/folder/live-room.ts`). The room's name is a hash of those three, so the server never sees the repo's or the doc's name. A doc git doesn't share has no room.
- **A teammate's typing is a change made outside this Mac**: tagged `outside.live`, kept off the undo stack, and saved by this Mac's autosave like any other change. ⌘Z only takes back this person's own typing.
- **The shared text is Yjs** (`editor/live/`): `binding.ts` writes what is typed here into it and reads teammates' changes out of it; `cursors.ts` draws their cursors, in the brand's four colours, worked out from each person's name.

## Joining without doubling the text

Two copies of one doc that were each filled from a file would add up when they met, and the doc would show twice. Three rules, held by the server (`packages/live/src/index.ts`) and the page (`editor/live/session.ts`), prevent that:

- **One Mac fills an empty room.** A page asks the server; the first is told to fill the room from its file, the rest wait and take the room's text.
- **A room everyone left is emptied.** The next person starts it from their file, never from text an hour old.
- **A page from an earlier room is refused.** A Mac that was away while the room was started again joins as new.

A page that joins a room already in use is brought level with it first (`join.ts`). The room's text and the page are merged as a change made outside Anur is (`mergeOutside`), from the text they both grew from: the doc as git last shared it (`git show @{upstream}:doc`), or, after a refusal, the page as it was when its line dropped. Changes on different lines are both kept. Where both changed the same lines the room's are taken and this Mac's are set aside in the journal, with the same bar a clash with an outside change shows. A doc that was never pushed has nothing to merge from, so its page stays off live typing and looks again every ten seconds.

A dropped line needs none of this: the page keeps its shared text, goes on taking typing, and the two merge when the line is back.

## Running it

```bash
pnpm --filter @anur/live dev            # the live server, on 127.0.0.1:8792
ANUR_LIVE_URL=127.0.0.1:8792 pnpm dev   # the app, with live typing on
pnpm --filter @anur/live check:server   # the server's three rules, against the running server
```

To see it on one Mac, `pnpm --filter @anur/desktop package`, then `pnpm --filter @anur/live demo`: it starts the server and opens two copies of Anur Dev, each on its own clone of one small repo, as two teammates' Macs would be. Each copy gets its own profile through `ANUR_PROFILE=<dir>`, which Anur Dev reads and the released app does not.

## Not built yet

- **Who may join.** The server lets in anyone who knows a room's name. It must check the person's sign-in before it runs anywhere but this Mac, so there is no deploy script.
- **The server can read the text.** The design asks for a relay that can't (Design - Sync and Collaboration, phase 3). This server holds the doc's text in memory while it is open.
- **Git while a doc is live.** Every Mac on a doc saves the same text, and the Git plugin waits for a pause, so they commit the same text and git merges it cleanly. Not yet handled: someone quits, or a teammate without the doc open pushes, while others are mid-sentence. Their next sync can then show the conflict bar on lines typed since; "Keep all mine" is the live text. And a change git brings in is folded into the page by each Mac that pulls it: two Macs pulling it within the same second would both add it.
- **The map.** Its edits to the Markdown go through the page's editor, so they are shared; a box's place and marks kept outside the Markdown are not live.
- **The website's map** (`packages/web`) is not on live typing.
