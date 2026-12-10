# Patterns

How things are done in this codebase. Follow these unless a change says why not; when a pattern changes, change it here in the same PR.

## A new IPC channel

1. Add it to `ipcContract` in `packages/desktop/src/shared/ipc-contract.ts`, with a zod schema for the request (`.strict()`, bounded strings) and the response.
2. Add its handler to the `handlers` table in `src/main/index.ts`; the table is typed against the contract, so a missing handler fails the typecheck. Use the window's own folder, `folders.current(webContentsId)`, and refuse a doc path that isn't in `folder.docs`.
3. Call it from the page with `anur.call("name", request)`.
4. Something main pushes is an event: add it to `ipcEvents`, send it with `send(win, "name", payload)`, and listen with `anur.on("name", fn)`, which returns its own unsubscribe.

Branded core types (IDs) arrive unbranded over IPC: parse them back with the core schema, such as `PreviewPart.array().parse(parts)`, rather than casting.

## Changing the doc from code

- Every transaction that changes the doc must carry a `userEvent` from the allowed kinds in `src/renderer/src/editor/editor-filter.ts`: `input…`, `delete…`, `undo`, `redo`, `move…`, `outside`, `apply…`, `restore…`. Anything else is dropped, on purpose.
- Pick a tag that says what happened: `input.resize`, `input.image`, `apply`, `apply.undo`, `input.restore`.
- `input.paste` and `input.drop` go through the paste guard, which reshapes multi-line text. Text Anur writes itself, such as an image embed, takes its own `input.…` tag instead.
- Replacing a section's text (apply, undo, restore) goes through `changeWithin` in `outside.ts`, which dispatches only the span that differs. Replacing the whole section rebuilds every line and the page flashes.
- A change made outside Anur is tagged `outside` and kept off the undo stack (`Transaction.addToHistory.of(false)`), so ⌘Z never undoes someone else's change.
- A doc has one undo history, the page's (`editor/map-history.ts`). The map's edits to the Markdown are in it as they land; a change the map makes outside the Markdown (a mark, a box's place) goes in with `changeMap`, as an effect the history knows how to reverse, never as an `anur.call` of its own. Several edits that are one action (a multi-delete, a drag that reorders and moves) run inside `asOneStep`, and ⌘Z takes them back together. Undo and redo use `undoStep` and `redoStep`, never CodeMirror's `undo` and `redo`, or a grouped step comes back half. `map-history.test.ts` fails if `MapView` saves a mark or a place itself. Folding is a view, not a change: it stays out of undo. How someone has a map arranged (branches folded, choice chips opened) is theirs, never the team's: it goes through `useMapViewSet` (`layout/map-view-state.ts`), kept per doc on that Mac or browser, never in the doc. Something new on the map that opens or shuts adds its name there. A box made only to type into, such as a command alone on a new line, is taken back with `undoStep` when it's used, never deleted: deleted, the first ⌘Z after it brings back an empty box (the app eval's `line-commands`).
- What a chat did with an edit goes in that edit's history step as `chatDid(act)`: an option used (`asOneStep` around its text and the act), a proposed edit applied, an agent's edit that landed by itself, an option added on the web map. The first doing is the chat's own; when ⌘Z or ⇧⌘Z reaches the step, `anur:chat-step` says it was undone or done again, and the thread follows (`editor/chat-undo.ts`; `thread:unuse-option` writes an `option-unused` line). The chat's own Undo button stays a new edit that ⌘Z can take back.

## Widgets on the page

- Block widgets, and decorations that replace whole lines, must come from editor state (`EditorView.decorations.compute`, or a `StateField`), never from a `ViewPlugin`.
- A widget that needs the disk asks main. Import the bridge dynamically inside the widget (`import("../../bridge.ts")`), so the module still loads in tests.
- The page's own path is the `pagePath` facet.
- A section is a heading, or past the sixth level a bullet (`isBullet`). Never write a section's text or a section under it by its ranges alone: a bullet's must be set in behind its mark. Use core's `sections/bullets.ts` (`sectionBody`, `bulletBodyEdit`, `bulletInsertEdit`, `bulletEnd`), as `map-edits.ts` and `section-range.ts` do.
- Find a section by its heading path, with a tree built from the page's text and the doc's **real** file name. A doc with text before its first heading names its title section after the file.
- Return `true` from `ignoreEvent` and handle the widget's own mouse events, calling `preventDefault` on `mousedown` so the editor doesn't move the cursor under it.

## The agent layer

```
renderer  Think.tsx ──IPC──▶ main  threads/threads.ts   one per folder
                                   threads/hub.ts       routes host messages
                                        │ postMessage
                                   agent/host.ts         utilityProcess, ACP client
                                        │ ACP (stdio)
                                   ACP adapter ─▶ claude  the person's own install
                                        │ runs, per tool call
                                   out/main/hook.js      agent/hook-rules.ts decides
                                        │ starts, per session
                                   out/main/mcp-server.js ──socket──▶ main threads/anur-socket.ts
```

- The host, hook, MCP server and Claude Code's ACP adapter are each their own build entry in `electron.vite.config.ts`, so `out/main` (and the packaged app) carries them. They run with Electron as Node (`ELECTRON_RUN_AS_NODE=1`).
- The hook's decisions are pure (`hook-rules.ts`, `deny-rules.ts`) and tested without an agent. `hook.ts` only reads stdin, logs and answers.
- A new agent that runs threads needs three things: an adapter in `agent/adapters.ts` (its launch and its guard), its sample calls in the thread check (`self-test.ts`), and an install in `main/agents/installs.ts` that puts the `anur` skill and Anur's MCP server into its own config when switched on, and takes them out when off. The install is keyed by `ThreadAgent`, so listing an agent "available" in `shared/agents.ts` without one doesn't build. Never lean on another agent's config: Grok read Claude Code's `/anur`, which went when Claude Code was switched off (2026-12-08).
- Thread lines, previews and history use core's formats and `JsonlWriter`. One writer per file per process; a second `open` of the same file throws.
- A tool the agent gets on both the Mac (`agent/tool-list.ts`) and the web (`helper/src/protocol.ts`) takes its inputs, limits, argument reading and answer from `core/src/runs/agent-tools.ts`; only its name and its wording about where things land differ by host. A new shared tool goes there and into `SHARED_TOOLS`; `web/src/agent-tools-parity.test.ts` holds both hosts, and the arguments Anur's prompts name, to it.
- **A thread's context is the same on the Mac and the web** (2026-12-08). What counts as an input (`captureCall`), the inputs list and read wording, and what a rebuilt session is told it used (`usedText`) live in `core/src/threads/`; the Mac (`threads.ts`) and the web (`web/src/carried.ts`) only store and send them. `web/src/context-parity.test.ts` runs the same tool calls through both and expects the same result: change context on one host and it fails until the other matches.
- ACP methods that are only in the SDK's unstable table (such as `auth/status`) are called by name.
- Each live session is a Claude Code process holding hundreds of MB. One idle 15 minutes closes, even under the limit of 8, and resumes on its thread's next message (`sessionsToClose` in `agent/host.ts`; `ANUR_SESSION_IDLE_MS` changes the spell).
- The adapter can end a session without telling the host, as when its Claude Code process dies while the session sits unused (the spare for the next thread sits longest). The next prompt is then answered "Resource not found" (ACP's -32002). The host drops the session and sends the same message again: resumed if Claude Code saved the session, and if not, main rebuilds the thread in a new one, as for any lost session (`prompt` in `agent/host.ts`). A thread never shows that answer.

## The run pipeline

What happens when a box runs (Execute, Fact-check, /plan, /deeper, a chat) is one pipeline in `core/src/runs/pipeline/`, the same on the Mac and on the web:

```
a box's run ─▶ Context ─▶ Policy ─▶ Agent ─▶ Check ─▶ Next
               start.ts   policy.ts  host     check.ts  next.ts
```

- **Context** (`runStart`): what the run is asked, shown as and called. **Policy** (`policy.decide`): what the agent may do without asking; today the mode decides. **Agent**: the person's own Claude Code, run by the host. **Check** (`readRunReport`, `runState`): the run's report, read, and its box's state from the facts the host gathers. **Next** (`next.after`, `next.goesOn`): the box's status after the run, and whether a plan's next task runs after it (Execute on a box runs its ◌ tasks in turn; the host's `layout/task-run.ts` picks which). A plan's later task gets what the ones before it made through Context's `earlier`.
- A host gathers its own facts and says where things land; it never does a stage's work. A change to how runs behave goes into its stage, not into `threads.ts` or `session.ts`.
- **A tool call shows as it's written.** The patched adapter streams the half-written input of Write, Bash and every `mcp__anur__` tool; `DRAFTED` in `agent/draft-write.ts` names the calls shown early and the list in their input that grows (`change_map` → `changes`, `offer_options` → `options`), and `draftCall` gives each finished item. The host sends them as `draft-call`, Connect passes them to the page as `draft`; the Mac (`threads.ts`) and the web (`session.ts`) show them unsaved till the call lands, an option keeping its id so a pick made early holds. A new command that offers options or changes the map gets this for free; a new tool shown early adds a `DRAFTED` entry and its own case on both sides (2026-12-07).
- **Delete on the map is one rule**, `deleteAct` in `renderer/src/layout/map-delete.ts`, with each kind's part in the `delete` column of `KINDS` (`map-kinds.ts`), for the Delete key and the menu's Delete, Mac and web alike. Solid boxes are the doc and go with all under them; a pale suggestion is dropped and gone (no chip); a proposed edit is set aside, as its Drop does; a chat's label closes the chat. Delete acts on what shows as picked, never a box picked before it; Keep, Drop or Delete on a suggestion picks the next one. Every one comes back with ⌘Z; only the chat's bin deletes for good. A kept option stays kept when its box is deleted (no more `addedInDoc`, #414): ⌘Z on the Keep is how it goes back. Tests in `map-delete.test.ts` (2026-12-07).
- **A box stops spinning when its result lands**, not when the agent's turn ends: the options /plan or /deeper offered, a Check's report, an Execute's reported outcome. The agent's closing reply after that takes 2 to 9 seconds and streams into the chat on its own. One rule decides it for the Mac and the web map, `workingOnMap` in `renderer/src/layout/working.ts`, tested in `working.test.ts`; never spin the map on `thread.busy` again (2026-12-06).
- Four things hold it there. Core exports a stage only through `runs/pipeline/index.ts`, and lint stops core's other files importing a stage's own file. `web/src/run-pipeline-parity.test.ts` runs the same runs through both hosts and expects the same box. `runs/pipeline/pipeline.test.ts` holds each stage to its contract and the prompts to a size budget. And when a rule moves from a prompt into code, its wording goes on that test's `ENFORCED_IN_CODE`, so no prompt asks for it again.

## Reading a freeze in the log

- `[slow]` lines in `main.log` are for after launch. `slow call` is a window's call to main taking 2 s or more. `main held up` is main's own timer running a second or more late. A click that took half a second or more to show is logged with how long it waited before its code could start.
- A slow click is only logged once the window draws again, so `window hasn't drawn for 3 s; its code still runs` is logged as the stall happens, and `window drew again after N s` when it ends. A window behind others has its timers slowed by Chromium, so the watcher starts its clock again then rather than calling it a stall.
- Each stall or slow click is followed by the window's state: focused, visible, which display and its refresh rate, which window is in front, and the GPU process's CPU.
- Clicks that start promptly but take seconds to show, with no `window held up` line, mean the page's code is fine and its drawing is stuck. Look at the `memory:` line beside them: swap nearly full on an 8 GB Mac was the cause once (PR 386).
- `, page hidden` on a slow click means Chromium thought the window was hidden then, so it drew nothing. Check whether macOS agreed: `/usr/bin/log show --start "<time>" --end "<time>" --style compact --predicate 'subsystem == "com.apple.FuseBoard"'` lists each window going `hidden`, `occluded` or `visible`. On 2026-11-22 and 2026-11-24 macOS had the window visible through the freeze; Chromium had missed its change back to visible, and drew again only at macOS's next change. Switching off Chromium's own occlusion guess (`MacWebContentsOcclusion`, 0.1.64) didn't help. Windows now have `backgroundThrottling: false` (`main/index.ts`), so their page never goes hidden. A window really behind others keeps its timers running; Anur has no constant animation, so that costs little.
- Menus and dialogs (`PERSON_PACED` in `main/session-watch.ts`) stay open as long as the person leaves them, so they're never logged as slow.
- Calls that only read small `.anur` files (`people:list`, `thread:list`) taking seconds, with no `main held up`, in a folder iCloud syncs (`~/Documents` and `~/Desktop` count when "Desktop & Documents" is on): main's file threads were waiting on iCloud downloads. Check with `/usr/bin/log show --start "<time>" --end "<time>" --style compact --predicate '(process == "fileproviderd" OR process == "bird") AND eventMessage CONTAINS[c] "materializ"' | grep -c "why:materialization"`; `itemChangedRemotely` in those lines means another device rewrote the files. Reads that will wait on a download go a few at a time (`vault/anur-copy.ts`), so the rest keep moving (2026-11-22: hundreds at once held every thread for 9 s).

## Checking a change in the real app

Unit tests aren't enough for anything on screen or anything an agent does. Run the built app in check mode; it quits by itself:

```bash
cd packages/desktop && pnpm build
ANUR_SCREENSHOT=/tmp/shot.png ANUR_OPEN_FOLDER=/path/to/folder ANUR_SCREENSHOT_CLICK="Plan" \
  ANUR_SCREENSHOT_PROBE='new Promise((d) => setTimeout(() => d(document.title), 1000))' \
  pnpm exec electron . | grep '^probe'
```

| Switch                                              | Does                                                                                                                                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANUR_SCREENSHOT=<png>`                             | Check mode: a throwaway profile, the first window saved as a screenshot, then quit                                                                                                                                        |
| `ANUR_OPEN_FOLDER=<path>`                           | Opens that folder                                                                                                                                                                                                         |
| `ANUR_SCREENSHOT_CLICK="A,B"`                       | Clicks buttons by their text or aria-label, in order; `right:A` right-clicks A, for its menu                                                                                                                              |
| `ANUR_SCREENSHOT_PROBE=<js>`                        | Evaluates an expression (it may return a promise) in the page and prints `probe: <json>`                                                                                                                                  |
| `ANUR_SCREENSHOT_SAY=<message>`                     | Sends a message in the chat, waits for the reply to finish (`ANUR_SCREENSHOT_SAY_MS` at most, 180 s unless set) and prints `said: {"reply", "why"}`; `why` says what went wrong. Uses the real agent, so it spends tokens |
| `ANUR_SCREENSHOT_TYPE`, `_LINE`, `_KEYS`            | Types into the page at a line, then presses keys                                                                                                                                                                          |
| `ANUR_SCREENSHOT_MENU=<id>`                         | Clicks a menu-bar item by its id                                                                                                                                                                                          |
| `ANUR_SCREENSHOT_POPUP="a,b"`                       | Answers the page's next right-click menus with these item ids, in order, as if picked (a tab's `pin`, a group's `rename`)                                                                                                 |
| `ANUR_SCREENSHOT_COPY=1`                            | Copies the page's selection                                                                                                                                                                                               |
| `ANUR_SCREENSHOT_PALETTE=1`, `_DRAG=1` or `=narrow` | Opens the palette, or drags the dividers                                                                                                                                                                                  |
| `ANUR_CHECK_PROFILE=<dir>`                          | Shares one profile across runs, to test what is remembered, such as resuming a thread                                                                                                                                     |
| `ANUR_CHECK_HOME=<dir>`                             | Stands in for the home folder, to fake an iCloud path                                                                                                                                                                     |
| `ANUR_CHECK_ASK=1`                                  | `ANUR_OPEN_FOLDER` inside a space asks first, as a person's open does                                                                                                                                                     |
| `ANUR_THEME=light` or `dark`                        | Overrides the system theme                                                                                                                                                                                                |
| `ANUR_LINEAR_FAKE=1` or `={"CHK-7":"done"}`         | The Linear plugin answers from memory, with those issues already in it; check mode only                                                                                                                                   |
| `ANUR_CLAUDE=<path>`                                | Uses that `claude` instead of the one on the login shell's PATH                                                                                                                                                           |
| `CLAUDE_CONFIG_DIR=<empty dir>`                     | Makes Claude Code look signed out, to see the sign-in view                                                                                                                                                                |

- In a probe, `window.anurView` is the page's `EditorView` and `window.anur` is the bridge.
- A probe that sends a thread a message spends real tokens on the person's account: keep the prompt tiny ("Reply with OK only").
- Run checks on a copy of a real folder, never on the person's own, and never click a sign-in, which opens their browser.
- A downloaded plugin in a check run: the live feed has only what was published, and a feed built here can't be signed without the plugin key. Put the plugin into a profile as an install leaves it (`<profile>/plugins/<id>/<version>.mjs`, built with rolldown as `scripts/plugins.mjs` does, and its feed entry in `<profile>/plugins/installed.json`), list it in the folder's `.anur/plugins/enabled.json`, and run with `ANUR_CHECK_PROFILE=<profile>`.

## Tests

- `core` is pure and tested directly; most logic belongs there.
- The thread service is tested with a fake hub that records what would go to the agent and plays the agent's replies (`main/threads/threads.test.ts`).
- Programs the agent runs (the hook, the MCP server) are tested by spawning them as they run: Node runs the `.ts` file directly.
- The main loop is tested end to end without the window (`main/threads/end-to-end.test.ts`): the real agent host, hook and thread service, with `agent/testing/fake-agent.ts` standing in for Claude Code. The fake speaks ACP and runs the session's hooks as Claude Code does, so the thread check, working copies and previews all run for real in CI.
- Anur Connect's helper is tested as the Swift binary itself (`packages/helper/src/server.test.ts`), so only on a Mac: CI is Linux and skips the file. Run `pnpm test` on a Mac before merging a change to the helper. The test stands in for `claude` and for the login shell, so it doesn't wait on the person's own dotfiles, and after each test it stops every fake `claude` by its path, since killing the helper leaves its agents running.
- The context eval runs on demand, never in CI, since it spends the person's tokens: `pnpm eval:context [runs] [modes]`, modes from `one-chat`, `outline`, `full` and `fetch`. Results land in `evals/context/results/`, not committed.
- The app eval drives the built app as a person would, with the real agent, on a fresh copy of a launch-plan doc: options and Use, a landed edit and its Undo, a decision and ⌘Z from the map, parts to add or skip, a plan run by Run all and by Build this section, nothing on the map covering anything else, Think's pickers, history and orphaned threads, and what a thread on one node is given and uses (`context-scenarios.ts`: its section and the sections around it, decisions on it and on the doc, an attached file, an input, a linked section; never another section's decision, an unlinked doc, or another thread's chat). `map-scenarios.ts` asks as a person would, never naming Anur's tools, and checks the agent brainstorms and acts on the map: choices to explore, a constraint kept, a rethink, actions that chain, wait on a pick, check a section against its notes and research from a sheet, with the page changing only when something is used or done. `pnpm --filter @anur/desktop build && pnpm eval:app [scenario,…]`; it spends the person's tokens, so on demand only. Each check says what should hold; `known` marks an open issue, reported but not counted. Results land in `evals/app/results/`, with screenshots and the folder as left beside them, not committed. Add a scenario to `evals/app/scenarios.ts` for each bug found by clicking through the app. The agent runs with the person's own connectors, so a scenario's asks keep its work in the folder ("as a note in this folder, not in Gmail or any other service"): an early run left real Gmail drafts.
- No eval's results are committed (`evals/.gitignore`): they pile up, a run broken by the eval itself reads as a real failure later, and they hold whatever the agent wrote. A PR's "How it was checked" says what its run showed; a decision that rests on a run cites the numbers, or links the file at the commit that had it.
- An eval makes its temp folders with `tempDir` (`evals/temp.ts`), which removes them when the run ends, however it ends; `ANUR_EVAL_KEEP=1` keeps them to look inside. The app eval keeps its last 10 runs' results.
- Code the eval imports runs under Node's own TypeScript support, which can't strip constructor parameter properties: write such classes with plain fields.
- For hand-written algorithms, add a test over many random inputs (see the diff test in `core/src/text/diff.test.ts`).
- Anything that needs real layout (the editor's line positions, a widget's size) goes in a `*.browser.test.ts`, run in headless Chromium by `pnpm test:browser` (`packages/desktop/vitest.browser.config.ts`). Local only, not in CI; the release runs it. First time: `npx playwright install --only-shell chromium`.

## Usage events

How the Mac app and the web map count what people do. The backend is HiAnur/AnurService (Cognito guest identity pool, `POST /events`, the `UsageEvents` table in aws-anur).

- `packages/services` is the layer, PiTrade-style: each service has its own `model.ts`, `request.ts` and `response.ts` beside its service file, and services return structured results instead of throwing.
  - `aws/`: Cognito guest credentials (kept per install, refreshed before expiry) and SigV4 signing.
  - `guest/`: the guest API, `sendEvents`.
  - `analytics/`: `events.ts`, the list of events and their props, and `analytics.ts`, the queue that batches them (30 s or 25 events, kept while offline).
- Add an event: name and props in `analytics/events.ts` (and `USAGE_EVENT_NAMES`), then fire it. Props are labels, counts and yes/no only: never doc text, section or file names, paths or what a person typed.
- Fire it from the page with `track()` from `renderer/src/usage.ts`, which goes through `usage:track`: main sends it on the Mac, the web's bridge from the browser. The shared map counts once for both. On the Mac, IPC calls and events main pushes are also read in `main/usage-events.ts`, so a call that already exists needs no `track()`.
- Anur Dev and localhost send `channel: "dev"`; the released app and hosted map send `release`. Reports read `release` only. Check runs send none unless `ANUR_CHECK_USAGE=1`.
- On by default, with a switch: Settings → General → Share usage data on the Mac (`shareUsage` in app settings; off by default in Anur Dev, kept as `shareUsageDev`, so dev builds send few metrics: Harshit, 2026-12-06), Share Usage Data in the web map's ⋯ menu (`anur.shareUsage` in localStorage; off by default on localhost, the web map's `dev`). Off, nothing is queued, and what was queued is dropped. Bug reports are sent either way. The web map's CSP names the two AWS hosts; change it with `aws/config.ts`.

## Signing in to the map on the web

- `packages/web/src/sign-in.ts` runs first in `main.tsx`: back from Google with `?code=` it checks the state, trades the code (PKCE) at the pool's `/oauth2/token`, keeps the tokens in localStorage (`anur.sign-in`) and clears the address; signed in already, it renews the tokens a minute before they expire; otherwise `SignIn.tsx` shows one button. The pool's sign-in host is in the page's CSP `connect-src`.
- Signed in, the map's usage events and bug reports are signed with the person's own identity-pool credentials (`createAwsService`'s `signedIn`), so AnurService puts their `sub` on each event; a token Cognito refuses falls back to guest credentials.
- The pool and its `web` client are in HiAnur/AnurService (`AuthStack`); a new address the page is served from needs adding to the client's callbacks there.

## The map's waitlist

Who gets Anur: approval emails the app's downloads and a link into the map on the web. The backend is HeyAnurAI/AnurService (`lambda/waitlist`, `api.heyanur.ai/unauthenticated`, admin.heyanur.ai), a different one from usage events.

- `packages/services/src/waitlist`: `join` and `checkLink`, unsigned calls that return structured results instead of throwing. The web map's CSP names `api.heyanur.ai`, and that API allows the map's origin: change them with `waitlist/config.ts`.
- Off for now (2026-11-24): `main.tsx` runs the gate only in a build with `VITE_WAITLIST=on`; otherwise the map opens for anyone.
- `packages/web/src/gate.ts` runs before anything else in `main.tsx`, when on: it reads `#invite=<token>` from the address, keeps it in localStorage (`anur.invite`), and asks the server on every load. `Waitlist.tsx` is what everyone else sees.
- A change to the gate is tried against the real backend code on this Mac: see "Who gets in" in `packages/web/README.md`.

## Actions

Everything the app can be told to do is one entry in `ACTIONS` (`layout/actions.ts`), so that talking to the map can do what the hand does (Harshit, 2026-12-08). An entry has an ID (`box.status`), a name, what it acts on (the app, or boxes on the open map), the values or free words it takes, the ways people ask for it, and whether it changes only what is shown or the doc.

- The part of the app that owns an action says how it runs, with `provideActions`, through the same handler its button or key calls: the map in `MapView.tsx`, the app's own (theme, canvas, view, panel) in `layout/app-actions.ts`, on the Mac and the web. A new button or key gets an entry and a handler in the same change.
- What a told line means is worked out by readers tried in turn, the first that can tell (`layout/intent.ts`, `READERS`): the exact ways of asking, on this computer and at once (`layout/action-match.ts`: whole-line patterns with `{box}`, `{value}` and `{text}`); what was learned before. Every reader in the list answers at once, so a line that is a chat starts with no wait. Every reader has one shape (`IntentReader`: a name, `read`, and `learn` if it remembers), so a reader is changed, added or taken out in that one list and nothing else knows. A line no reader takes is a chat, as before.
- The person's own agent is a reader too (`agentReader`), but out of the list since 2026-12-09: asked before every short chat, it held each one back a second or two (8 s once, on a busy Mac), and a question such as "who are our rivals here" was at times run as an action with no chat. A wording nobody listed is now a chat, and the chat's agent can run the action (`anur_run_action`). What follows is how that reader works, for when it is put to use again. It reads a line from the actions' own one-line descriptions (`does`), not from listed words, so any wording works and a new action is known the day it is added. It is asked on a session kept open for it, with no tools (`askKept` in `main/threads/threads.ts`, over `intent:ask`), and only for a short line; a long one is a chat and starts at once. Its answer is taken only if the action exists, the value is one it takes, and the boxes are on the map (`readAnswer`).
- Each agent reads lines with the model named for it in `shared/intent-models.ts`, a word found in one of the agent's own model names, or its default: Claude Code uses Sonnet. An agent is given a model there only once `evals/intent` has been run on it.
- What the agent made of a wording is kept on this computer (`learnedReader`), with the box it named taken out: the next time the same words are said, of any box, they are read at once. A name the person gave is never kept. With the agent out of the list nothing teaches it; what a computer learned before still reads.
- `evals/intent` is the test: 150 lines in words nobody listed, what each must do, and lines that must stay chats, with every result file. On it (2026-12-08): the bundled meaning model alone, 51 of 115 right; Qwen 0.5B and FunctionGemma 270M as downloaded, unusable; Claude Code on Haiku 105, on Sonnet 112 with no chat run as an action. A reader is changed only with a run of it.
- The chat box sends once (`regions/Composer.tsx`): Enter empties it at once and a second Enter does nothing until the first send is answered; words that weren't sent come back. Found 2026-12-09: four Enters during a slow send made four chats.
- Which box is meant: the picked ones ("this", "it"), a name on the open map (the whole name, then its start, then its words), what is under a box, or tasks by a mark ("the blocked ones"). Two that fit as well are marked on the map and asked about, never guessed.
- Several in one line ("mark the run sheet done and make it blue") are one step for ⌘Z; "it" in a later one is the box of the one before.
- Nothing is deleted on a typed line: "delete pricing" picks the box and says to press Delete.
- The door is `told(line)` (`layout/action-told.ts`): the chat's ask box calls it before starting a chat, and `anur:tell` is the same door for a line from elsewhere (a voice transcript later). What it came to is said in the map's note.
- `layout/action-match.test.ts` holds the table of what people say and what it must do, and lines that must stay chats. A new way of asking is added there first.

- A chat's agent sees the whole map, so what it proposes goes where it belongs, not only under the chat's own box: `anur_propose_action` takes `section`, the heading the task is for, and the task is kept in a chat of its own on that section (`chatOn` in `main/threads/threads.ts`), so it shows under that box and is kept as any task is. A reply that names another box than the chat's is read as a told line first (`toldElsewhere`). Found 2026-12-08: "plan items for waitlist email", said in a chat on the title, hung its tasks off the title.

- A chat's agent runs the app's actions with `anur_run_action` (`agent/tool-list.ts`, its description built from `ACTIONS`): main asks the folder's window (`actions:run`), the page finds the boxes by their headings and runs the action as a told line's is, and answers (`actions:done`).

Not built yet: forgetting a wording that was learned wrong, and the test that fails when a button has no entry.

## Voice

Voice mode is talking to the map. One button at the map's bottom right starts it; while it is on, a bar at the map's foot says which of three things is happening (`regions/VoiceBar.tsx`, the session in `layout/voice-session.ts`): it hears you, your words shown as you say them; it is working, on a box it names and rings; or it is speaking, the reply shown word by word. The side panel closes as voice mode starts. What is said goes through the same door as a typed line (`toldWhat`).

- The microphone stays open for the whole session, so nothing is pressed twice. A turn ends at a pause (`PAUSE_MS`, 0.8 s without sound after speech), or when the words heard stop changing for 1.3 s, which holds in a room that is never quiet; the room's own hum is learned as it goes, and the microphone doesn't turn itself up. An "um" alone is not a turn; "yes" is, as it may answer what was just asked.
- Two models hear (`main/voice`): the words as they come, for the captions, in under a tenth of a second, by macOS's own speech model on macOS 26 and later (`hear-apple.ts`, through `anur-hear`, built from `apple-hear.swift` into the Mac app and beside Connect's host), and by Moonshine base elsewhere (Windows, older macOS), which a Mac hearing with Apple's never downloads (`preferApple`); and Whisper small the turn that is acted on (`hear-whisper.ts`, 0.7 s), started the moment the sound drops so most of it is done by the pause's end. Until Whisper is fetched, Moonshine hears turns too. Chosen on forty lines one founder recorded (2026-12-09): about 2 in 39 wrong for Whisper small, 4 for Distil-Whisper small, 7 for Whisper base, 9 for Moonshine base, which missed short commands most ("zoom in" as "Zo") and heard nothing for a bare "yes". The Mac's older dictation (`SFSpeechRecognizer`) refuses unless Dictation is turned on in System Settings; its newer SpeechTranscriber was tried on the same forty (2026-12-10): 70 ms a line like Moonshine, about as right as Whisper small (each missed three or four, different ones: Apple "Light mood", Whisper "I met" for "I meant"), and needs neither Siri nor a download; so it took the captions, and Whisper keeps the turn.
- Only what is about the app or the whole map runs at once (zoom, the whole map, collapse, dark mode, the canvas): `appWide` in `voice-session.ts`. Anything about a box goes to the session's chat, whose agent has the conversation and acts with `anur_run_action`; so "fold it" after "tell me more about pricing" folds Pricing, and nothing outside the chat has to know what "it" is.
- One session is one chat, on the doc itself and not on a section, a fresh one each time voice mode starts. Every line is in it: a question as a message, a command that ran at once as a note (`thread:note`, which makes the chat if this is its first line).
- A box's name misheard is put right from the map before the line is used (`namesFixed`): "weightless to humail" is Waitlist email. Only names of eight letters or more, starting alike, by their letters or their consonants.
- The reply is said a sentence at a time while the agent is still writing it, two sentences at most, the rest left in the chat; a step of the agent's shows as a working word ("Reading", "Checking", never "Thinking"), and "Checking" is said once if nothing has come in two seconds.
- Talking over a reply stops it by its words, not its loudness (with real speakers, nothing short of shouting was louder than the reply coming back): while a reply is said and the microphone has sound in it, what it holds is heard by Whisper, and two words of the person's own stop it, not the reply's and not "okay"; "stop", "wait" or "no" alone do too.
- From the phone app's voice mode (the private repo `HeyAnurAI/Anur`, `AnurPhone/Voice`): the working word, the reply said as it is written, the two tests for an interruption, and the microphone kept warm. Not from it: there a turn ended after a fixed three seconds; here it ends at a pause (Harshit, 2026-12-08).
- Moonshine says nothing when given quiet at either end, so sound is cut to its spoken stretch before it is heard (`spoken` in `hear-moonshine.ts`).

- Two parts, each behind one shape (`main/voice/parts.ts`): `HearingPart` (sound in, words out) and `SpeakingPart` (words in, sound out). Which model is each is said once, in `main/index.ts`: Moonshine base hears (`hear-moonshine.ts`, on the ONNX runtime the app already has), Phonon 31M speaks (`speak-phonon.ts`, through its makers' `ptts`). A model is changed by writing another part; `Voice`, the IPC and the page don't change. Both shapes are streams (`soFar`, `piece`): a part that can't stream yet gives everything at the end through the same calls.
- Nothing ships in the installer: the parts fetch their files into the app's own folder a few seconds after launch (`fetchBehind`), about 150 MB in all, from the addresses in `voice-files.ts`; the runner is checked against its makers' SHA-256. The button isn't shown until both models that hear and the voice are here: a greyed-out one only raised the question of why, and a first turn heard by the weaker model was the worst first impression (2026-12-09).
- A spoken line that isn't an action is asked of the agent with the voice ask ahead of it (`voiceAsk` in `shared/voice-ask.ts`), which the chat doesn't show: answer in a sentence or two of plain words, do only what was asked. That style part is Settings → Voice → How it answers, which a person may rewrite (kept on the Mac or in the browser, sent with each spoken line); the rules voice relies on (words before the action, the closing Done, `box.pick`, the task filters) stay fixed after it. It runs at the lowest effort the agent offers. Muted, the reply is shown in the bar and not said.
- Measured 2026-12-08 on an M4: Moonshine base heard 100 spoken test lines with 4.2% of words wrong (tiny, 6.0%), about 90 ms a line in the app; Phonon made a sentence in about 300 ms (Kokoro took about 4 s for ten seconds of speech).

- Voice mode is a beta, off until switched on in Settings → Voice (`AppSettings.voice`). On fetches its files (`Voice.setOn`), with a bar that reads how much is on disk against `VOICE_BYTES`; off ends a fetch under way and removes the folder. The map's voice button shows only when it is on and all of it is here.
- Who answers is picked there too (`layout/voice-picks.ts`, kept on this computer): the agent, its model and its thinking level, each with its recommended choice marked (Claude Code, the model of `INTENT_MODEL`, the lowest level). Nothing picked is the recommended. The picks ride on the voice chat's first message (`thread:start`, or `thread:send` with `agent` and `options` for a chat a spoken command began); a voice chat's model and level are not remembered as the agent's last (`byVoice` in threads.ts).
- With voice mode switched on, `anur_run_action` loads with the prompt (`ANUR_VOICE` to the tool program, about 340 tokens); switched off, it waits behind tool search as before. It can't be for voice chats alone: a session is opened ahead, before its chat is known, and swapping that session when voice starts made the first answer slower (5.4 s against 3.8 s, 2026-12-09).
- Ideas the agent offered and nobody kept are on the map, not in the doc, so a voice chat is told them with each message (`voiceMessage`, `seen`) and actions can name them (`Seen.offered`): `box.pick`, `box.keep`, `box.delete` (drops it) and `box.deeper` (its Explore). Any other action on one says to keep it first.
- A run an action starts (`box.execute`, `box.plan`, `box.deeper`, `box.check`: `adds` on the action) is a chat of its own, so the one asking doesn't wait and another can be asked for. What the person adds about how ("only as a draft") goes in the call's `text` and reaches the run as the note typed after a command does.
- "Execute <a task>" is always a run, decided in code (`layout/task-told.ts`, a reader before the agent, for typed and spoken lines): asked the same thing twice, a chat's agent once started a run and once did the work itself. A task is a box with a status, or one with tasks under it; anything else is the chat agent's to do or delegate. The reader takes only a task named at the start ("run me through launch day" is not it) and what follows as the run's note.
- Several tasks asked for together, or one right after another (`EXECUTE_TOGETHER_MS`), run in order through the task run (`task-run.ts`), only those still to do.
- Runs report back in voice mode (`layout/voice-runs.ts`): the map works out each run's state from its chat, says in a quiet moment when one ends ("X is done", "X needs you", how many wait behind it), and gives the voice chat a line a run, only when it changes. Approving or answering a run by voice is not built: a misheard yes costs too much.
- "Me" is the person whose device this is (`people:list` marks `me`; `layout/person-said.ts`): `box.owner` and `filter.owner` take it.
- A turn that is only what hearing makes up from faint noise ("Thank you.", "Okay.": `madeUp`) counts when the captions heard words too, and never stops a reply: found with real speakers, where echo cancelling leaves a murmur.
- Whether sound is a person's voice is Silero VAD's to say (2 MB, `main/voice/speech.ts`), not loudness's: a turn begins with a voice, sound that is nobody's doesn't keep one going, and sound with no voice in it is never given to hearing. Its answers come late while words are heard, so they are kept by when the sound was captured (`voice-heard.ts`) and the pause itself is still timed by loudness. Until its file is here, loudness decides as before.
- A request understood wrong can be stopped: a button on the bar while Anur works or speaks, beside the microphone and not in its place, and "stop" or "never mind" said while it works, the only words listened for then (`cancel`, `workTick`). The agent's turn ends; what it already changed stays and is undone as any change is. With nothing heard, the bar is a line to type on: a typed line is acted on and answered as a spoken one, and while there is text in it the microphone starts no turn.
- The voice bar shows three lines of words at most, the latest heard or the line being said, so a long turn doesn't grow it over the map. The map's note wraps instead of running off both sides, and sits above the bar while that is up (CSS anchor, so the note comes after the bar in the page).
- Voice speed is measured, not guessed: each turn logs where its time went (`[voice] turn …`, `voice-timing.ts`), from the last word to the first sound. What it showed, 2026-12-09: the agent's two rounds (step, then words) were most of it, so the voice chat is asked to say what it is doing before the step, those words are said when the step starts, and its closing "Done." is not said. The recognisers are loaded when voice mode starts, the next sentence's sound is made while one is said, captions stop once the sound has dropped, and "zoom in" or "undo that" are not taken as mid-thought. While voice mode answers, the map's note is not shown: the bar says it.
- The map's note is for what didn't happen and why (a refused edit, an action that couldn't run, a tracker that failed). An action that ran says nothing there: the map shows it (`ok` on `anur:action-said`).
- The voice bar has the microphone's own switch, and the microphone is let go of after five minutes with nothing said (`IDLE_OFF_MS`); Anur still says what it has to.
- What is said to the session itself is read in code, whole lines only (`layout/voice-local.ts`): "say that again", "never mind" and "stop", "stop listening", "goodbye". The way out is never a question for an agent.
- Talking over a reply: Anur's voice is turned down as soon as the microphone has sound (`duck`), only the last few seconds are heard for the check (`OVER_TAIL_S`), and a reply stopped for what turned out to be nothing has its rest said after all (`cut`, `RESUME_MS`). Soft chimes mark a turn heard and the microphone going off and on; none when muted.
- A delete that takes three or more boxes with it is refused the first time and done when asked again within half a minute (`BIG_DELETE`): confirmation scaled to what is lost.
- `box.delete` removes what is named; "undo" (`map.undo`) brings it back. It used to pick the box and say to press Delete, which by voice was no answer (2026-12-09).
- The voice is picked in Settings → Voice (`shared/voices.ts`: Phonon's English voices by their own names, a word or two on each). Picking one plays it; it is kept (on this computer, `voice-pref.ts`) once it has spoken, so a voice whose file couldn't be fetched is never the choice. The page names the voice in each `voice:speak`; the speaking part takes it as an optional last argument.
- Mac and Windows: the models that hear run on the ONNX runtime both builds carry, and Phonon's runner is fetched for the system it is on (`PTTS_BUILDS`: Apple silicon, Intel Mac, 64-bit Windows). Windows was written without a Windows machine to try it on (2026-12-09). Not on the web map: its page has no main process to hear or speak in, so the button isn't shown there.
- Where the camera goes for a question is the agent's to say: it picks the box its answer is about (`box.pick`) and runs the task filters when asked which tasks are pending, blocked or someone's (the voice ask's fixed rules). Guessing from a word in the line went to the Tasks box for "what tasks are pending".
- A line that stops mid-thought ("tell me more about") is waited on 1.8 s longer; one word that ends no sentence ("to") is a scrap, not a turn; and words of the person's own heard as a reply ends are kept as the start of their turn.

Not built yet: a known command run before the pause, and these files on Anur's own hosting. Tried only with recordings fed in as the microphone, never with a person at real speakers: talking over a reply above all.

## Focus

The map's camera goes to boxes when asked: a module of its own, apart from voice, which is its first caller (`layout/map-focus.ts` for where and how, `layout/map-camera.ts` for asking, the flight in `MapView.tsx`). A list, a search or an agent at work asks the same way: `camera().focus(ids)`.

- It moves only when it has to. Boxes already in sight and readable (at 75% or more, clear of the window's edges) are left where they are and only ringed; `go` moves regardless, as when the person says "go to pricing".
- A box is shown with what sits directly under it, in the window's middle, as far in as leaves room around it: between 75% and 135%.
- A move is a flight of a third of a second nearby and up to 0.9 s across the map, easing out a little in the middle of a long one; a jump under reduced motion.
- The person's hand wins: a pan or a zoom of their own stops a flight, and the camera follows nothing until something new is asked for (`resume`, which voice calls as each turn ends).
- "Zoom in" and "zoom out" are an action (`map.zoom`), a step of 1.3 times from where the map is, and again when said again; "show the whole map" is Fit. Typed, spoken or run by an agent.
- In voice mode the camera goes to the box a turn acts on, and to the box an agent's action touched.

This is the one move the map makes that the person's own hand didn't: `docs/maps.md` holds that the map moves only when the person moves it, and a focus is a move they asked for in words.

## Styles

- `renderer/src/app.css` only imports, in order: `brand/tokens.css`, `layers.css`, then one file per area in `renderer/src/styles/` (base, frame, files, page, settings, chat, system, map, map-marks, start, map-present, connect, map-hand). The Mac app and the web map both load it. Each file's first comment says what it holds.
- A new rule goes in its area's file, next to that component's other rules. Two rules of equal weight: the later one wins, so a rule that changes another area's look (a mark recolouring a box, the first question restyling the map) goes in the later file and says what it beats. A rule shared by two areas goes in the earlier file.
- Moving rules between files can change what wins. After a move, check computed styles before and after in the built app (`ANUR_SCREENSHOT_PROBE`), not just by eye: the split into these files (2026-12-07) was checked that way, state by state.

## Gotchas found the hard way

- Enter in a numbered list is `insertNewlineContinueNumbering` (`editor/list-numbering.ts`), not Markdown's own command: it also renumbers a later list that picks up where this one ended (a paragraph splits a list in Markdown, so the stock command left those numbers behind and 9 and 10 showed twice). It is one undo step. A later list that starts anywhere else, or at 1, is left alone.
- Up and Down with the cursor scrolled off screen go through `offscreenArrowKeymap` (`editor/offscreen-arrows.ts`), before the default keymap. CodeMirror still draws the cursor's line but not the lines between it and the screen, and its vertical move skips every undrawn line as if it were padding, landing on the last drawn line (Up from item 10 went to item 4). Off screen, the move is one line in the text, past block lines such as images, then scrolls to the cursor; on screen, CodeMirror's own command runs. Checked with CodeMirror view 6.43.15; drop it if a later version fixes `posAtCoords` for undrawn lines.

- macOS's temp folder is a symlink (`/var` → `/private/var`). The hook resolves real paths, so anything compared with what it sees must be real too (`realpathSync`).
- A Unix socket path must stay under about 104 bytes. Anur's lives in a fresh folder in the system temp folder, not in app support.
- Claude Code's own permission check runs before the hook. A call a deny rule stops never reaches the hook, so the hook log isn't a list of every attempt.
- A session's working copies are one of its working folders, so Claude Code applies the person's relative deny rules there too.
- `open Anur.app` on an app that is already running only brings the old copy forward: quit it first to get a new build.
- `pnpm package` packs only `out/**`. Anything the app runs must be a build entry, not a dependency.
- A hover must never change the size of anything above or beside a button: the button moves from under the pointer and the click misses. A choice card's text opened on hover and pushed Use, Add as subsection and Explore this down, so people clicked twice (30.30). Open things on a click, or reserve the room.
- A block widget (an image, a diagram, a preview) must put its vertical space in `padding`, never `margin`: CodeMirror's height map misses the margin below it, so every widget above a line shifts where the editor thinks that line is, and Up and Down land several lines away. A `figure` also carries a browser margin of its own, so set `margin: 0px` (style-mod drops a bare `0`). A widget with a border or background draws it on `::before`, inset by what was the margin. `block-widgets.browser.test.ts` checks every kind.

- A line of text with "-" under it is a heading in Markdown (setext), and the outline reads setext headings, so it becomes a section and a box. Typing "-" or "- " on the line under text puts a blank line in first, so it starts a bullet instead (`editor/bullet-under-text.ts`, in every editor through `markdownEditing`). Found 2026-11-24: Duy typed "- " under his text in a box's card and the text turned into a big heading.
- A window is remembered by its size when it doesn't fill the screen (`getNormalBounds`), so whether it was zoomed or full screen is kept beside it (`filling` in `main/folder/open-windows.ts`) and set again at launch; without it every restart brought a zoomed window back smaller. A remembered size bigger than the screen it opens on (kept from a larger display) is fitted to it (`fitted`); one that fits is left where it was, even partly off the side. Found 2026-12-10.

## Layout checks

`pnpm check:ui` builds the app and opens it on `evals/ui/fixture/`, a real Anur folder with its chats already made (ideas, planned tasks, kept tasks in every status, a check), at a wide and a narrow window. It measures what a CSS or placement change can break elsewhere without a test failing: hover cards whole on the map, Keep · Drop and the `/` list inside the map, Style on the panel's rail and what it shows, a chat's title not squeezed, ideas and tasks told apart, kept tasks' status colours. No agent runs, so it costs nothing and takes a few minutes; it runs on your Mac, not in CI.

- Run it after a change to the styles (`renderer/src/styles/`), the map's or the panel's layout, or anything under `layout/` that places things.
- A layout bug, when fixed, gets a check here in the same PR, measured as a person would see it.
- The fixture is made by running /deeper, /plan and /check on `Launch.md` in Anur Dev; remake it if the folder format changes, with names and home paths replaced.

## Git and PRs

- Never commit to `main`. Work on a branch such as `task/3.12-mcp`, open a PR, wait for CI (`gh pr checks <number> --watch`), and squash-merge it once every check is green (`gh pr merge <number> --squash`). GitHub blocks nothing here (a private repo on the free plan has no branch rules), so it refuses auto-merge and lets a PR merge while CI is running or red: check first.
- Never force-push. If a branch falls behind after another PR squash-merges, merge `origin/main` into it.
- Every PR description fills `.github/pull_request_template.md`: "## What changes, and why", "## Release note" and "## How it was checked". The release note is one line for people using Anur, as the app's What's new shows it, or "none". The release script gathers these into the GitHub release, the update feed and What's new, and lists PRs that have none. CI fails a PR whose description lacks a section or a release note (`scripts/pr-description.mjs`); fix the description and re-run the check.
- The pre-commit hook formats, lints and type-checks; `pnpm check` runs what CI runs.
- Write as if this repo were public (it's private as of 2026-11-25): no personal names, emails or private notes in code, comments, docs or PR text.
- `docs/what-anur-reads.md` lists every technology the engineering plugin reads, with Read, Partly or Not yet. A PR that adds, changes or removes a detector, build file, route or call pattern updates it in the same PR, so a miss can be told apart as a bug or a new technology.
