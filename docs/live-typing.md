# Live typing

Teammates with the same doc open see each other's letters and cursors as they are typed, as in Google Docs. Git still carries the doc to everyone who doesn't have it open, and still keeps its history. It is off until the team's link is saved in Settings → General → Live typing; `ANUR_LIVE_URL` names a server for one run, as the one on this Mac.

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

## Who may join

- **The team's key.** The deployed server holds one secret, `LIVE_KEY`, and lets in only a request that carries it. The check runs before a socket opens (`mayJoin` in `packages/live/src/index.ts`), so a stranger never reaches a room. With no key set, only the server on this Mac answers: one put online by mistake lets nobody in.
- **The team's link** is the server's address and the key in one line, `host#key` (`main/live-link.ts`). Each person pastes it once in Settings → General → Live typing. The row shows the server's address and whether the server takes the link (it asks the server's `/check`), never the key. The link is saved with the app's other settings.
- **The page reaches that server and no other.** The page's rules allow secure sockets, because they can't name a server each team sets; main stops any secure socket that isn't to the linked server (`allowsSecureSocket`).
- **A room's name is no key.** It only keeps the repo's and the doc's names from the server.

## Running it

```bash
pnpm --filter @anur/live dev            # the live server, on 127.0.0.1:8792
ANUR_LIVE_URL=127.0.0.1:8792 pnpm dev   # the app, with live typing on
pnpm --filter @anur/live check:server   # the server's rules, against the running server
```

A server on this Mac asks for a key too when `packages/live/.dev.vars` holds `LIVE_KEY=<key>`; `ANUR_LIVE_KEY=<key> pnpm --filter @anur/live check:server` then checks that a Mac without it is refused.

Putting the server online, on a Cloudflare account (the free plan runs it):

```bash
cd packages/live
pnpm exec wrangler login                  # once, in the browser
pnpm run deploy                           # prints the server's address, <name>.<account>.workers.dev (`pnpm deploy` is a different, built-in command)
pnpm exec wrangler secret put LIVE_KEY    # the team's key: 16 or more of A-Z a-z 0-9 _ -, as `openssl rand -hex 24` makes
```

The team's link is then `<address>#<key>`. Send it to teammates as any secret is sent, never in the repo.

To see it on one Mac, `pnpm --filter @anur/desktop package`, then `pnpm --filter @anur/live demo`: it starts the server and opens two copies of Anur Dev, each on its own clone of one small repo, as two teammates' Macs would be. Each copy gets its own profile through `ANUR_PROFILE=<dir>`, which Anur Dev reads and the released app does not.

## Not built yet

- **Each person's own sign-in.** A team shares one key. Taking a person off the team means a new key on the server and a new link for everyone else.
- **The server can read the text.** The design asks for a relay that can't (Design - Sync and Collaboration, phase 3). This server holds the doc's text in memory while it is open.
- **Git while a doc is live.** Every Mac on a doc saves the same text, and the Git plugin waits for a pause, so they commit the same text and git merges it cleanly. Not yet handled: someone quits, or a teammate without the doc open pushes, while others are mid-sentence. Their next sync can then show the conflict bar on lines typed since; "Keep all mine" is the live text. And a change git brings in is folded into the page by each Mac that pulls it: two Macs pulling it within the same second would both add it.
- **The map.** Its edits to the Markdown go through the page's editor, so they are shared; a box's place and marks kept outside the Markdown are not live.
- **The website's map** (`packages/web`) is not on live typing.
