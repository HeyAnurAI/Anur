# Decisions

Engineering decisions made while building Anur, newest first, each with why. The product design lives outside this repo; this file keeps what a session working in the code needs to know without it. When a decision changes, edit its entry and say when.

## Core features can't be turned off (2026-12-12)

- Settings → Core plugins shows every feature with its switch on and greyed: Page and map, Chats, Links as context, Section history, and Go deeper, Plan, Fact-check, Execute (Harshit). They are what Anur is; turned off, a person got a lesser Anur and a chat that refused ("Build and check is off").
- `flagsFrom` reads every feature as on, whatever was saved, so one turned off before comes back; `features:set` keeps them on. The flags and the refusals behind them stay in the code for now, never reached.
- The rows' words were brought up to date at the same time: chats, not threads or Think; `/` on a box, not buttons above it; History in the box's panel.

## Terminal sessions press Execute (2026-12-12)

- A Claude Code session in the person's terminal gets `anur_run_action`, as an in-app chat does: Execute, Plan, Go deeper, Fact-check and the rest, on a box of a doc it names. Before, only the app's own chats had it, and the `/anur` skill told the agent to send the person to the box.
- Why: "Never less able". Asking the agent in the terminal for a run is the same as asking a chat in Anur, and the person asked for it (Harshit).
- The run is the app's own: Anur's front window shows the doc as its map first, then runs the action as the person's click would, in a chat of its own. The agent gets back what was started, not the run's result.
- It needs Anur open; with Anur closed the tool says so, as `anur_open` does.

## Thinking chats keep Claude Code's Agent tool (2026-12-12)

- A thinking chat can start subagents again, as in Claude Code ("Never less able"). #663 (2026-12-07) had taken `Agent` out because research turns seemed slow, with subagent steps on page fetches; but Claude Code's own page fetch hands each page to a small model, and that step reads as a subagent too, with or without `Agent`.
- Measured with `evals/app` speed-research (three pricing pages, one line each, the real agent), two runs each: without `Agent` 36.4 s and 36.4 s, 80.3k and 80.5k tokens; with it 36.5 s and 36.5 s, 81.5k and 84.8k tokens. One run with it did hand the fetches to a subagent, in the same time. So: no slower, about 1–4% more tokens (Harshit, 2026-12-12: the rule wins at that cost).
- `packages/desktop/src/agent/thinking-tools.test.ts` fails if `Agent` leaves the list again; Anur Connect's chats get the same list. The rest of #519's trim (about 15k tokens a prompt) still stands against the same rule, to weigh on its own.

## The page reads as a doc; the editor stays on the Markdown (2026-12-10)

- **Asked: should the page move to a rich text editor (ProseMirror, Tiptap, Lexical)?** Harshit, 2026-12-10, ahead of B2B: the buyer runs product, not code, and must never have to know the page is Markdown. **Not now.** Such an editor keeps its own tree and writes the file back out from it: bullets, padding and escapes are rewritten, anything it has no node for (wiki links, embeds, callouts, bases) is escaped or dropped, and one typed character can change the whole file. Agents' edits, Think's section text and the map's undo all work on text positions. Section IDs are not the blocker they were thought to be: they live in `.anur/`, never in the file, and could ride on a heading's node. What would change the answer is where a team's docs live: hosted by Anur, the file's exact text stops mattering and a rich editor is the natural choice. That is decided with hosting, as one decision.
- **What a rich editor would have fixed is fixed on the editor we have**, five things a product lead would trip on:
  - **A paste keeps its formatting.** The clipboard's HTML from Google Docs, Word, Notion, Slack or a web page goes in as Markdown (`editor/paste/`), through the same paste guard as pasted Markdown. The plain text wins when it is Markdown already (Obsidian, GitHub), when it comes from a code editor, inside code, and with Paste and Match Style. Turndown walks the HTML (`turndown` and `@joplin/turndown-plugin-gfm`, MIT, 40 kB of source before it is minified): its own escaping put a backslash before every `_` and `*`, which the page would show, so text is escaped only where it would read differently.
  - **A table cell never shows its Markdown.** The cell being typed in is a small editor of its own, set up as the page is (`editor/table/cell-editor.ts`): bold stays bold, a link stays a link, ⌘B, ⌘I and ⌘K work, and each change is written into the doc as before. It is made by the press that starts it and removed when the cell is left, so a table of 200 cells has one editor, not 200. Block syntax is off in it: "# " in a cell is those characters.
  - **A row or a column is dragged by its grip** to a new place, a line showing where it lands; Move row up and the like are on the right-click menu. A row moved keeps its line as written, so the file's change is only the order. No table library: a doc-style table with drag was only in paid ones (Tiptap's), and a grid (Tabulator, AG Grid) would have cost the cells' rendering, undo and look to gain the drag.
  - **The + buttons on a table are gone** (Harshit, 2026-12-10): a row or a column is added from the right-click menu, or by Tab or Enter at the table's end.
  - **A column is made wider or narrower by dragging its right edge** (Harshit, 2026-12-10). Every column takes the width it has when the drag starts, so only the dragged one changes and the table grows or shrinks with it, as in a doc editor; 48 px is the least. A double-click on an edge lets the text set the widths again. A Markdown table has no place for a width, and one written into the file (a comment, the dashes of its second row) would be noise to every other reader, so widths are kept beside the doc with its other looks, `docs/<doc>/layout/<device>.tables.json`, shared, the newest on any device winning. A table is known by its header row, the only name the doc gives it: retyping a header, or adding, deleting or moving a column in Anur, takes the widths along in the same undo step; a header changed outside Anur drops them, and two tables with the same headers share them. A resize is a step in the page's history (`mapStep`, kind "widths"), so ⌘Z takes it back. Rows aren't sized by hand: a row is as tall as its text. Only a page sizes tables; Think's section text and a box's card draw them as their text gives.
  - **Nothing shows its Markdown to a cursor that is only passing.** A rule is always the line it draws, the cursor resting after it and typing there going on the next line; a footnote is always its number; math and a hidden comment show their source only to a cursor in them, not to one elsewhere on the line. A diagram's source still shows when it is clicked into, and Source shows everything. A selection passing over something leaves it as drawn too, and the blank lines it covers keep their half height, so selecting never makes the page taller (Priyanka, 2026-12-11); one made inside a source keeps that source open.
  - **A bar over a selection** has bold, italic, struck, a link, three headings and two lists (`editor/format-bar.ts`), each the command its shortcut runs. Before, formatting was shortcuts and the `/` menu only. It waits for the mouse to be let go, stays put under the pointer while a click changes the line under it, and isn't shown over code or in a page without focus. On the page only, and in its tables' cells with the four that fit; not in Think's section text or a box's card yet.

## `.anur/` keeps looks apart from knowledge (2026-12-10)

- **Asked: is it a flaw that box places sit in `.anur/`, which was thought to hold context and decisions only?** Harshit, 2026-12-10. `.anur/` has held looks since the map was built, and that is the right place for them: they must travel with the folder so a teammate sees the same map, the Markdown must stay what the doc says, and agents never read `.anur/`. The flaw was that nothing marked them: `layout/` sat beside `threads/` and `ids/`, ink in a folder of its own, and git took all of it or none.
- **Every path in `.anur/` now has a kind**: knowledge, looks, team, this Mac's, housekeeping (`ANUR_KINDS`; the table is in `docs/anur-folder.md`). A doc's looks all live in `docs/<doc>/layout/` and nothing else does: box places, pen strokes (moved there from `ink/`, the old place still read) and table widths. A path without a kind fails the typecheck; a look anywhere else fails a test.
- **Git takes looks with the rest: one switch, not two** (Harshit, 2026-12-10). A second switch for looks alone was built and taken out the same day; Settings → Commit Anur's data with git stays the one choice, and the public repo card with it.
- Not done: the design note's picture of `.anur/` (AnurObsidian, `Design - Data Model.md`) still shows `layout/<device>.json` and no ink or tables.

## Task trackers are plugins; Linear is the first (2026-12-09)

- **A task tracker is a downloaded plugin behind one contract**, `TaskTracker` in `packages/core/src/plugins/tracker.ts`: connect, create, read status, set status (and `owns`, which says whether an issue's address is its own). Harshit's review of the Linear link (2026-12-09): it was a Core switch hard-coded as `linear`; Jira, Asana and the rest should plug in the same way. A plugin declares `tracker` in its feed entry (its name, its mark, what it calls the place a new issue goes) and returns one from `activate`. Anur draws everything a person sees: the number on the box, its card, the menu items, ⌘L, and the account rows under the plugin in Settings → Plugins. Nothing in core, main or the page names a tracker.
- **Linear is the plugin `plugins/linear`**, on per folder like every feed plugin, no longer a per-Mac Core switch. It needs `apiVersion` 2 (`RUNTIME_API`), which added the tracker, `ctx.secret` and `ctx.openExternal`; an older app doesn't see it in the feed.
- **A box's link is the mark `issue`**, written at the end of its heading as a Markdown link named by the issue's number: `## Logos ✅ [PIC-128](https://linear.app/…)`. Core takes any tracker's link by one rule: the link's text is an issue number that the address also holds, so a Jira link reads the same way and an ordinary link at the end of a heading doesn't. Every device, agent, Obsidian and GitHub see it (Duy, 2026-12-08). The mark was named `linear` until 2026-12-09; old `.anur/` marks files still read.
- **A linked heading's status is its issue's, in the file.** Main (`main/trackers`) reads every doc in the folder for linked headings, asks each tracker for their issues, and writes a status that differs into the heading's own mark: on open, every five minutes, when the window comes forward, and after a sign-in. Before, the page drew the issue's status over the heading without writing it, so agents, Obsidian, GitHub and other devices read the old one (Harshit, 2026-12-09). It still runs only while the app is open; a push from the tracker to a closed app needs a server and is not built. A tracker that can hear changes sooner (a webhook relay) gives `watch(changed)`, optional in the contract, and its word reads the folder again at once; none does yet, so the contract won't need changing when one does.
- **A space has its own team** (Harshit, 2026-12-09; mock: AnurObsidian `engineering/mocks/Mock - Linear Space Team.html`). Picked once in Settings → Plugins, kept in the space's `.anur/plugins/<plugin>.json` (`home`, `homeName`, `homeBy`), committed, so everyone's ⌘L makes issues there. A person with one team gets it on connect; one never replaces a team the space has. Each person signs in as themselves, never with a shared token: Linear then shows who changed what, and its team rules hold. The team decides only where new issues go: every link keeps syncing whichever team its issue is in, as far as the person's own account sees it, so changing the team breaks nothing; the list says how many tasks are linked before you pick. A teammate is told nothing over the map: the issue's card says to connect, or whom to ask for access.
- **The team's people come into the space** when its team is picked (`members`, optional in the contract), added by name as Add person does, never removed or renamed. A name that can't be an owner mark (Linear's name is the email until someone sets one) takes their Linear display name.
- **An owner that can't be read back is never written** (`ownerWritable` in core): `@priyanka@pitrade.com` was written, couldn't be read as an owner, and joined the heading's name, a copy more each time it was picked.
- **Owner, priority, due date and the name follow too, both ways** (Harshit, 2026-12-09). Per field, the sync compares the heading, the issue and what both last agreed on (kept on this Mac, `userData/tracker-sync/`, never in the folder): the side that moved since wins, the tracker when both did; with nothing agreed yet an empty side takes the other's, never the reverse, so a sync can't clear an owner. A heading newly linked to an issue others share says nothing and takes what they agreed (it had wiped an issue's owner, priority and due date in testing). A rename on the map renames the issue, only when one heading links it; a rename in the tracker shows on its card and never renames a heading. One Urgent is One thing. An assignee is matched to the space's people by name, and brought in as one when they aren't there. A page save sends changes within seconds (`Trackers.soon`); Obsidian's and agents' on the next read.
- **A new issue says where its box is** (Harshit, 2026-12-09): core's `issueDescription`, the same for every tracker: the box's path, its own text, its parent's own text as a quote, and an https Anur link back; at most 1,500 characters. The box's branch only, never the doc or its links as an agent's context has them: a tracker is read by a whole team. Written once, at creation; after that it's the tracker's.
- **Tasks under tasks are issues under issues** where the tracker nests them (`parent`, optional in the contract: Linear's sub-issues, Jira's one-level sub-tasks; a tracker without them gets none). A linked box's parent issue is the closest linked task above it in its doc, kept like the name: the map sends it, the tracker's own nesting never moves a box. So the order of creation doesn't matter (a child made first goes under its parent once that has an issue), a box moved on the map moves its issue, and an issue nested by hand in the tracker stays until its box moves. A record kept before parents were is read as nothing agreed, so an update un-nests nothing; a parent the tracker refuses is said once and not tried again until the map changes.
- **Trackers hear changes live** (Harshit, 2026-12-09; AnurService's HooksStack and RealtimeStack). A webhook from the tracker goes through AnurService's `hooks` bus to an AppSync Events channel (`/linear/<workspace>/<team>`); main keeps one socket to it (`main/live/live-events.ts`), signed with the install's guest identity as usage events are, and hands plugins `ctx.subscribe(channel, fn)`, optional so a plugin still runs on an app without it. Linear's `watch` listens on `/linear/<workspace>/*`; a notice reads the folder's issues again. A notice says only which issue changed: the Mac reads it with the person's own sign-in. The 5-minute timer becomes a half-hour backstop only once every team linked in the space has been heard from live (by an issue number's prefix): Linear's webhooks cover public teams, and a private team (Business plan; ours is on Free, so untested) that never sends anything keeps the 5-minute read, so hearing live is never slower than not. A workspace that connected Anur before its Linear app had a webhook (ours, until 2026-12-09) gets one only by connecting again: Disconnect, then Connect Linear. Tried live: a change in Linear reached the heading in the file in about a second.
- **A tracker plugin gives the agent no tools of its own** (Harshit, 2026-12-09). The sync is code: an agent changes a task the Anur way, with `anur_set_mark`, and its status, owner, priority and due date reach the tracker in seconds (a mark an agent writes queues the sync, as a page save does). The one thing marks couldn't do, `anur_set_mark`'s `issue` now does: `new` makes an issue in the space's team from the box (with its description; its parent follows), an issue's address links it, `none` unlinks; a task's only, and the reply names the new issue. No tool per plugin, so the tool list and every turn's tokens stay the same with any tracker on. An agent with the person's own tracker connector may still use it ("never less able"); a link it writes in Anur's form syncs the same way.
- **Link an existing issue**: Link <tracker> issue… in a task's menu searches the space's team by number or title (`search`, optional in the contract).
- **The web map shows a linked task's number and card**, read-only, with Open and Unlink: sign-in and sync stay on the Mac until the server carries them.
- **While an issue is being made** its tag's place shows the tracker's mark and "…", faint, until the number lands; never the run spinner, which means an agent is working.
- **Only a task gets an issue** (Harshit, 2026-12-09): Create issue and ⌘L are on a box with a status, never a plain section or note. A box already linked keeps Open and Unlink whatever it is.
- **One missing issue never stops the rest** (found testing against real Linear, 2026-12-09). Linear's `issue(id:)` can't be null, so one deleted issue in a batch threw the whole answer away and every heading in the space stopped following its issue, while the sync wrote the statuses it had read before. The plugin now reads by a filter on team key and number, which leaves a missing issue out, and the sync writes only what a tracker answered just now.
- **A status set on the map that the tracker refuses is said, not swallowed**: the map shows the tracker's own reason, and the heading goes back to the issue's status. A status that is on its way isn't overwritten by an older answer.
- **The app signs in to Linear itself**, with Linear's OAuth and PKCE, Duy's pick (2026-11-28) over pasting a personal key or asking a thread's agent. No secret ships: with PKCE Linear needs only the app's public ID; the browser comes back to a one-shot server on `127.0.0.1:47391`, which must be the Linear app's registered address as is.
- **The scope stays `read,issues:create`.** Linear's docs describe `issues:create` as "Allows creating and updating issues", and `write` as full write access to the account; the narrower one is asked for. If a real workspace refuses a status change, the refusal now shows on the map, and `write` is one word in `plugins/linear/src/api.ts`.
- **A plugin's secret stays on the Mac**, one per plugin, encrypted with the Keychain through Electron's `safeStorage`, in `plugin-secrets/<id>.bin` beside the app's settings, never in a space or `.anur` (`ctx.secret`). Linear keeps its tokens there; a sign-in from before the move (`linear.bin`) is carried over. Uninstalling a plugin removes its secret. Linear's tokens last 24 hours; the refresh token renews them, one refresh at a time for the Mac, and a refused refresh asks the person to connect again.

## Search by meaning: bge-small, an index per Mac (2026-12-05)

- **Rule:** `anur_search_sections` adds up to five sections close in meaning that its words didn't find, from bge-small-en-v1.5 (q8, 32 MB) run with the ONNX runtime in its own utilityProcess, the meaning process. Each Mac builds its own index from the docs on it, in the app's data (`meaning/`), never in `.anur/` and never synced: it's derived, and two models' vectors don't compare.
- **Why bge-small:** on LongMemEval it found the answer's session in the top five as often as models up to 18 times its size (98% of 40 questions; Granite r2 93%, bge-base 95%); Qwen3-Embedding-0.6B was a little better on 12 but 13 times slower to index and 585 MB. Harshit: ~76 MB more in the app is fine, quality first. Numbers: the vault's LongMemEval page, "Which model".
- **Never slower:** the model never runs in main. A search embeds only its query (about 15 ms on a 375-doc folder) and waits at most a second, else the words answer alone; indexing runs on two threads in the background (about 5 minutes for 375 docs the first time, then only what changes).
- **Never misinformed:** before scoring, a search reads which files changed, and a piece whose text changed is never offered from its old vector; a new piece is found by its words until it's embedded. Hits under 0.55 are left out, and hits are sections to read, never claims: on LongMemEval no cutoff separates the right session from a near one.
- The model's files are fetched at build from a pinned revision and checked by hash (`scripts/meaning-model.mjs`); the runtime ships only its macOS arm64 library.

## A person changing their own decision replaces it (2026-12-05)

- **Rule:** when the agent records a decision with `against` naming one the same person made, and the new one settles, the new one is kept and the old one dropped. Only someone else's decision makes a dispute, where neither holds until a person picks (18.4).
- **Why:** people change their minds ("the price goes up to ₹849; ₹749 is no longer the price"). Held as a dispute, every later thread answered "unsettled: ₹749 or ₹849". On the context benchmark at turn 160, after three such changes, Anur's recall fell to 67% while one long chat kept 100%; with this rule it is 89–100%.
- A change left waiting (under 0.7 sure) is still held as a dispute until the person keeps one: only a settled change replaces.

## What counts as a decision (2026-11-19)

Kept short on purpose: every decision reaches every later thread in its reach, so a weak one costs everyone context.

- **A decision is something a person said should hold**: a choice they stated, or a correction of what the agent assumed or did ("no, three retries, not infinite"). A correction is the strongest kind: it is the agent's assumption overruled.
- **The stages**: what the agent assumed is shown (the task report's "decided on its own"), never carried. When the person confirms it, or corrects it, it becomes a decision; a stated rule or fact is one at once. Picks go to the page. Assumptions aren't captured anywhere yet; that comes with the change report.
- **Why picks stay out**: the page already holds them, so a decision would be a second record that goes stale when the section is edited. Every decision also takes room in every later thread's list, and that list is capped (the carry eval, 18.7). A pick that should bind beyond its section is said so by the person, and that sentence is the decision.
- **Never a decision:**
  - picking an option, or using an edit. Its text goes into the page, and the page is the record. A pick was briefly kept as a decision on 2026-11-19 and taken out the same day;
  - anything the agent assumed, inferred or chose itself;
  - a one-off instruction for this task, or a question answered;
  - a setting of the thing being planned or built, such as a time, day, channel or count ("post at 10am", "send it to #drafts"). The agent writes it into the doc, as an edit the person applies, and the doc is the record (Harshit, 2026-12-11). One hour's chat on a posting plan kept 14 decisions, of which 4 were settings of the job it planned. Asked about each of the 14 three times, Sonnet 5.5 proposed the 4 settings 7 times before this line and none after, and the 5 rules 13 times before and 11 after.
- **Wording**: a statement of at most 7 words, one idea, in no one's voice. "Task lists stay in this doc.", not "Keep task lists in this doc; create nothing in Linear or Gmail." The person's own words go in `quote`, which is the evidence. `decisionWordingProblem` (`packages/core/src/decisions/wording.ts`) refuses more than 8 words, a semicolon, "I/we/you", and a leading "don't". The agent rewords and calls again.
- **Reach**: never wider than the person said. Left out, a decision holds for its doc: a product decision is about the doc, so the FAQ follows a choice made on the reward (2026-11-19). "Section" needs "just this section" in their words. "Folder" needs the folder, the repo or "all our docs" in their words, and "everywhere" needs "always", "everywhere" or "every project". `scopeFromWords` narrows anything else to the doc. Why: "for this launch or later" was once kept for the whole of `~/workspace`, and reached unrelated plans.
- **What every agent in the repo reads**: the team's `CLAUDE.md` (and `AGENTS.md`) lists only what reaches the whole repo: the repo, a folder, everywhere, or a part or call of the system map. One kept on a single doc or section reaches chats on that doc in Anur, and the block ends with a count of those (Harshit, 2026-12-11): a team of ten keeping a dozen a day would otherwise add hundreds of lines a month to every session's context, most about docs it never touches. A person's own blocks (`CLAUDE.local.md`, everywhere) stay whole.
- **One name per person**: a person's file is named by their GitHub login wherever `gh` knows it, not only in a GitHub repo. A file kept earlier under their email hash joins the login's file on their next decision there.
- **A rule for how the agent works is the person's own, not the team's** (Harshit, 2026-12-11). Decisions are about the product, the system and the docs. A rule about the agent itself (its tools and services, where the work happens, how it reports: `concerns: "work"`) is kept for whoever said it, on their Mac, never committed. See "Rules for the agent are personal" below.

## Rules for the agent are personal (2026-12-11)

```
the agent records a decision ─┬─ concerns "subject" ─▶ .anur/decisions/<person>.jsonl  committed: the team's
                              └─ concerns "work" ────▶ .anur/personal/<person>.jsonl   this Mac only
                                                         ├─▶ their own chats: "How you work here"
                                                         └─▶ their CLAUDE.local.md      git-ignored
```

- **Why:** a rule like "run pnpm check before you report" or "keep tasks in Linear" says how one person wants their own agent to work. Committed, it reached every teammate's agent and sat in the team's decision counts beside real decisions about the product. Harshit didn't want capture narrowed to get there: the agent still records them, and code acts on the `concerns` tag it already sets.
- **Where:** `.anur/personal/<person>.jsonl` in the doc's home, the same reach as a decision (section, doc, folder, a part of the system). `personal/` is in `DEVICE_ONLY`, so every `.anur/.gitignore` lists it. One kept for everywhere is unchanged: `~/.anur/decisions/<person>.jsonl` and `~/.claude/CLAUDE.md` are the person's own already.
- **Who gets it:** only the person who said it. The store reads only `personal/<me>.jsonl`, and a chat's own work rule (its thread file is committed, with the chat) carries only into chats on the same person's Macs (`findingsFor`). A teammate's clone never gets the file; a teammate's Anur ignores the chat's line.
- **What shows:** not in Context and history, not in "N decisions", not in the map's counts or a call's list. The chat card it was said in reads "Your rule for your agent", Undo as before. The PR check (24.1) doesn't check a change against it.
- **Terminal agents:** Anur writes the person's rules for a repo into their own `CLAUDE.local.md`, a block of its own (`<!-- anur:personal:… -->`, "How you work here"), which Claude Code reads and git ignores (23.9). The team's `CLAUDE.md` block never lists one. `anur_note_decision` from a terminal has no `concerns` yet, so a rule said there is still kept as the team's.
- **Already committed:** a work rule committed before this stays in its file; nobody's file is rewritten and nobody runs anything. It's read as its person's own (`ownRules`): it reaches their chats and their `CLAUDE.local.md`, and leaves teammates' chats, lists and the team's `CLAUDE.md` block when that is next rebuilt. Kept again (Keep, for the doc), it moves to the person's own file and the committed line gets a "dropped" line.
- **Changing or dropping one:** as a decision: Undo on its chat card, a new decision `against` it in a chat (one's own replaces), `anur_drop_decision` from a terminal. Not listed in Context and history yet.

## A private chat's decisions are private (2026-12-11)

- **Rule:** whatever a private chat keeps, a decision about anything or a finding, goes to the same place as a rule for the agent: `.anur/personal/<person>.jsonl`, on this Mac, never committed. It reaches that person's chats and their `CLAUDE.local.md`, never a teammate's chats, the team's `CLAUDE.md` or git. Harshit: "in a private thread, decisions are private. That's it."
- **Why:** a private chat already lives in this Mac's app data, but its decisions went to the shared `.anur/decisions/` and the team's block, so what was said in private reached the team.
- **Decided when kept, never moved.** A decision stays where it was kept: making the chat public later doesn't commit its decisions, and making a chat private doesn't take back what it already committed. Kept again (Keep, for the doc), a decision in the person's own file stays there.
- Unlike a work rule, one from a private chat is the doc's decision for that person: it shows in their own Context and history and counts.
- **Its lock (2026-12-11).** Wherever it's listed to its person (Context and history, its card in the chat, a call's card on the system map) it carries the private chats' lock, "Private: only you see it"; a team decision carries none. The mark comes from where it's read, never a guess: an entry from the person's own `.anur/personal/` file, or a line of a chat whose lines live in this Mac's app data. A teammate never sees it at all, so never sees the lock. A person's own rule for their agent is kept there too and gets the lock on its card; where such rules are listed is left to the decisions view.

## Decisions from Claude Code, outside Anur's window (2026-11-19)

Decisions don't need Anur's window: any Claude Code session on the person's Mac records them.

```
Add in Anur (once per Mac)
  ├─ /anur skill ─────────▶ ~/.claude/skills/anur/
  └─ Anur's MCP server ───▶ Claude Code's user config
        │
any Claude Code session, any folder
  └─ anur_note_decision ──▶ the Anur app, or, with Anur closed,
        │                     the MCP program itself
        │   same checks as a thread: quote typed by the person,
        │   at most 7 words, scope never wider than said
        ▼
<repo>/.anur/decisions/<person>.jsonl   committed with the code
        │   first decision in a repo also adds:
        ├─ git pre-commit hook ─▶ the block in CLAUDE.md and AGENTS.md, for people without Anur
        └─ CLAUDE.local.md ─────▶ the person's own not-yet-merged decisions
```

- There is no Claude Code hook per repo. Capture is one user-level install, the skill and the MCP server, through `claude mcp add` (`main/claude-skill/install.ts`), and works in every folder.
- Where it lands: the folder open in an Anur window when the session is inside one, the deepest when several hold it, so which window is in front never matters (2026-12-10); there, the repo nearest above the session within that folder, else the folder itself. Outside every open folder (or with Anur closed, or open with no window), the session's own repo, its root as `git rev-parse --show-toplevel` names it (a worktree's or nested checkout's own), or the session's folder outside any repo. Anur open and closed find the repo the same way (`repoRoot` in `main/committed-decisions.ts`), so a session in a repo's subfolder records at the repo's root, scoped to that subfolder (`folder:<sub>`). Recording never makes a `.anur/` in a repo's subfolder: a space that sits in a repo's subfolder hands a decision about no doc to the repo's root, scoped to where the session is. The one exception is a decision named on a doc in such a space, which stays in the space's `.anur/`, as a thread's there does, since only Anur on that space reads it on the doc. A session in the home folder, in no repo, is refused unless the person's words say everywhere: `~/.anur/decisions/` is where decisions kept for everywhere live. A `.anur/decisions/<person>.jsonl` an earlier version wrote into a repo's subfolder joins the repo's file the next time that person records or drops from there, each line re-scoped from the repo's root, unless the subfolder is a space on this Mac (2026-12-10).
- Left unscoped it holds for that repo, or for the part the touched files name (`about`): a system decision. Named on a doc in the folder open in Anur, it's a product decision and holds for that whole doc, a section only when the person says "just this section", as in a thread. It holds everywhere only when the person's words say so. With Anur closed, the folder is the session's repo, so a doc in it can be named.
- `main/claude-skill/terminal.ts` runs `settleRule`, `decisionWordingProblem` and `scopeFromWords`, the same as a thread. The skill text in `skill-files.ts` carries the same "what counts" rule, so a session never records a pick, its own assumption or a one-off.
- With Anur closed, every `/anur` tool still works (P0.5): the MCP program runs the same `terminal.ts` path itself (`main/claude-skill/offline.ts`), loaded only then, on the session's repo found by `git rev-parse --show-toplevel`, read from disk. The reads and writes go through the same `Threads` code as with Anur open (`main/claude-skill/threads-tools.ts`), with this Mac's device ID, so Anur shows a decision as the person's own when it opens. Search by meaning uses this Mac's index, brought up to date first, from where Anur last said its model is (the terminal file); without it the search is by words and says so. Only `anur_open` and `anur_run_action` need Anur.

## The team's decisions reach every agent: `AGENTS.md` as well as `CLAUDE.md` (2026-12-10)

Harshit, 2026-12-10: also write the block to `AGENTS.md`, the file most other agents read.

What each agent reads in a terminal, from its own docs (2026-12-10):

| Agent       | In the repo                                                                           | Everywhere                                                                 |
| ----------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Claude Code | `CLAUDE.md`, `CLAUDE.local.md`; `AGENTS.md` only when neither exists; `@file` imports | `~/.claude/CLAUDE.md`                                                      |
| Kiro        | `AGENTS.md`, `.kiro/steering/*.md`; `CLAUDE.md` not listed                            | `~/.kiro/steering/*.md`                                                    |
| Copilot CLI | `AGENTS.md` and `CLAUDE.md`, both; `.github/copilot-instructions.md`; `@file` imports | `~/.copilot/copilot-instructions.md`                                       |
| OpenCode    | `AGENTS.md`; `CLAUDE.md` only in a folder without one                                 | `~/.config/opencode/AGENTS.md`, else `~/.claude/CLAUDE.md`                 |
| Grok Build  | `AGENTS.md` and `CLAUDE.md`, both; `CLAUDE.local.md` unless git ignores it            | `$GROK_HOME/rules/*.md` (else `~/.grok/rules/`), and `~/.claude/CLAUDE.md` |

- **Where the block goes** (`teamFiles` in `packages/core/src/decisions/claude-md.ts`), so each agent reads it once:
  - In `AGENTS.md` when the repo has one, or when neither file has the person's own text (a new `AGENTS.md`).
  - Never a new `AGENTS.md` beside a `CLAUDE.md` of the person's: OpenCode would stop reading their `CLAUDE.md`. There the block stays in `CLAUDE.md`, which Copilot, Grok and OpenCode read too; only Kiro misses it.
  - `CLAUDE.md` then imports it, Anur's markers around `@AGENTS.md`, unless the person's own `CLAUDE.md` already imports it (as this repo's does), when it gets nothing. When both files have the person's own text and theirs doesn't import, `CLAUDE.md` gets a copy instead, so Claude never starts reading their `AGENTS.md`.
  - Both come from one render, so they can't drift. Copilot and Grok read both files, so they see the block twice where both carry it or Copilot follows the import; nothing worse.
- A file that held only Anur's block goes with the last decision, in the commit too: an empty `CLAUDE.md` would stop Claude Code reading `AGENTS.md`.
- Existing repos move on their next commit through the hook: nothing to run. A `CLAUDE.md` that was only Anur's block becomes the import, and the block moves to `AGENTS.md`.
- **Everywhere**: the same block in each agent's own user file, only where that agent is set up on the Mac: Copilot's `copilot-instructions.md`; OpenCode's `AGENTS.md` only when the person has one, since without it OpenCode reads `~/.claude/CLAUDE.md`; and a steering file of Anur's own for Kiro, `~/.kiro/steering/anur-decisions.md`. Since 2026-12-11 each agent's file is named in its entry in `AGENTS` and written only while it's switched on; Grok's is `~/.grok/rules/anur-decisions.md` (next entry).
- **Not yet merged** (`CLAUDE.local.md`): Claude Code only. Grok reads it only when git doesn't ignore it, and Anur makes git ignore it; Kiro, Copilot and OpenCode have no per-person file in a repo. Listed in `docs/todo.md`.

## The same decision kept twice is listed once (2026-12-11)

- In every block Anur writes (the team's `CLAUDE.md` and `AGENTS.md`, `CLAUDE.local.md`, each agent's user file), decisions with the same words (case and a closing full stop aside), the same place, the same "instead" and the same "until" are one line, naming each person who kept it: `- Three retries, not infinite. (Sam, Priya)`. One that disputes another always keeps its own line.
- **Shown once, not refused or merged.** Refusing the second would need every recorder (a chat, a terminal on either Mac, a teammate's clone) to see every file first, and a teammate's agreeing again is worth keeping: it names them. Merging would rewrite a file that isn't the writer's own, against "one writer per file". Each record stays, with its own ID, Undo and drop; dropping one leaves the line while the other holds.

## A failed switch-on leaves nothing of Anur's (2026-12-11)

- `switchAgent` takes back an install that fails part way, for every agent: Kiro's guard and skill were left behind when `kiro-cli mcp add` refused (logged out). The decisions are written only after the install succeeds.
- A decision for everywhere is written into the agents' files before the tool that kept it answers, with Anur open or closed: a terminal's MCP program can exit the moment it replies.

## An agent's entry says what decisions need, and switching it on wires them (2026-12-11)

Harshit, 2026-12-11: an agent added later should get decisions with nothing more to remember; hook it onto how its skill is installed.

- Each entry in `AGENTS` (`shared/agents.ts`) has `decisions`: `everywhere`, its user-level file (its folder, the file, whether Anur's block goes in the person's file or a file of Anur's own), and `tools`, `"installed"` when its install puts in the `anur` skill and MCP server. Either can be `{ none: "<why>" }`, never left out: `AGENTS` satisfies `Record<AgentId, AgentEntry>`, so an agent without it doesn't build, and `main/agents/decisions.test.ts` fails on a reason left empty or an agent that runs threads without `"installed"`.
- `packages/system`'s `writeEverywhere` takes files, not agents; `main/agents/decisions.ts` reads the entries. Nothing names an agent by hand any more.
- Written only for agents switched on and set up (their folder is there). Switching one on (`switchAgent` in `main/agents/installs.ts`) adds its install, then writes the decisions into what it reads; off removes both, Anur's lines only. Launch puts back both for every agent on, and takes Anur's lines out of every other agent's file. The same on every decision kept, with Anur open or closed (the terminal's MCP program reads which agents are on from app settings).
- Claude Code switched off takes the block out of `~/.claude/CLAUDE.md`, as it takes the skill out. OpenCode without an `AGENTS.md` of its own reads Claude Code's, so with OpenCode on that file keeps the block even with Claude Code off (`otherwise`).
- Grok: every `*.md` in `$GROK_HOME/rules/` loads as a global rule, from Grok's own bundled docs (`~/.grok/docs/user-guide/12-project-rules.md`) and `grok inspect` on 2.0.15 with a stand-in `GROK_HOME`. It also reads `~/.claude/CLAUDE.md` while its Claude compatibility is on (the default), so with Claude Code on too it reads the list twice; nothing worse.
- Codex (`~/.codex/AGENTS.md`, or in `CODEX_HOME`) and Gemini CLI (`~/.gemini/GEMINI.md`) are described from their docs, not run; neither can be switched on yet, so nothing is written for them and their `tools` say why.
- A store that isn't the app's or the terminal's own (tests) writes no agent's file: `CommittedDecisions` writes none unless given how. Before, a test that kept an everywhere decision would have written to the real `~/.claude/CLAUDE.md`.

## What a thread reads (2026-11-17)

- A thread on a section gets: the own text of every section above it, its own section in full (subsections included), and **the rest of the doc in full**, every other section's heading and own text.
- Past a budget, about a third of a 200,000-token context window (`FULL_TEXT_BUDGET`), the rest falls back to an outline, each section's heading and first line, and the header asks the agent to read, with `anur_read_section`, any section that could set a rule for its answer.
- Another thread's chat is never included. Decided text is the current doc, so it isn't pollution; discussion is.
- The parts are chosen by `BUNDLE_RULES` in `packages/core/src/context/bundle.ts`, held as data: `ancestors-own-text`, `section-subtree`, `doc-full`, `fetch-hint`. `doc-outline` and `siblings-outline` stay as variants for the eval.
- Why full text: the context eval's outline-only bundle lost a rule written past a section's first line every time; full text and an outline with a fetch hint each kept it every time, and full text needed no extra calls.
- A later turn gets only what changed since the agent last knew it (2026-12-11, `bundle-changes.ts`), not the whole bundle again. An hour's chat sent its 11k to 32k-character bundle 30 times, about 157k tokens, a third of its context, for about 31k characters of change: the agent's own edits, its own decisions, a plugin's "Synced 1m ago", and a resume that sent it unchanged. The doc's text is compared section by section with what was sent, except a section the agent wrote itself last turn (its working copy against how that copy began), so its own edits aren't sent back, and an edit the person changed or set aside is; everything else with what was last sent, kept outside the folder so a resume remembers it; how long ago something was is no change. Past half the bundle, or with nothing known (a new session, after the agent compacts), the whole bundle goes, as before. Replayed on that chat: 157k tokens re-sent became at most 18k, and all 320 lines that changed were still sent.
- Only what changed goes to an agent that reports how full its context is (Claude Code; Kiro since 2026-12-08), so a compaction can be heard. One that never has gets the whole bundle again whenever it changed, as before (2026-12-11): no list of agents, so a new agent starts safe.
- A compaction is heard, not guessed (2026-12-11): Anur advertises ACP's `session.compaction`, shows the agent's `compaction_update` as a step ("Compacting the conversation"), and the next turn sends the bundle whole. A real `/compact` took a chat from 43,060 tokens to 42,016, far from the half the old "context halved" guess needed, and the agent then said Anur had given it no doc. The halving guess stays for agents that don't send the update.
- A command for the agent (`/compact`, `/clear`, `/review`) is sent alone (`agentCommand`, core `runs/agent-command.ts`): anything in front of it turns it into a plain message, as Anur's note on how edits land did on 2026-12-11. What Anur had to say waits for the next turn. After `/compact` or `/clear` the bundle goes whole. Anur's own `/plan`, `/deeper`, `/execute` and `/fact-check` are never one: they become its prompts first.
- Because a thread may read any decided text, Claude Code reading the whole working copy before an Edit is accepted, not worked around. The alternative, a working copy holding only what the thread was given, would need a partial file stitched back into the doc and would stop edits to sections outside it.

## The context eval's first result (2026-11-17)

- Three runs each way, Anur's threads against one long chat ([`evals/context/results/2026-11-17T23-05-11-236Z.json`](https://github.com/harshit-pi/Anur/blob/793592ca0aeb7b69b72b96de82ea8097612bd5be/evals/context/results/2026-11-17T23-05-11-236Z.json)).
- An option rejected in one section's thread reached a sibling's draft in the long chat once ("never WhatsApp") and never in Anur's threads.
- Constraints in the title's own text and in a further section's first line were kept every time, both ways.
- A constraint past a further section's first line was kept every time in the long chat and never in Anur's threads: the outline carries first lines only, and the eval gives the agent no tools to fetch more.
- What to change in the bundle in answer is open; see the decision that follows this result.
- Second result, five runs each way ([`evals/context/results/2026-11-17T23-24-06-575Z.json`](https://github.com/harshit-pi/Anur/blob/793592ca0aeb7b69b72b96de82ea8097612bd5be/evals/context/results/2026-11-17T23-24-06-575Z.json)): the deep rule was kept 5/5 with the rest of the doc in full (`doc-full`) and 5/5 with the outline plus a hint to fetch (`fetch-hint`, with `anur_read_section`; 3 to 4 reads a run), against 0/5 with the outline alone. No way leaked the rejected option this time, so the eval needs harder pollution cases to tell the ways apart there.

## Agents sit behind an adapter (2026-11-17)

- The agent host speaks ACP to every agent the same way. An `AgentAdapter` (`src/agent/adapters.ts`) says only how to start that agent's ACP adapter and how to put Anur's guard into that agent's own settings. Claude Code is the only adapter.
- A thread belongs to Anur, not its agent: its section, bundle and every message are kept in `.anur/`. Each session line records its agent. Moving a thread to another agent starts a new session there, rebuilt from the bundle and the chat.
- Codex and Gemini CLI can't run threads yet, since Anur's guard depends on a hook before tool calls. Codex's ACP adapter (codex-acp 0.16.0) is pinned to Codex 0.137, older than its hooks, and can't run current models. Codex's own app-server runs them, but it isn't ACP. Gemini CLI's hooks don't run over ACP (google-gemini/gemini-cli#30005). Spike, 2026-12-07.

## Grok runs threads with a guard of its session's own (2026-12-07)

- Grok Build runs as `grok agent --no-leader stdio`, the person's install and sign-in. Its guard is a plugin given in `session/new`'s `_meta.pluginDirs`: Grok trusts a plugin its client names, for that session only, so nothing is written to `~/.grok`.
- The plugin runs Anur's hook in Grok's form (`--grok`): Grok's tool names are read as Claude Code's, and a call on a doc is pointed at the working copy in the field Grok named it in (`target_file`, `file_path`).
- Grok reads Claude Code's skills, MCP servers and hooks too. Its threads run with Claude Code's skills off (`GROK_CLAUDE_SKILLS_ENABLED=0`): `/anur` is written for a terminal, and Grok read it at the start of a Deeper run. Switched on, Grok gets its own `anur` skill in `~/.grok/skills` and Anur's MCP server through `grok mcp add` (`main/agents/grok-install.ts`), as Kiro does; Grok's own copies win over Claude Code's of the same name, so the two never clash.
- Grok's grep tool reads dot folders, `.anur/` included, so it is held to the rule for a recursive grep and the agent is sent to `rg`.
- Its modes arrive as ACP's older `modes`, which the picker doesn't read yet. Grok's threads run in its auto mode only (`_meta.autoMode`, on opening and resuming; Harshit, 2026-12-08).
- Connect and the web say "Connected" once any agent is ready; which ones is the agents list (2026-12-07).

## GitHub Copilot CLI runs threads behind a global hook (2026-12-08)

- Copilot runs as `copilot --acp --no-auto-update`, the person's install and sign-in. It reads hooks only from `~/.copilot/hooks/`, for every session, and a scratch `COPILOT_HOME` loses the sign-in, so its guard is one global hook as Kiro's (`agent/global-hook.ts`, shared with Kiro): it acts only in sessions carrying `ANUR_COPILOT`, and finds each session's thread from the file the adapter writes once Copilot names the session.
- Copilot blocks a call whose hook fails, so the marker is checked in the hook file's own command: the person's sessions never depend on Anur's script being there.
- Its hooks take Claude Code's event names and get Claude Code's fields. Its Read names its file in `path`; its search tool reads `.anur/`, so it's held to the rule for a recursive grep; its edit is one patch as text, each file in it decided on its own and pointed at its working copy.
- Its start hook runs with the first prompt, as Kiro's: the check-in is checked with each finished tool call (`startsOnPrompt`).
- Switched on, Copilot gets the guard, the `anur` skill in `~/.copilot/skills` and Anur's MCP server through `copilot mcp add` (`main/agents/copilot-install.ts`). Connect keeps the guard while Copilot is on there, as for Kiro.
- Grok's and Copilot's edits to the working copy never ask, whatever their mode: they land only through Anur's preview, with Undo, and the picker can't show these agents' modes (Harshit, 2026-12-08).

## OpenCode runs threads, guarded by a plugin of Anur's own (2026-12-08)

- OpenCode runs as `opencode acp`, the person's install and providers; its free models need no sign-in. `OPENCODE_CONFIG_DIR` names a config folder of Anur's own, which OpenCode loads on top of the person's: Anur's guard is a plugin there (`agent/opencode-plugin.ts`), and nothing goes into the person's config for threads.
- Before each tool call the plugin runs Anur's hook program with OpenCode's own call (`--opencode`), finding the session's thread and hook from the file the adapter writes once OpenCode names the session; a session it can't place is refused. It refuses by throwing and redirects by changing the call's arguments. Its `session.created` event is the start check-in.
- Its read, edit and write name their file in `filePath`. Its grep reads `.anur/`, so it's held to the recursive-grep rule and sent to `rg`.
- Its modes come as a normal config option (`build`, `plan`), so the picker shows them; `build` lands edits as Claude Code's auto does. Its edits to working copies never ask: Anur's config allows OpenCode outside the project only into the Mac app's copies folder.
- Its threads don't load Claude Code's skills (`OPENCODE_DISABLE_CLAUDE_CODE_SKILLS`). Switched on, OpenCode gets the `anur` skill in its skills folder and Anur's MCP server through `opencode mcp add`; OpenCode has no command to take one out, so switching off edits its config, only one that reads as plain JSON, and says so for one with comments.

## Threads run the person's own agent, guarded (group 3)

- The agent host runs in its own `utilityProcess`, an ACP client of the person's own install; `CLAUDE_CODE_EXECUTABLE` is always set, or the adapter runs the copy bundled in its SDK.
- Claude Code and the PATH are read from a login shell: an app opened from the Dock doesn't get a terminal's PATH.
- The guard is a command hook plus deny rules, sent in the session's settings: command hooks are the only kind that cross ACP.
- The hook blocks `.anur/` (other threads live there), recursive reads that would reach it, `git clean -x`, and shell writes to docs. It sends every read and edit of a doc to the thread's working copy.
- **The thread check** must pass before and during every turn: the hook passes sample calls in a throwaway folder before an agent connects; each session's start hook checks in before the first prompt, resumed ones included; every tool call the agent reports done must appear in the hook's log. A miss stops the turn and that agent's threads.
- Anur's MCP server is a small stdio program the agent starts per session, given its thread's token in its environment. It reaches Anur over one Unix socket in a 0700 folder; requests without a known token are refused.

## Edits arrive as previews, applied by a person

- A turn works on a working copy of the doc, outside the folder: the doc with the thread's preview already made. The doc changes only when a person applies.
- When the turn ends, the agent's own changes to the copy (end against start) are merged three-way onto the doc as it is then, newer typing included, and become the thread's preview, one part per section, each holding the text it was made against.
- The copies are watched for ten minutes after a turn, so edits made by background work still reach the preview.
- A preview shows in place on its section and follows newer typing; where the person changed the same lines, they choose: ask the thread again, or take the thread's version.
- Apply merges the part onto the section as it is now, writes its version to History first, then lands as one editor transaction tagged `apply`, with Undo.

## The file is the truth

- Markdown files are the truth; `.anur/` only adds to them. Deleting `.anur/` never loses a doc.
- While a doc is open, only its editor writes the file; every save is a compare-and-swap on the file's hash.
- Every line Anur writes in `.anur/` has its own ID, and every file that changes often has one writer, the device in its name, so sync never makes a conflict there.

## Images (2.27)

- The page is sandboxed, so main finds and reads images and hands them over as data URLs; the page's CSP allows `data:` images and nothing remote.
- Images are found as Obsidian finds them, and pasted images are saved where Obsidian would put them, named as Obsidian names them, so a folder opened in both apps agrees.

## The map (7)

- The map is drawn from the headings: the title in the middle, its sections split right and left by height, children further out. Box sizes come from the text, never the screen.
- Moving a box works as on a whiteboard (Excalidraw, draw.io): it stays where it is dropped, and the file never changes. Boxes nobody moved follow the layout; Tidy puts moved ones back.
- Positions are kept by section ID in `.anur/docs/<doc>/layout/<device>.json`; across devices the newest file wins per section.
- The page stays mounted under the map, so a section added on the map goes through the editor like typing, with Undo.
- A box is always a section (a heading, or past the sixth level a bullet: see "Deeper than six levels"): a box drawn from another's handle is a subsection of it. An arrow dropped on another box is a link, `[[#Heading]]` at the end of the source's text, so the file holds it and the map draws every same-doc link as an arrow.
- Delete on the map removes the section with everything under it. ⌘Z on the map undoes the map's own steps in order: box moves are kept by the map, edits to the file are undone through the page's history.

## Deeper than six levels: bullets (2026-11-24)

- Markdown has six heading levels, and the map stopped there ("A map goes six levels deep at most"). Now it goes on: past the sixth, a section is a bullet. Each bullet of a list right under a level-six heading is a section, and each bullet under one of those, a level deeper every time. Its first line is its name; its own text and the bullets under it sit behind its mark. Asked by Duy, who chose this over writing seven or more `#`.
- **Why bullets.** The file stays plain Markdown: Obsidian and GitHub show a heading with a nested list under it. Seven `#` is not a heading anywhere else, so those lines would show as text with their marks. Other Markdown mind maps (markmap) go from headings to lists the same way.
- **Only under a level-six heading.** A list under a shallower heading is that section's text, as before: nothing in a doc that exists today changes unless it has a list right under a `######`.
- **One tree, one set of ranges.** A bullet is a `SectionNode` with `level` 7 or more (`isBullet`), so IDs, threads, marks, links, History and the map need nothing new. Its ranges are whole lines and share the text out as headings' do (every character in one section's own text), which the conflict merge and previews rely on. So the last bullet's range runs on to its parent's end and holds any text after the list; `itemTo` is where Markdown ends the bullet itself, and every edit to a bullet stops there (`bulletEnd`).
- **Every writer goes through core's `sections/bullets.ts`.** A heading's text sits flush under it; a bullet's must be set in, or it ends the list and its bullets land a level up. Add, rename, delete, reorder, a chat's proposed text, Use this, Add as subsection, Use in doc and the text in the panel all call it. The panel shows a bullet's text flush left and writes the whole of it back on each edit, where a heading's text is the page's own characters. It keeps the place it writes to from edit to edit and never reads it again while typing: an open code fence or a list half typed changes what the page reads as the bullets under it, and they must not be written over (found in review: three backticks typed there deleted them).
- **Moving changes how a section is written.** A branch moved, or pasted, to where its levels pass six is written out again as bullets (`renderBranch`), and bullets moved up to where there is a heading become headings. No level is skipped on the way, since a bullet is a section only under a level-six heading or a bullet. Copying a bullet gives a list; pasted text that is bullets and nothing else becomes a box per bullet.
- **A list in such a section's text is boxes.** Text written into a level-six section or a bullet (typed, an option used, a chat's edit) that holds a bullet list adds a box per bullet. That is the rule, not a slip: there is no other way to tell them apart in the file.
- **Text after or between the lists** under a section is in the last bullet's range and in no bullet's own text. A move or a paste carries it (`bulletTail`), and an agent reads it with the section above (`sectionText`).
- **Tabs.** Obsidian sets nested bullets in with a tab. The Markdown reader here keeps a paragraph after a blank line inside such a bullet only when the bullet's own line is written with spaces, so the first text written into one rewrites that one line with spaces (`bulletBody`'s `fix`). A move keeps a task's checkbox and a bullet's mark.
- **Left out.** The system map's own doc still sets boxes past six beside their parent (`system-doc.ts`). A page made for a section is not noticed as stale when that section was a bullet (`stale-page.ts` reads headings). The page's ⌘⌥1–6 keys set headings only.

## Heading levels: 1–3 by size, 4–6 by look (2026-12-02)

- Levels 1 to 3 are sizes wide apart, as Notion's and Quip's three: 1.9, 1.5 and 1.25 em, weights 700, 700, 650. Levels 4 to 6 are text size and told apart by look, as Google Docs and Word do past their third: 4 bold in ink, 5 semibold grey, 6 italic grey (`editor/theme.ts`). Sizes are in em, so they follow the page's text size.
- Why: Obsidian's six sizes (1.618 to 1 em, weights 700 to 600), taken the same morning so levels 4 to 6 stopped reading as one (Duy, #500), still left neighbours about 10% apart, and H3 to H6 hard to tell apart; Harshit compared Quip, where each level is plain, and picked this from a side-by-side mockup.
- While the pointer is over a section, its heading's level (H1 to H6) shows in small grey type left of its fold arrow, as Quip shows it (Harshit).
- Duy's Nested view draws levels 4 to 6 with the same look, at text size: its rows were plain, weight 500 in ink, and now each keeps its level's weight, grey and italic, so a level reads the same in both views (Harshit).

## Headings / Nested: the page past the third heading as an outline (2026-12-02)

- A Headings / Nested switch beside Preview / Source, shown only in Preview: off until turned on, and remembered. On, a level 4, 5 or 6 heading is a row with a dot, at text size, set in a step for each level past 4. What is under it is set in a step further, with a thin line from the row's dot to its branch's last line of text (`editor/live-preview/outline.ts`). Off, the page shows the six heading sizes. Asked by Duy: a deep page read as a flat list of bold lines. Named Headings / Nested, not Outline, since the left panel's heading list is already called Outline (Duy chose the name).
- The file keeps its headings. Only Preview draws them this way; Source, a box's card, Obsidian and GitHub show plain headings. Bullets past the sixth level stay bullets, set in under their level-six row.
- The switch shows only on a doc with a heading at level 4 or deeper (2026-12-10, Harshit): on any other it changed nothing and read as broken. It comes with the first such heading typed and goes with the last; the choice is kept either way.

## Writing in Think

- Think's section text is a second CodeMirror view of the page, not a copy: each keystroke is forwarded to the page as an edit at the section's place, so the page stays the only writer of the file, and ⌘Z there undoes in the page's one history.
- Edits made on the page, by Apply or by undo show in Think as they land; the section's place is mapped through each page change and taken again from the parse when the outline refreshes.
- The heading is edited in place too; only its words change, never its level or marks.
- It looks as the read-only text did: no box, no white field.
- **A message I send shows in Markdown, as the reply does** (Harshit, 2026-12-13): bold, italics, code, lists, tables, quotes and fenced code with its Copy button, through the same `Markdown` as the agent's reply, in the Mac app and the web map (one `Think`). A single line break stays a line break. The chat's name, taken from the first message, is its first line as plain words (`chatTitle` in core), never `**` or backticks; chats named before keep their names.

## Options, not edits (trial, not merged)

- A thread brainstorms; it doesn't edit by default. It answers in its reply and leaves the map as it is. It offers options with Anur's `anur_offer_options` tool only when the person asks for options or to break something down (two or more, each a title and its text), or when the person settles a point (one option for that point). Alternatives the agent thought of itself stay in its reply. It edits the working copy only when the person asks. Duy, 2026-11-28: an answer that turned into eight cards and eight grey boxes was "too proactive".
- Options live in the thread's record (`options`, `option-used` lines), never in the file: cards in Think, dashed boxes off the section on the map.
- "Use this" replaces the section's own text through the page (one ⌘Z takes it back); "Add as subsection" puts it under the section with its title as the heading. The thread remembers the pick, and the map drops that set of options.
- Claude uses its judgment: it answers questions, offers options when there's a real choice (even unasked, as for "make this sharper"), and edits when asked or when the change is clear. It says an edit is ready to use, never that the doc is updated.
- An edit is shown as one more option: a card in Think ("Edit to Pricing", Use this, Show on page, Set aside) and a dashed amber box off its section on the map; the page shows it in place, and its button says Use this too.
- Explore this works an option through before picking; options found while exploring nest under it, on the map and in Think ("Within …").

## Inputs (4.3, 4.4)

- An input is what the agent picked up with its own tools, read from each finished tool call: a file (its contents as on disk), another doc (a pointer, read fresh), a command's output, a fetch's answer or a search (both untrusted), another MCP server's result. Anur's own tools, edits, and the thread's own doc or working copy are not inputs.
- Content is a snapshot in `.anur/snapshots/` by hash; the thread holds `input` lines. A removal is an `input-removed` line, so the input never returns.
- A new thread receives the inputs of threads on its section and every section above it, never a sibling's; its bundle lists them by name, and it reads them with `anur_list_inputs` and `anur_read_input` (files and docs as they are now, with a note when they changed).

## Ask (4.8) and bases (4.11)

- Ask is a thread on the doc's title, whose subtree is the whole doc; it opens from the tab bar or the palette.
- An embedded base reaches the agent as its table(s), in place of the embed line, counted in the budget.

## Panels

- The outline sits under the file tree in the left panel, folding away, and marks the section in focus. The right panel is Think alone, with no tabs; History returns inside Think when section history is built.
- ⌘N and New doc in search make the doc at the folder's top, never beside the open doc: a page that landed in whatever folder was open was hard to find again (Duy, 2026-11-28). New doc on a folder in the file tree still makes it in that folder.

## Start from your chat (group 6)

- Anur adds itself to the person's Claude Code only on their Add: the `/anur` skill in `~/.claude/skills/anur/`, and its MCP server registered through `claude mcp add-json --scope user`, so Anur never edits Claude Code's config by hand. `CLAUDE_CONFIG_DIR` is honoured, as Claude Code does.
- Every launch checks the install: a skill file whose hash differs from the app's (an update, or corruption) is rewritten, and a registration pointing at an old path is replaced. Remove is remembered; nothing comes back after it.
- An agent in a terminal reaches Anur with a terminal token, written each launch to a file only the person can read. Its tools work on the folder in Anur's front window: outline, section bundle, thread counts, a proposed edit (shown as "Proposed from your terminal"), make a doc, open a doc, and run one of the app's actions on a box (`anur_run_action`, 2026-12-12).
- `/anur map` keeps the chat on the new doc's title: the agent's summary as the thread's first message, the Claude Code transcript and the inputs it used as inputs, carried to every section.
- Quitting cleans up once (sessions, threads, socket, folders, at most four seconds), then exits: a second quit from inside will-quit wasn't always honoured.

## Never worse than Obsidian; agents' edits as they land

- **Rule:** an agent in Anur can do anything an agent in Obsidian's plugins can. Anur changes how an edit lands, never refuses it. Only Anur's own data (`.anur/`, other threads' copies) is off limits.
- A doc written from the shell or a script during a turn isn't refused. When the running thread's own tool call named that file, Anur adopts the write: put back and made the thread's proposal, or kept and noted with Undo when the setting is on. Anything else (a new file, git, a person editing in Obsidian meanwhile) is left as it landed, with no note on the thread: the warnings were noise, and History still holds the doc's earlier text (2026-11-18).
- Settings, Agent, "Use agents' edits as they land", off by default: an open doc's page uses each new edit through Apply; a closed doc's file is changed by main, History first. Each is noted in its thread ("Used as it landed"), with Undo while the app runs; clashes with typing stay proposals; options are never picked for you. Terminal agents' proposals follow it too.

## Threads, organised

- The whole-doc thread is Anur's mark (the app icon's diamond), not "Ask", and boxes ask "What should we do with this section?": an agent does things, not only answers.
- A thread names itself after its first reply (`anur_name_thread`, two to five words); a name the person gives always wins.
- A thread reads sections' status, owner and priority with `anur_outline` and sets them with `anur_set_mark`, as an agent in the terminal does: on a box in the folder at once, and on a box or doc it adds in this reply once its edit lands (an edit can land as the reply ends or when the person uses it). An owner may be a handle, a full name, "Name (handle)" as `anur_outline` prints it, or a first name only one person has. When the person says who owns a part, the box gets that owner's icon, never a colored dot or a name typed into the heading. Before 2026-11-28 only the terminal had the tool, so a chat asked "red is me, green is Priyanka" typed 🔴 and 🟢 into the headings.
- A section's threads group by what they need: Needs you (options to pick, an edit to use, a question waiting), Running, then Done, folded. Other sections' threads fold under "Other threads in this doc", by section. Map boxes and that fold show an amber dot when something needs you.
- A new `.anur/` is committed with git by default; a `.gitignore` of "*" is how a folder opts out.

## Actions: build and check a section (group 15)

- Two actions on any section, under the message box: **Build this section** and **Check this section**. Each is a thread tagged Build or Check, in the list and on the map; the person's message reads "Build this section", while the agent gets Anur's instruction.
- Both run in the mode the person picked, as any thread does: Anur adds no approval Claude Code wouldn't ask for (rule: never worse than Obsidian or Claude Code). In plan mode, Claude Code's request to leave it carries the plan, shown as a card: Approve and build, or Keep planning.
- Build does what the section decides with the agent's own tools. A message to a person is a draft, never sent. The reply lists each change by its path in the folder, then guesses marked as guesses; the section's text gets a "Built" line as a proposed edit.
- A doc the agent makes is kept in the folder as made, not proposed: there's nothing to compare it to. The thread notes "Made FAQ.md" with Undo, which removes it while it's as the agent left it. Revisions within the turn update it in place. The hook sends a new doc's write to the working copy without copying anything first.
- A second Build of a section updates the doc the first one made (found through the section's "built" line and links), landing or waiting by the thread's mode like any edit, adding this run's changes and asks and marking what is done, and moves the section's "built" line after the last point once the doc covers every point; it makes a new doc only when there is no earlier one. One triage file per source doc is easier to track than a new one per run. This is in the prompt (`actions.ts`), so the person can still ask in chat for a separate file.
- Check reads only and reports with `anur_report_check`: each claim holds, is wrong, is unsupported or is missing, with its source and a note, shown as a table. Corrected text becomes a proposed edit.
- An edit a thread proposes to another doc shows on that doc's page, and the thread says so ("Proposed an edit to Plans in Pricing.md", with Open). Text the agent writes after a tool call starts a new paragraph.
- Anur's own tools never ask the person for permission, in any mode, and show by what they do ("Named the thread"), not their ids.

## The map, read top down

- Since 2026-11-20 the map is a mind map only: the tree layout and its toggle are gone, as nobody needed them and box positions kept in one layout didn't fit the other.
- The map is a tree read top down: the title at the top, each box's sections in a row beneath it, a thread under its section, and the thread's options and edits under the thread. Rows line up by depth.
- Every box has a second line saying what's under it ("4 sections", "1 thread") or what sets it apart: an option's one-line why (`anur_offer_options` now asks for it), "Exploring…" while the agent works on it, an edit's first line.
- A thread is a pill that reads as its name, in the doc's italic. A proposed edit has Use on its box, which puts it in the doc as Use in Think does.
- A wide map opens at 75% on its title, so names stay readable; Fit shows the whole of it.

## Starting a thread faster

- Anur keeps one Claude Code session open ahead, on the default agent, under a thread ID it reserves. The next thread (a message, Build or Check) takes it and skips the session's start, about a third of a second; a new spare opens behind it. An untaken spare is closed with the folder.
- The rest of the wait before a first action, one to two seconds, is the model's, as in Claude Code.
- A running turn shows "Thinking…" for ten seconds, then how long it has been working ("Working for 4 min 12 s…"), so a long build doesn't read as stuck.
- A thread's mode and model pickers show their values, as a new thread's do. Since 2026-12-07 they are one picker whose button names the values: `docs/ux.md`. A session that opens before its agent has listed its models (Kiro answers with a lone "Auto", the list following a moment later) takes the list once it has come, and a lone model never replaces a list already known for the agent: an opened Kiro chat had left every picker with "Auto" alone (`newestChoices` in `agent/host.ts`, `replacesKnown` in `main/threads/agent-choices.ts`). A chat or a draft moved to another agent reads that agent's choices at once, as a new chat does, and takes its models when they are read a moment later; it was left with none, so its picker went. An agent known only by a lone model is asked for its models again when its choices are next wanted. Kiro names its models only by their ids, so the menu reads them as names ("claude-opus-5.5" as "Claude Opus 5.5"), drops a model that has a newer version of the very same family, as Claude's menu does, and leaves out a mode Kiro ships without a name of its own (`agent/latest-models.ts`, `agentsOwnMode`). No model is left out for who makes it.
- Effort is offered beside the model wherever the agent offers it (ACP's `thought_level`; Claude Code's `--effort` on the web), on a new page and in a chat; a model without effort levels shows none. The new page picks the agent as a side chat does (Harshit, 2026-12-04).
- A new map or chat starts with the person's last picks for that agent (mode, model and effort), in the app per agent and on the web per browser; before any mode is picked it starts in Auto, where the agent offers it (Harshit, 2026-12-05).
- A chat working on a section spins in that section's box for its whole run, even once its parts are drawn; only a chat hung off another chat spins on its own label (Harshit, 2026-12-04).

## Inputs: reads only, and the machine's own stays on it

- Only reads become inputs: files, pages, searches, other MCP servers' answers, and shell commands made only of reading programs (cat, ls, rg, git log…) with nothing written to a file. Commands that write, run, build or test are the agent's own work, and reading back a file the thread wrote brings nothing in.
- What came from the person's machine outside the folder (a file, a command's output, another MCP server's answer, the chat behind `/anur map`, a past chat attached from the paperclip) keeps its content in Anur's local app data, never `.anur/`, which is shared and often committed. The input line keeps its label and hash, marked `local`; another person's agent sees it exists and reads it again itself. Think marks it "kept local".
- Build says first, in one line, what it will build and what it relies on, so the person can stop it early. On a section with several steps it builds the first that fits one sitting and lists the rest as next steps.

## Steps folded, as in Claude's apps

- A run of two or more tool calls shows as one line ("▸ 7 steps · Edit working copy of Launch.md") that opens to list them. Failures are counted on that line; a doc edit Anur sent to the working copy isn't one.
- While a turn runs, the line under the steps says what it's doing now: "Working for 1 min 12 s · Write pitch.md".
- What the agent writes before a step is saved as its own message, where it was written, so a reloaded thread reads as it ran: a note, its steps, the next note, the report.

## Links as context (group 8)

- A link index in main parses every doc's wiki links, by modified time, so a doc is parsed again only when it changes; the open doc's links come from its page. Docs still in iCloud are never read. (The design put this in an index process; main is enough at today's folder sizes.)
- Only the links in a section's own text count, not its subsections' (each has its own threads), so a doc's title doesn't gather every link in the doc, "Related" lists included. Each link is taken once. There's no count cap: the budget bounds the size.
- A thread's bundle carries the sections its section links to in other docs, one link deep: a heading link brings that section with its subsections, a doc link brings the doc. What doesn't fit the budget left after the doc is named with its path; links that go nowhere are named as broken. Links within the doc aren't repeated: the bundle has the doc.
- Think lists a section's links ("A new thread here reads these too") and, folded, the sections that link to it, each once, each opening where it is. Since 2026-12-07 the fold is a word on the box's grey line ("1 link here"), with what agents follow, the sources and History: `docs/ux.md`. `anur_links` gives threads and terminal agents the same, as paths.
- A link to a missing doc is faded on the page and in Think, as in Obsidian. On the map, a link to another doc's section is a small box under its section that opens it.

## History and Restore (group 5)

- Think shows a section's History, folded (since 2026-12-07 behind "History" on the box's grey line): its versions newest first, from every device, each with when, its cause (typed, from a thread, changed outside, restored, first seen) and a one-line summary read from the change itself ("Changed “£4” to “£3”", "Added 2 lines").
- In a git repo, the commits that changed that section are listed too, each with the section's text then; reading them never writes.
- A version opens to its text against now: amber for what only it has, struck through for what only now has. Restore puts it back into that section only, as one change ⌘Z undoes, recorded as a "restore" version; anything typed before it is recorded first, so no text is lost. A version from a thread opens that thread.

## Change sets (group 9)

- A thread whose edits touch more than one section or doc shows one bar at the foot of the chat, above the reply box: "3 edits in Plan", with Use all 3. Each edit has its own card above it. With "as they land" on, the bar counts only edits kept as proposals, and a line above the reply box says edits apply as they land, with a Change link to Settings.
- Use all uses the open doc's edits through its page, going round again while any lands (an edit to a section and one to its subsections overlap), then every other doc's in its file, doc by doc. What clashed with the text stays a proposal and is named. One "Used all" note in the thread holds one Undo; it is one short line ("Used 5 edits in Plan"), and earlier ones fold to a link.
- Undo goes back by a three-way merge per doc, so typing made since stays; the open doc goes back through its page, so ⌘Z covers it. A doc that clashes is named and left for its History.
- A new doc an agent makes is kept with Undo (15.6) rather than shown as a new-doc preview.
- The working line under a thread's steps gives only the time; the steps line already names the step.

## The check card, problems first

- A check's card leads with what needs a look: "Of 13 claims, 2 are wrong, 1 is missing", then those claims, wrong first, then missing, then unsupported. Claims that hold fold into one line. Each claim is its verdict and the claim on one line, with a short note under it; the source shows on hover. A link points to the corrected text when there is one.

## A wide map wraps; links are a badge

- A parent's children sit in rows of at most four, wrapping in reading order, so a doc with many sections grows down rather than endlessly sideways and opens readable. Lines run as a trunk from the parent, a rail along each row and a short drop to each box, with a spine down the left joining the rows; a dragged box goes back to a curve.
- A section's links to other docs are one badge on its box ("→ 6"); a click lists them, each opening where it is. The list opens upward from a box low in the view.
- Think no longer repeats the section's text under its heading: the page shows it, and so does hovering a map box. It sits behind `SHOW_SECTION_TEXT`, off, to turn back on if missed.
  - 2026-11-24: back on, beside the map only. The map's hover card on a section covered the boxes beside it, so the card is gone in the app and Think shows the picked box's text under its name; beside the page it stays off, as the page shows it. The web map has no panel and keeps the card (`textBeside` on `MapView`).

## Tasks: a plan lands, and the map follows the work (2026-12-11)

Harshit, after an hour's chat ("Content plan: video, X, blogs") where the agent proposed 22 tasks, 7 were kept, 2 dropped and 13 still waited; marking two failed, two were made again under another box, and Keep failed with "This section changed where the preview did". His model (plan, the tasks are the plan, execute them, the map shows how far it got) is the product's; the agent was never shown waiting tasks, told what became of them, or asked to move a task it did in a chat.

- **A plan lands as tasks** (the product change). A `/plan`'s tasks, and tasks the person asked for in a chat (`anur_propose_action` with `asked`), go in the doc as ◌ boxes at once, one ⌘Z for the set. Main marks the set `lands`; the page keeps every task through Keep's own path (`layout/land-tasks.ts`), retrying a set whose box wasn't drawn yet, three times. A set lands once: after anything is decided on it, or ⌘Z, it never comes back. Since 2026-12-12 every task lands, asked for or not (below).
- **The map follows the work** (the second product change). A plain chat moves a task it works on: in progress as it starts, done once finished and checked (a line in what every chat starts with). An Execute or Check run isn't told to, since its report sets the status: told, the execute eval's runs made 12 `set_mark` calls in 16 sessions and its plan scenario went from 10 steps to 14.
- **The agent sees the doc's tasks:** a block "Tasks waiting for the person" (title and box, sent again only when it changes; it says they are faint on the map, and that when the person asks, the agent keeps one with `anur_run_action` `box.keep`, as their click would: before 2026-12-12 it said "the person keeps it", and a chat told to keep two refused), and every task's status anywhere in the doc. The rest of the doc and its outline dropped a heading's marks; only the thread's own section kept them.
- **The task tools tell the truth:** `anur_set_mark` on a waiting task says it's waiting, not "no such section"; `anur_propose_action` refuses a task the doc already has (a heading with a status), never a heading that isn't a task.
- **A mark on a box the agent's own edit adds is written into that edit** (status, priority, color, due date), so the box lands with it; held for later, it changed the line the waiting edit adds and Keep failed. An owner or an issue is resolved first, so it still waits for the box.
- **Tasks a chat files on another box** land under that box and stay in the chat that added them (2026-12-12): the set carries the box it's for (`box`, a section ID, on the `options` line). Until then (#744, #856) Anur made a chat on that box to hold each one ("From Content plan…", before that "/plan"): nothing ran in them, and one chat proposing for five boxes made five; Harshit's vault had 15 on one doc in Recent. Those older chats stay on their box; Recent and Chats leave one out once every task in it is kept or dropped (`holderDone` in `main/threads/waiting-tasks.ts`).
- **Execute and Check runs stay one chat each**, on their box and listed: a run can wait on the person, who opens it to answer; its report and the box's status live there; voice mode says each run's end aloud (`layout/voice-runs.ts`). Not subagents: a subagent's work is inside its parent's turn, so it couldn't wait on the person, be opened to unblock, or leave a report on the box.
- Checked: unit and chat tests for each; the real app with the real agent twice (three tasks land under Outreach with no Keep; "I already emailed the beta list, mark it done" marks the landed box ✅); the execute eval 14/14 on main and on this, and the scenarios eval as main's.

## Tasks land; only choices wait (2026-12-12)

Harshit, looking at the fixes a faint task on another box needed (keep a closed chat's tasks on the map, name the chat on the task, keep the chat on the box's list): "we are making the box heavier… maybe some portion is conceptually wrong". It was: a task waiting faint for Keep was neither in the doc nor only in the chat, and holder chats, the `box` field's waiting state, the "Tasks waiting for the person" block and `set_mark`'s "still waiting" all held that in-between state together. In his content-plan chat 13 of 22 proposed tasks were never decided. Mock: AnurObsidian `engineering/mocks/Mock - Agent Tasks Land, Choices Wait.html`.

- **Every task the agent adds lands in the doc at once**, asked for or not, under its chat's box or the one it names (`anur_propose_action` always marks the set `lands`; `asked` is still taken and changes nothing). Harshit: a task he didn't ask for may still go on the map, since the agent can propose work.
- **Only choices wait**: ideas and options, Keep one and Drop the rest. Alternatives to choose between are asked for and come through `anur_offer_options`; the one kept becomes a task.
- **The chat says what it added**, one line a set: "◌ Draft paid-tier options · Pricing", Show for another box, and Undo, which takes off the set's tasks still as they landed (still ◌, same text, nothing under them: `landedUnchanged` in `layout/land-tasks.ts`) in one step that ⌘Z puts back. Later a task is a box like any: delete it. ⌘Z on a landing, or Undo, leaves the task gone, never faint again.
- **Execute and Check are unchanged**: each run is its own chat on the task's box; nothing runs until the person runs it.
- **The agent is told** in the tool's own description and answer that a task goes into the doc at once, so add work the person would do, not every idea. The bundle's planning line stays as it was: reworded to say the same, it leaked the person's work rules ("keep it in this doc", "only this folder") into what the agent wrote, in 4 of 4 scenario runs against 0 of 4; put back, shouldnt-build was clean in 2 of 2, and research leaked in 1 of 2, as main does.
- **Voice mode**: the map goes to a task the voice chat adds, wherever it lands (`anur:follow-box`).
- Older chats' faint tasks still wait until decided, so "Tasks waiting for the person" stays for them; with nothing faint it's empty and not sent.
- Checked: unit tests; the real app with the real agent (a chat on Audience adds a task under Pricing: it lands, one chat, the line with Show and Undo; Undo takes it off the page and the map; ⌘Z brings it back); the execute eval 14/14 before and after; context-bench (anur-default) recall 89/100/100% on main and 100/89/100% here, bleed 0%.

## Findings (16.1, 16.2)

- A finding is a claim a thread established, with its source. The agent proposes one with `anur_propose_finding`; the person keeps it (reworded if they like) or drops it. Only kept findings carry: to every new thread on that section and the sections under it, listed in the bundle with their sources and marked settled unless a source read now contradicts one.
- A Check's wrong or missing claims each offer "Keep as a finding", which keeps what the source says.
- Think lists a section's kept findings under Context and history, each with × to drop it.
- Not carried: unkept proposals, and conclusions in a thread's chat. A wrong finding carried forward pollutes with authority, so a person always decides.
- Fewer, quieter findings (Harshit, 2026-12-11, after an hour's chat offered 11 findings to keep, most of them the answer he had just been given): a finding that only says again what the chat already holds (a decision, a finding not dropped, one carried in) is turned back to the agent by `findingRepeats` (`packages/core/src/decisions/repeats.ts`): three quarters of that one's meaning words, and at least three. The tool's bar is a fact a later thread would otherwise get wrong or redo; what was looked up because it was asked, counts gathered for the task, a service's state today, and a check of the agent's own work aren't findings. A test of that chat's 11 findings, asking Sonnet 5.5 three times each, had it proposing 17 of 33 times before the new wording and 12 of 33 after.

## The head-to-head eval (16.5), and a cap on the doc in full

- Three tasks on a 2,300-line doc with rules elsewhere, a stale archive and decoy docs, scored by script, three runs each (evals/head-to-head). Anur 0.98, Claude Code fresh 1.00, Claude Code after six unrelated tasks 0.96 with one stale fact; quality sits near the ceiling for all three.
- Cost told them apart: Anur sent the whole doc in every bundle, about 153k weighted tokens a task against Claude Code's 65k. With the rest of a doc sent in full only up to about 15k tokens (`DOC_FULL_MAX`), and as an outline past that, Anur scored 1.00 at 62k, with the fewest steps.
- 16.3 (inputs given in full) is dropped: the eval shows the agent reads what it needs, and more in the bundle costs more for nothing.

## The long-chat eval

- One Claude Code chat worked through 40 tasks across the decoy docs (about 790k tokens of context by the end), then each target task ran three times in a fork of it.
- Quality held: 0.96, no stale facts, one miss (a correction left out). Cost did not: 156k weighted tokens a task against Anur's 62k, as every step re-reads the afternoon's context. Anur's measured edge is cost and speed in long sessions, not fewer mistakes.
- The grader no longer counts quoting a doc's old figure, to correct it, as using a stale fact.

## Orphans, closing and Clean up (group 11)

- A section whose heading is gone keeps its threads and history under Orphaned in Think, with the live section most like it suggested by its last text and heading. Reattach moves its threads and history there; Delete removes its threads, their previews, its inputs and its history at once, after a confirm. Only orphans with something behind them are listed.
- Every lookup of a thread's section follows Reattach and alias links, so a reattached thread shows on its new section and its versions join that section's history.
- A thread can be closed (hidden; "Show closed" brings it back) or deleted with a confirm. A running thread can't be deleted.
- Each device writes `.anur/open/<device>.json`: when it opened the folder and when it last quit cleanly.
- Settings, Storage lists what `.anur/` holds by kind. Clean up removes only snapshots older than 30 days that no record names, searching every record for the hash so a kind this app doesn't know still keeps its snapshot. It is off while another device has the folder open or didn't quit cleanly; a device gone over 30 days no longer counts.
- Unused attachments: images, and files attached as inputs whose input was removed, that no doc names. Listed for review; each goes to the system Trash only on a click.

## Who started a thread, only when it isn't you

- A thread someone else started shows their name: beside the time in the list, "started by Duy on 18 Nov" under its title, and over each message they wrote. Your own threads and messages show no name, so the screen is unchanged until someone else's work arrives.
- Each device writes its person's name into `.anur/open/<device>.json`: the name set in Settings → General, else git's `user.name` for the folder, else the Mac account's full name. A thread is yours when its device is this one or its device's name is yours, so your other Mac's threads count as yours too. A device with no name yet shows as "Another device".

## Before sharing: the answer first, plain steps, and why on the first screen

From a first-run walkthrough on real Claude (Ask, Check and Build on a launch plan):

- A finished turn's reply leads it. The agent writes its answer last, after the findings and options it made, so Think moves the reply above the turn's first card and the cards follow under "From this answer". The heading shows only when a card to decide on (a finding) follows: ideas, parts and tasks became one line saying they are on the map, and a heading over that one line said nothing more (2026-12-07). A running turn stays in the order it arrives. This is display only; no prompt asks the agent to answer first, which it couldn't do reliably before reading.
- Steps read as what they did ("Read competitors.txt, beta.csv and 1 more", "Searched the folder"), never the raw command with the folder's full path. The summary doesn't say "failed": the agent usually recovers, and a failed step still shows × when the steps are opened. A turn that failed shows its own error.
- Steps a card stands for (proposing a finding, offering options, reporting a check) are hidden; the card is the record.
- The start page and the tour's second tip say why in one line: a thread builds on what's already on the map.
- The "Use Anur from Claude Code" card waits until a thread has answered on this device, so it never greets someone who hasn't seen Anur yet.

## The first minute: a question, then tips where you are (30.51, 30.52)

2026-11-21, from Duy's first look at the app, where the value wasn't clear:

- "What's on your mind?" is every blank tab and empty space, for everyone, with **Map it myself** turning that tab into the empty map, ready for its name (a button, so there's no mode to remember). It also works with no agent, so nobody is stuck. Once per person was tried and dropped the same day: the chat felt much better than a blank map on a new tab.
- The first time only, it also stands in for a folder's latest doc (and the Repos tab), and shows the `/anur map` line.
- What's typed, a line or a whole brief, makes a map at the space's top and starts a thread on its title, sent as typed. The map is "New map" until that answer ends, then takes the name the agent gave the thread (the prompt's first line when it gave none); the person can rename it as any map.
- Its words fit any exercise, so none speak of notes. A starter begins a sentence and can't be sent until it's finished.
- There's no example space: the person's own first map is the example. With no agent, the screen asks to connect one.
- Since 2026-12-07 the tour is four tips that each come at their own moment, with one for the map's actions: `docs/ux.md`. Before that: the tour is three tips (pick an option, ask next, Map and Page), starting after the first answer, on a box when it had no options, each shown when its target is in sight and pointing at it alone. It dims and blocks nothing, replacing the five-step overlay that lit whole regions and pointed away from what it named. Tab and Enter stay in the map's hint bar; Execute and Fact-check explain themselves on hover; `/anur map` is a line under the first question.
- File → Open Recent lists the last ten spaces. The start screen doesn't list other apps' vaults: Harshit dropped that.

## Decisions: a finding a person stands behind

- A decision is a finding whose source is a person, not a file: their exact words from the thread, the decision as a statement of at most 7 words (see "What counts as a decision"), what it replaced, and any "until". People see "Decided"; findings stay "Finding". No other kinds are shown (models confused override and decision 40% of the time in the 2026-11-18 eval).
- The agent records one with `anur_note_decision`. It settles with no click, shown as one line with Undo, only when the words are word for word in something the person typed in that thread, they aren't a question, and the agent's confidence is 0.7 or more (Opus at 0.7 kept 92% right on 286 real messages). Otherwise it asks once, as one line: "Keep it?", the decision, then Keep and Just this once, which stay in view; Edit is on hover, and the person's words and what it replaces are its tooltip (Harshit, 2026-12-12, from `engineering/mocks/Mock - Chat Findings and Decisions.html`, option A: the card with a black Keep was the last heavy thing under an answer). Left alone it isn't kept. Every kept decision has Undo on hover. Words the person never typed are refused, so nothing is put in anyone's mouth.
- Kept decisions reach every new thread on their doc (a section only when the person said "just this section"), listed apart from findings as "Decided by Sam (3 Nov): … Instead of: …". There's no picker for how far one reaches: the person's words set it, and the line shows only the decision and Undo (2026-11-19). The agent is told to follow them, to say in a line when it relied on one, and to ask rather than go against one.
- Names show only on someone else's decisions. In a real run, a new thread asked to cut the price below a competitor answered "No. On 18 November Harshit decided…".

## What a thread is about, and Recent (Think scope)

- The box in Think has a chip saying what a new thread is about: this section (the default), this doc, or the whole space, as Claude's own context chip does. With no doc open it starts on the whole folder. It replaces having no way to ask about the folder, and a whole-doc ask is the doc's title section, as before.
- A thread on the whole folder hangs on a virtual doc, as the system map's do (29.1): one section, the folder, whose text lists the folder's docs. It runs in the folder, has no working copy of its own, edits other docs through the same working copies any thread uses, and a decision kept in it is kept for the whole folder.
- Recent lists every thread in the folder newest first, each with where it lives, so a thread never seems to vanish. It shows only where the panel is about the whole space (the chip on the whole space, or nothing open): a doc, a section, and a file with no map show only their own chats, and the chip gets to the rest (Harshit, 2026-12-11; it had shown on a drawing's or a picture's panel, from when such a file's chats were the space's). A click opens it where it lives: this doc, another doc, or the folder. Page/Home tabs were mocked and passed over: a second place to learn, and threads would still hide by where they live.
- A file with no map (a drawing, a picture, an HTML page, a website's tab) has its own chats (Harshit, 2026-12-10). Its chat still hangs on the folder's virtual doc, runs there and is told the file is open, as before; its first line records the file (`about` on the thread's start line, an optional field, so older lines still read). With the file open and picked, the panel names the file, lists only its chats, and leaves out the space's decisions and sources, which aren't the file's; The whole space lists the space's own chats, and those from before the field, which have no file. Recent names such a chat by its file, and a click opens the file with it. Before, every such chat and every whole-space chat was one list under the space's name, shown beside whichever file was open (`layout/file-chats.ts`).

## People, and who owns a doc

- One person across their Macs: each device writes `.anur/people/<device>.json` (its person's handle, name and the time), committed with the folder, so a teammate's clone knows every name. The handle is the same key as their decisions file: GitHub login, else their email's hash. People with one handle are one person, named as they last set it on any Mac. Names used to live only in `.anur/open/<device>.json`, which stays on each Mac (18.10), so a teammate's clone lost them; a test now clones a committed folder and checks the names arrive.
- A doc Anur creates (New doc, `/anur map`, a doc an agent makes in a thread) gets `owner: [<handle>]` and `created: <day>` as properties, once, at creation. Keys a doc already has are kept, and docs made elsewhere are never given any. The file keeps the handle, which never changes; the page shows the name. Editing `owner` suggests the folder's other people, by name, and adds their handle.

## Plugins from Anur's feed, and Git

- Standard plugins (made by Anur) are downloaded from `<site>/plugins/`: one `index.json`, signed with Anur's Ed25519 plugin key, listing each plugin's module and its SHA-256. The app carries the public key (`PLUGIN_KEY`) and installs only from an index it signed, and only a file whose hash the index names. `pnpm plugins:feed <dir>` builds and signs a feed to test with `ANUR_PLUGIN_FEED`; `pnpm plugins:publish` uploads one. The private key is in the Keychain (`anur-plugin-signing`), else `~/.anur-release/plugin-signing.pem`.
- A folder's plugins live in the folder, as Obsidian's do: `.anur/plugins/enabled.json` says which are on, and `.anur/plugins/<id>.json` holds each one's settings. Committed by default, so a teammate who opens the folder gets the same plugins, installed from the feed on open if their Mac lacks one, set the same way; a pull that changes them takes effect at once. "Keep these settings on this Mac" adds `plugins/<id>.json` to `.anur/.gitignore`. No secret is ever kept there. Which versions are installed stays on each Mac.
- Settings → Plugins is the marketplace: Browse (search, Install) and Installed (a switch per folder, Settings, Uninstall). Install turns it on for the open folder at once. Plugins update themselves every six hours and a little after launch, unlike Obsidian; one switch turns that off.
- A plugin is one ES module exporting `activate(ctx)`, run in main per open folder. What a person sees of it, its settings and buttons, is declared in the feed and drawn by Anur; `ctx` gives it its settings, `run` (with the login PATH), a status-bar item with a panel, timers, quit work and "files changed". This is apart from the plugin API's points (group 19), which group 27 isn't needed for. Since `apiVersion` 2 (2026-12-09) `ctx` also gives it one secret kept on this Mac (`secret`) and `openExternal` for a sign-in in the browser, and it may return a `tracker` (see "Task trackers are plugins").
- Git: switched on, it makes the folder a repo on this Mac. "Create private repo on GitHub" goes through `gh`. A sync commits what changed ("Anur: {date} by {name}"), merges `origin`, and pushes; every 5 minutes, on open and on quit by default. A same-line clash leaves Git's markers, shown by the page's conflict bar, and the next sync finishes the merge once none are left. In iCloud Drive it waits for "Continue anyway". "Open from GitHub" on the start page lists your repos and shared ones, clones into a folder you pick (starting at `~/Anur`) and turns Git on.

## The carry eval (18.7)

- `pnpm eval:carry [runs] [--no-model]` (`evals/carry/`): a workspace with two repos and 200 committed decisions and findings, and a thread on `docs/plan.md › Pricing`. 100 reach that section; the other 100 are on other sections, docs, folders and repos, lapsed, dropped, replaced, on a section that's gone, or lines that aren't decisions. It runs Anur's own reader and bundle, then twelve questions through Claude Code, scored by script.
- Selection, first run (2026-11-19, [`evals/carry/results/2026-11-19T19-08-15-507Z.json`](https://github.com/harshit-pi/Anur/blob/793592ca0aeb7b69b72b96de82ea8097612bd5be/evals/carry/results/2026-11-19T19-08-15-507Z.json)): none of the 100 wrong ones reached the thread; the 30 nearest decisions and 10 findings were listed in order, disputes marked, and the other 60 counted ("And 60 more decided further from here, not listed").
- Following: every question whose decision was listed was answered right (7 of 7): a replaced decision over the old one, both sides of a disagreement with no pick, a decision over a stale line in the doc, and "can't tell" for a lapsed one.
- The cap is where it fails: all 5 questions answered by a decision past the 30 failed, and the agent said it couldn't tell. With 30 on the section itself, nothing from the doc, the repo, a folder or everywhere is listed, and the agent has no way to read the rest. Within a reach the oldest come first, so 6 of 8 newer decisions that replace older ones were cut while the decisions they replaced were dropped.

## The plugin API (group 19)

- Seven points, in `packages/core/src/plugins`, headless so the app, the pre-commit hook and CI share them: section source, edge detector, context provider, map layer, surface, MCP tools under a prefix, and decision homes: places beyond the folder's own `.anur/` whose committed decisions the opened folder collects (18.14).
- Each point runs in one process: detectors and section sources in the index process, context providers and surfaces in main, map layers in the renderer, MCP tools in the MCP server. A plugin loads in each process, and each host keeps only its own points.
- A manifest declares `apiVersion`, the points, the MCP prefix, the surfaces and the folders. Every registration is checked against it, and an undeclared one fails the load and leaves nothing behind. Network and file access aren't enforced until a sandbox exists (Design - Extensions).
- Plugins Anur ships are switched on per folder, remembered on this Mac, in Settings → Plugins. Context providers add labelled lines to a thread's bundle; MCP tools reach the agent through the session's MCP server.
- Engineering is the first plugin, declared but empty until group 20. Core's own features move behind the API after the first week (group 27). Section sources and map layers are wired into the page and map when the engineering plugin first draws something.

## Repos and parts (group 20, first part)

- The scanner lives in a new package, `@anur/system`: headless Node, with no Electron, shared by the app, the pre-commit hook and CI. `@anur/core` stays free of the file system, as it says it is.
- A repo is any folder with `.git`, at any depth. Its ID is the oldest root commit's hash, read from a committed `anur/repo.json` when present, so shallow clones and CI agree; otherwise from git, and written there with `--pin`. A shallow clone without the file says so and has no IDs.
- Parts come from build files by rule: `package.json` (except a monorepo's root that only lists workspaces), `pyproject.toml`, `go.mod`, `Cargo.toml`, `serverless.yml`, and CDK stacks from the `cdk.json` app, in TypeScript or Python, across lines. A stack name built at run time is left out.
- A part's ID is the repo's ID plus the declared name, never a path. A move keeps it; the same build file with a new name keeps it as a rename; two parts with one name add their folder. A known part not found again is orphaned, with the same name elsewhere suggested.
- Failures are shown, never fatal: conflict markers, bad JSON, a nameless package. Two clones of one repo are shown once: the one named as on GitHub, else the shallowest path.
- On the team's own `~/workspace`, 17 repos and 150 parts; the repos without parts are Amplify backends, scripts and docs, with no build file.
- `anur-system scan <folder>` prints the system; `--json`, `--pin` and `--known <file>` are for the hook and CI.
- The engineering plugin registers the system as a section source: repos as sections, parts beneath. Still to come in group 20: the system tab, where the model's proposed names are accepted and new parts show "unreviewed", and one watcher per repo.

## Groups: one level at a time (group 20)

- No level of the system shows more than twelve boxes where a rule can help. A repo with more parts gets groups between it and its parts, as anur-living-map opens its levels.
- Groups come by rule from part names: tables, queues, storage, topics, keys and secrets, caches, monitoring, schedules, and services for the rest. A kind with one part joins services.
- A group still above twelve splits by the word most of its parts share, then the next, plural or not; parts sharing no word go to "Other".
- Groups are a view: a part's ID and path never change with them. The model's proposals (20.6) may rename or merge them, accepted by a person.
- On the team's largest repo, 103 parts become eight groups; its biggest, services (37), opens to seven, of which "Other" still holds 13 for the model to name.

## The system tab (group 20)

- The system shows in a tab of its own, with the fixed path `anur:system`, so tabs, back and forward work as for docs. It opens from a ribbon button and from ⌘K, both shown only while Engineering is on for the folder.
- Repos, then groups, then parts, one level per click; a trail goes back. Repos sort by name, ignoring case, with those that have no build file last.
- Section sources run in a new index process, a `utilityProcess` with its own plugin hosts, as Internals §2 says, so a scan never freezes main. A full scan of the team's 16 repos takes about 1.4 s.
- Still to come: the model's proposed names and merges, with Accept and Rename (20.6, 20.6a), "unreviewed" on new parts (20.6b), and a rescan by watcher instead of the Rescan button (20.8).

## Watching repos (20.8)

- One recursive watcher per repo, in the index process, started the first time the system is read. A change matters when it is a build file or a `.ts` or `.py` file (a CDK app names stacks) outside `node_modules`, `cdk.out` and dot-folders; the rest of the tree is ignored.
- After 300 ms of quiet the index process tells main, main tells the windows with that folder open, and the System tab reads the system again; a rename shows in under a second.
- Section sources may now watch: `SectionSource.watch(folder, onChange)` returns a stop. A source whose plugin is switched off stops watching.
- Symbols in the SQLite cache move to group 22, where edges first need them.

## Claude names the groups (20.6)

- When the System tab first reads groups Claude hasn't seen, main asks the person's own agent once: a fresh session outside any thread, no tools (every permission ask refused), closed after one answer (`Threads.askOnce`). On the team's two biggest repos it took 17 s.
- Claude gets each group's repo, own name, the groups it sits in, and up to 40 part names. It replies with JSON: a name, and sibling groups to merge. A name given as a path keeps its last step; a merge across levels is dropped.
- Every group asked about is written as a proposal, so none is asked twice. A proposal that keeps the rule's name and merges nothing is settled at once, so the person sees only real suggestions.
- The person answers on the group's box: Accept, Rename or Keep (20.6a). Any group can be renamed. Answers are lines in `.anur/system/review.jsonl`, keyed by the group's section ID, applied over the rule's groups by the engineering plugin, so regrouping never mints IDs.
- Parts the person hasn't seen say "unreviewed" (20.6b). Accepting or renaming a group counts its parts as seen; "Mark N reviewed" does so for a level.
- A failed ask, such as no sign-in, says why with Try again, and isn't retried on its own.

## The change report, headless (21.2, 21.3a)

- Task boundaries come from Claude Code's own hooks: `anur-system hook` runs on `UserPromptSubmit` and `Stop`, reading the hook's JSON on stdin. It always exits 0, so a hook never fails the agent.
- At a prompt, every repo in the opened folder is marked: its HEAD, and each dirty file kept as a blob. At Stop each repo is compared with the mark, so only what changed during the task counts: commits made during it, files left uncommitted, new and deleted files, in any repo, not just the session's own. A file already dirty and untouched is not the task's.
- A Stop that changed nothing writes no report. Reports go to `.anur/tasks/<id>.json` in the opened folder: the outermost folder holding `.anur/` below the home folder, so a repo inside a folder of repos reports to that folder.
- Categories by rule, the first that matches of data, auth, calls, UI, else other. Data: migrations, schema and model folders, `.sql`, `.prisma`, and added lines that create or alter tables or columns. Auth: paths naming auth, session, token, login, OAuth, JWT or permissions, and imports of them. Calls: added HTTP-client calls (fetch, axios, got, requests, httpx, http.request and the like), until edges arrive. UI: `.tsx`, `.jsx`, `.css` and the like.
- Each line names its repo, its part (the nearest build file's folder; a package over the CDK stacks beside it), the file, and the first changed line and its text.
- Still to come in group 21: the report in the app's task tab with at most three lines before "more", Claude's choices from its own report, and putting the hook into Claude Code.

## The change report in the app (21.3, 21.4)

- The hooks ship as Anur's own Claude Code plugin, `anur`, in a local marketplace (`anur-app`) that Anur keeps in its app folder; Claude Code reads it in place. Settings → Plugins → "Task reports in Claude Code" adds it at user scope through `claude plugin marketplace add` and `claude plugin install`, and Remove takes both away. Anur never edits Claude Code's settings itself, and a launch rewrites plugin files that no longer match the app.
- A shell guard runs first: outside folders holding `.anur/` (below the home folder) it drains stdin and exits, so prompts elsewhere cost a few milliseconds.
- The prompt hook adds one line of context asking Claude to end a task with "Choices:" and a bullet per choice nobody asked for; the Stop hook reads that list from the transcript's last reply. Nothing is inferred: no list, no choices. On a real `claude -p` task, Claude listed two.
- A report's line points at the first added line with words, not a blank one.
- The System tab lists the five newest reports; one opens in its own tab, `anur:task/<id>`, titled "Task report" in the path row. The tab shows at most three items before "more", ranked data, auth, calls, the agent's choices, UI, other, each with its file and line. With no decisions, it shows the same.
- Tried on the team's own `~/workspace` (24 repos) before adding the plugin there. Two fixes came of it. A dirty path that isn't a regular file, such as a linked `node_modules`, is no longer hashed, and a repo git can't read is marked by HEAD alone instead of failing the others. And repos are marked eight at a time, asynchronously: a mark took 2.4 s one repo after another, and 0.42 s in parallel, which matters because Claude Code waits for the prompt hook.
- While Claude names the groups, the tab shows a thin bar that moves without a percentage, since the answer arrives whole, and the seconds since the ask began, sent from main so a tab opened mid-ask counts right. Reduced motion shows a still bar.

## Offering Engineering (group 20)

- A folder that opens with Engineering off and holds code repos gets a card, once: "This folder holds N code repos", Turn on or Not now, remembered per folder on this device. A repo counts as code when a build file sits at its root or one folder down, so a vault that is a git repo of notes never gets the card; the count stops at depth 3 and 400 ms (3 ms on the team's 24 repos).
- Turn on switches Engineering on for the folder and opens the System tab. When task reports aren't in Claude Code yet, a second step asks for that on its own, since it changes the person's Claude Code for the whole Mac.
- Switching Engineering on in Settings also closes Settings and opens the System tab, and a folder that opens with Engineering on starts on its System tab.
- "Task reports in Claude Code" is labelled as for this Mac, since it isn't per folder like the switch above it.
- "Mark all N reviewed" shows on the top level too.

## Edges between repos (group 22)

- One detector first: HTTP. Routes come from Express-style routers, Flask and FastAPI decorators, CDK `addResource` chains, and nested route trees of `base_path="x"` with `children=[…]` (how the team's PiAuthService declares its API). Calls come from fetch, axios, got, `requests`, `httpx`, and Amplify's `get/post/put/del({ path })` in files importing `aws-amplify/api` (how the team's app calls it). Both are read with `git grep` over tracked source, so ignored output never counts, and test files and harnesses are left out.
- A call matches a route segment by segment, a parameter matching any one segment. It resolves only to another repo. One repo declaring the route makes the edge "found", with the call's file and line and the route's; several make each "guessed".
- An edge's ID is consumer, provider, kind and route, so hiding or confirming it holds across rescans; those choices are lines in `.anur/system/review.jsonl`.
- A host no repo serves is an outside service, such as Stripe or Google; "not cloned" only when it shares a domain with a host one of our repos serves by a CDK domain. A `.env.example` names hosts a repo calls, not ones it serves, so it isn't read for that.
- The plugin API's edge detector now returns the whole folder's edges, with what it misses, since a call is only resolved across repos.
- The System tab lists "Lines between repos" by repo pair, with Confirm and Hide, hidden ones folded away, and what the detector misses.
- The report's calls come from edges: a changed file holding a call says what it calls. It names every call in the file, not only the changed lines, for now.
- Anur's own questions to the agent, such as naming groups, carry a mark, and the hook skips them: they aren't tasks.
- On the team's `~/workspace`: 67 found edges from PiTrade to PiAuthService and 5 outside services, none guessed, in 1.7 s.

## Less by hand in the System tab

- Ask only when unsure. A found edge needs nothing from the person: no Confirm; Hide sits behind a "⋯" for the rare wrong line. A guessed edge, where several repos declare the route, asks one question, "Is it X?"; Yes keeps it and hides the other candidates.
- Claude's group names and merges apply on their own: a group name is only a view, never an ID, and any group can be renamed on hover. Accept, Keep, "unreviewed" counts and Mark reviewed are gone.
- One system per GitHub owner: when a folder holds repos of several owners, the top level is a box per owner (pitrade-official, HiAnur…), "No remote" last; a map will be drawn per owner.
- "Choose repos" lists every repo found; one left out isn't scanned, watched, marked for tasks or joined by edges, saved per folder in `.anur/system/review.jsonl`.
- Main keeps each folder's last read until a watcher or the review changes it, and the tab draws its last read at once, so switching back to System no longer shows "Reading the repos…".

## The system as a map (24.4)

- The System tab draws each system as a map: repos as frames, joined by the edges found in code, one line per pair of boxes with its count ("67 calls") or its one route. With several GitHub owners, the top level is the owners and each owner's system is its own map.
- Callers sit left of what they call, by the longest chain of calls; an outside service sits in the column right of its caller, under that column's repos, so no line runs behind a box; repos with no lines sit in a row underneath.
- A click on a repo or group opens it in place: its groups and parts inside the frame, lines moving to the part that calls or serves when the code says which, and everything not joined to it grey. A click on a line opens its calls in the list below.
- The layout is a pure function of the sections, the edges and what's open, so the same code always draws the same map. It scales down to fit the pane's width, never up.
- Known limit: when a repo's CDK stacks share one `cdk.json`, a route can't yet be tied to one stack, so the line ends on the repo; reading CDK (22.6) fixes it.

## AWS resources and their links (22.6, early)

- The engineering plugin reads AWS resources from CDK source, in TypeScript and Python, by AWS's own constructs: Lambdas, tables, queues, topics and buckets created or imported, grants, event sources and environment references, following a stack's props through the app file. Any CDK team's code reads the same way; nothing is specific to one team.
- A resource is joined across repos by its physical name: the repo that creates it owns it. A resource imported but created in no repo here is a "not cloned" stub.
- A string in one repo equal to a resource another repo creates (six characters or more, with a capital) is a guessed link, with that line as evidence. It catches names passed through a team's own config, such as an API whose route config names the Lambdas it invokes.
- A guessed line never asks anything: it's drawn faint and dashed, with why on hover, and the list says "guessed".
- Resources sit inside their stack on the map; opening a stack shows them with their links. More than three outside ends of one kind fold into one box. A lone line's name shows on hover; counts print.
- On the team's workspace: 338 resources and 436 links in 1.9 s, among them PiDataServiceProcessor's Lambdas writing the Copying table PiTradingClientNodeJS creates (24 found) and PiAuthService naming 51 of PiTradingClientNodeJS's Lambdas (guessed).
- The `base_path` route-tree rule stays, marked Partly in docs/what-anur-reads.md, until links proposed by Claude with checked evidence replace it; removing it now would lose the 67 found PiTrade → PiAuthService calls.

## The System tab opens at once, and its map has room

- Each read of a folder's system is saved in `.anur/system/last-read.json` (written beside, then renamed). On launch the tab draws the saved read at once, with "Updating…" beside Rescan, while a fresh read runs; the fresh one replaces it when it finishes. Only a folder's first open shows "Reading the repos…".
- Opened frames join the trail (pitrade-official › PiDataServiceProcessor › Storage): a crumb goes back to that level, and Esc closes the frame opened last.
- The map takes the tab's height and scrolls both ways inside; frames have wider gaps, so lines run between boxes.

## The system is a map, opened like a doc

- No ribbon icon for the system. With Engineering on, the files panel's first row is "System", and ⌘K has "Open the system map"; it opens in a tab like a doc.
- The system has no page, so its tab is map only: the Map / Page switch shows Map on and Page greyed, saying why.
- What a doc's tab shows in Think, the system shows in the right sidebar: recent tasks, the calls of a line clicked on the map with their files and lines, and Choose repos. The map has the whole centre.
- The lines are drawn on the map, so no list repeats them: a click on a line opens a card beside it with its calls or links, each with where it was found and Hide. Recent task reports sit under System in the files panel.
- The right sidebar is kept for the agent on the map, which comes next.
- Engineering is on exactly when a folder holds code repos, read each time it opens: no switch, no notice, no Undo (2026-11-19, replacing the notice). Task reports are added to Claude Code with `/anur`, from one "Use Anur from Claude Code" card, since both change Claude Code for the whole Mac; Settings → Plugins keeps the button.

## One restart lands on the newest version

- A downloaded update doesn't stop the checks: every 30 minutes, and for up to 2 seconds on Restart, Anur looks for a newer one and replaces it (2026-11-22). Two releases in a day meant two restarts.
- From the click, the button says each step: Checking…, Downloading… 40%, Setting up…, Restarting…. A replacement nobody asked for stays unseen.
- Restart never depends on the network: no answer, or a failed download, restarts into the version already waiting.
- "Ready" means the Mac installer holds the update. electron-updater says downloaded earlier, and a restart then would install the older one under the newer one's notes.
- The installer is given one local feed address per run (`squirrel-feed.ts`). electron-updater gives a new one per download, and Squirrel.Mac then deletes the update it was holding.

## Anur ships for Apple silicon only (2026-12-01)

- The release builds for Apple silicon, not a universal app (Harshit, 2026-12-01): most Macs are Apple silicon now, and a universal app was twice the download. The DMG went from 232 MB to 124 MB, the update zip from 157 MB to 122 MB.
- The release files are named `-arm64`, so an Intel Mac's updater (electron-updater) finds no file for it and keeps the version it has, rather than installing one it can't run.
- The DMG is LZFSE (`ULFO`), about 10% smaller than the default zlib; it opens on macOS 10.11 and later.
- The app's code is minified (`electron.vite.config.ts`): 30 MB down to 18 MB. Stack traces in the logs show short names.

## Homebrew: our own tap, a cask (2026-12-11)

- `brew install hianur/tap/anur` installs the signed DMG through a cask in our own public tap, `HiAnur/homebrew-tap` (Harshit, 2026-12-11). Homebrew's official list comes later, once Anur meets its notability bar; its bot would then follow our feed and the tap retires.
- The release writes the whole cask (`src/shared/brew-cask.ts`) after the Mac app is out. A failure there doesn't stop the rest, as with Windows.
- The cask names the versioned DMG, not `mac/Anur.dmg`, which changes every release and would stop matching its sha256.
- `auto_updates true`: Anur updates itself, so `brew upgrade` leaves it alone unless given `--greedy`.
- Homebrew 7 asks people to trust a tap that isn't Homebrew's own. A named install (`brew install hianur/tap/anur`) still goes through, with a note; other commands on the cask want `brew trust hianur/tap` first.
- No pip or npm package: they install into a language's environment, not a Mac app into Applications.

## The map on the web reuses the desktop's map

- `packages/web` is one map in the browser and `packages/helper` runs the person's own Claude Code on their Mac (2026-11-22, a demo). No account and no server of ours: the page is static.
- The page imports the map from `packages/desktop` through `src/shared.ts` and `src/shared-ui.ts`, and answers `window.anur` itself. The map's edits are in `layout/map-edits.ts`, used by both. These move to `packages/map` before the web map ships.
- The page is the only writer of its map: the agent's tools are carried out there, each call one undo step, all of it or none.
- The helper answers one origin holding a one-time code or the token it was traded for, checks the Host, and resumes only sessions it made. Any website can reach a loopback port.
- The agent works at full power, as on the Mac (Harshit, 2026-12-04; was the map's tools only): the person's own tools, connectors, settings and skills, the map's tools beside them, and the mode picked under the Ask box deciding what asks first, as in Claude Code. Manual's prompts are relayed to the page and answered there, each saying what the tool would do (who an email goes to). Agents act with no approvals beyond the mode picked.
- The web map runs the desktop's side chat (`Think`), its run logic and its prompts (2026-12-04): the page answers the chat's requests in `bridge.ts` from its own threads, kept in the desktop's `ThreadItem` shapes, and `@anur/core`'s `runs` holds the prompts and what a run's report means for both. What needs a disk (files, past chats, findings, links, history) is answered as nothing and hidden.
- Threads and options are the desktop's (2026-11-22): the page hands its threads to `MapView` as `ThreadView`s, so options hang on the map as they do in the app. Each thread has its own session.
- The helper runs the installed `claude` directly, not the Agent SDK, and never reads or passes on a sign-in.
- The page allows no outside images or requests, so what an agent writes can't send the map anywhere.
- The page is hosted on AWS Amplify from the `web-live` branch, with no password (2026-11-22). Merging to main never deploys it.
- Only people a founder approved get into the hosted page (2026-11-24, Duy's call). A visitor joins the waitlist on the page; a founder approves or denies at admin.heyanur.ai, signed in with Google; approving emails the person one link, and that link is what lets a browser in. Still no account: Duy chose a personal link over signing in, knowing a forwarded link lets a friend in too.
  - The link is kept in the browser and checked on every load, so Deny or a newer link ends it. With no answer from the server, a browser already let in stays in: the map itself needs no server of ours.
  - The waitlist, its emails and the admin page are in HeyAnurAI/AnurService, not HiAnur/AnurService: it already had the waitlist, email sending out of AWS's sandbox, Google sign-in and the heyanur.ai domain.
  - The check runs in the page, so it keeps out people without a link, not someone who reads the page's code. The map holds nothing of ours to guard; a real lock means serving the page from behind a check, when that matters.
  - A page served from this Mac keeps nobody out.
- You get Anur by being approved from the waitlist (2026-11-25, Duy's call). heyanur.ai has no Download button, only the waitlist box; approving emails the Mac and Windows downloads along with the person's map link. One waitlist for both: a sign-up on heyanur.ai or on the map page lands on the same list.
  - The files stay at their public addresses on `apps.heyanur.ai`, because the Mac app's updates read them there. A forwarded email still lets a friend download; Duy accepted that, as he did for the map's link.
- People connect their agent with **Anur Connect** (2026-11-22), a menu-bar app downloaded from the first screen, not a terminal command. Not "Anur Helper": that's the name of every Electron app's own helper processes. It's Swift around the same helper, packed with an official Node; universal, about 113 MB as a disk image.
- The page says "your agent" wherever any agent would do, and names one only as a fact or a step (which is connected, which to install, which sign-in runs), from what the helper found (2026-11-22).

## Usage events (2026-11-22)

- **Anur counts how it is used, on by default**: about 15 events (app opened, map edits and tools, threads, choices, notices) from the Mac app and the web map, to see how the first ~10 people use it. A switch turns it off: Settings on the Mac, the ⋯ menu on the web (2026-11-23, Harshit's call; it had no switch the day before). Before outside users: say so in the privacy policy, and check whether on by default holds for the EU.
- **Anonymous and content-free**: each install is a Cognito guest identity, never a person's name or email; props are labels and counts. Why: the events are for what gets used, and nothing more is needed for that.
- **One shared services package**: `packages/services` holds the AWS layer, the guest API and the queue, so both apps send the same way. AWS SDK v3, not Amplify: one client that runs in the browser and in Electron's main.
- **Dev and release apart by channel**, not by account: see HiAnur/AnurService's decisions.
- **Events go straight to PostHog** (2026-12-10, Harshit: free, no backend in between). The apps post batches to PostHog US (project 805960) with its public project key; the queue, batching and the switch stay in `packages/services`. Each event carries `platform`, `app_version`, `channel` and the run's `session`; who it is about is the install's own id on the Mac, the signed-in person or the browser's id on the web; with sharing on, the person's name goes too (on the web, from their sign-in). Bug reports still go through AnurService.
- **Perf events go even with sharing off** (Harshit): `perf.search` (meaning answered within its second, or the words alone), `perf.turn` (first words and whole turn, with the agent, model, mode, effort and purpose it ran on, on the Mac and the web), `perf.hear` and `perf.voice_turn` (quiet to first sound, and its parts). Times and labels only, and never with the person's name; the Share usage data row says so. `perf.turn` also says how the turn ended (done, error, stopped) and, on the Mac, the tokens it used, of them cached, and the context after it (2026-12-10; on the web too since Anur Connect passes the agent's `usage` and `context` reports to the page). It also says where the time went: tool calls (how many, their time with overlaps once, when the first began), the rest as `think_ms`, and the context the turn started from (Mac and web). Errors nothing caught (Mac main, Mac window, web map) go to PostHog's error tracking as `$exception`, with paths, quoted text and email addresses scrubbed out first and at most 3 of one error and 30 in all a run; like perf events they go with sharing off.
- **Voice and website tabs are usage events** (2026-12-10): `voice.started`, `voice.ended` (how long, how many replies), `web_tab.opened` (from a link, or by a website), `web_tab.signins_brought` (how many sites) and `web_tab.signed_out`. Never a site's address or name.

## Bug reports (2026-11-23)

- **Help ▸ Report a Bug… (⌥⌘B) and the bug button in the left bar, above Plugins, on the Mac; ⋯ ▸ Report a bug on the web**: one optional line for what the person expected, then everything that's sent, each with Look. Why: map bugs need the state before and after, which a person can't describe in a line.
- **What's sent**: a screenshot of the window as it was when Report was chosen (the Mac only; a browser would ask first), the doc and its map as drawn, the map's last 30 steps with the boxes before and after each, the doc's threads, the app and machine, and the recent log. Nothing outside the listed rows goes.
- **Content, unlike usage events**: a report carries doc text and threads, because the person sees exactly what's sent and sends it. Usage events stay content-free. Before outside users: say so in the privacy policy.
- **Kept 30 days**: the bundle goes straight to S3 with a presigned POST from AnurService's `POST /reports`, never through the API, and both it and its row are deleted after 30 days. The dialog says so.

## Anur on Windows (2026-11-24)

- **One code, two builds**: the Mac app and the Windows app are the same Electron app. What differs is switched by the system it runs on, and each such switch takes the system as an argument so both sides are tested anywhere. Why: a second code base would drift.
- **A thread on Windows runs its commands in Git's bash, with PowerShell off**: Anur starts Claude Code with `CLAUDE_CODE_GIT_BASH_PATH` set and `CLAUDE_CODE_USE_POWERSHELL_TOOL=0`, the hook refuses a PowerShell call, and without Git for Windows a thread says so instead of starting. Why: the hook reads a command as bash does, and would miss what the same words mean in PowerShell; a guard that reads one shell must not face two.
- **The hook is the app itself, with no shell around it**: on Windows a hook is `Anur.exe` with the script as its argument, and it runs as Node because the agent Anur started carries `ELECTRON_RUN_AS_NODE`. The Mac keeps `/usr/bin/env`. Why: Windows has no `env`, and Claude Code runs a hook's program there without a shell only when it is a real `.exe`.
- **Paths in three forms are one path**: `C:\Users\ana`, `C:/Users/ana` and bash's `/c/Users/ana` are compared in one form, in the hook and in deny rules, which Claude Code writes as `//c/Users/ana/**`.
- **Anur's tools are reached over a named pipe**, named at random, in place of the socket file. Windows lets only the account that made a pipe write to it, and every request still carries its token.
- **An agent that isn't on the computer is said as that, with its install page** (2026-11-25, Duy, from a Windows report: the chat said "Turn on an agent" and led to a switch that couldn't be turned on). The chat, a new doc, Settings → Agents and the status bar say "You don't have Claude Code installed."; Install Claude Code opens Claude's Quickstart page in the browser and stands where the switch will be. On the Windows branch they each show one Connect Claude Code button instead, and connecting lives in one Connect window with three numbered steps: install (the PowerShell line `irm https://claude.ai/install.ps1 | iex` with Copy; elsewhere the install page), sign in, start asking (2026-11-28, Duy: "i thought u connect and have steps", after the line sat in the chat card on 2026-11-26). Anur ticks each step itself: it looks for Claude Code every 3 seconds while the window is open, and tells every window when Claude Code appears or goes. Mockup: https://claude.ai/artifact/KAzhtDSN8MCbEKmjp6fgx9. Anur looks again when its window comes back to the front, so nothing is restarted. Signing in stays in Anur's own card, never "in a terminal".
- **Claude Code is looked for where its installers put it, by name**, as well as on the PATH: `.local\bin` and WinGet's Links folder. Why: Anur keeps the PATH it was opened with, so one installed while Anur is open isn't on it. An npm copy (`claude.cmd`) is named as one Anur can't run, never started. The log says where it was found, or every place looked, once per change.
- **Off on Windows for now**: every agent but Claude Code (Anur doesn't look for Kiro, Grok, OpenCode or Copilot there. Kiro's and Copilot's guards are shell lines the agent runs itself. Grok's and OpenCode's start Anur's hook as a program, as Claude Code's does, so they are the nearer two; but Anur's guard reads a command as bash does, and each would first need showing, on Windows, that its commands run in Git's bash and never PowerShell, as Claude Code's are made to), the task hooks (the same), Undo for a doc moved to the Recycle Bin, files pasted from Explorer, iCloud's checks, and Anur Connect (a Mac app). A Claude export is read with Windows' own `tar` (2026-12-08, run on the test computer). Search by meaning packs Windows' own ONNX library, and beside it five files of Microsoft's Visual C++ runtime, which the library needs and a clean Windows doesn't have (`packages/desktop/build/vcruntime/`, Windows installer only). On the test computer the installed app's library loaded the model.
- **Shortcuts**: written once with the Mac's signs (⌘⇧M); `keyLabel` in `renderer/src/keys.ts` shows them as Ctrl, Alt and Shift on Windows, and `modHeld` is the key a shortcut listens for (⌘ on a Mac, Ctrl elsewhere). A new hint goes through `keyLabel`.
- **Windows has its own feed, and is released with the Mac** (2026-12-08, Harshit: "we support it from `main` branch itself"; reverses the separate branch of 2026-11-24): the Windows code lives in `main`, and `pnpm release` builds the installer on the Mac after the Mac app, at the same version, and uploads it, each version's file and `latest.yml` to `apps.heyanur.ai/windows/`, where a Windows app looks for updates. Why: on its own branch Windows fell 19 versions behind in 11 days, and every join was done by hand. The reason for the branch, two AWS accounts, went when both moved to `anur-releases`. A failed Windows build never holds the Mac release back. Before outside users: a signing certificate, or Windows warns before running the installer.

## Websites in Anur's tabs (2026-12-09)

- **Settings → Browser, its own section, → Open links in: Your browser or Anur** (Harshit). Your browser is the default. With Anur, a link in a doc, a map box or a tracker issue opens in a new Anur tab, named for its site, with back, forward, reload, the address and the Mac browser's own icon to open it there (`main/web/web-tabs.ts`, `regions/BrowserView.tsx`). Sign-in, install and plugin links always open in the Mac's browser.
- **Anur keeps its own page history, not the Mac browser's** (Harshit, 2026-12-12): pages opened in Anur's tabs, with their titles, in `web-history.json` in app support, 1,000 at most, one person's on this Mac, never in a folder or sent. A link from a doc goes in only once it's clicked and opens. Reading Chrome's or Safari's history was turned down: it is everything the person ever browsed, needs macOS to let Anur into the browser's folder, and helps only one browser. Every web tab's address bar offers it as you type, as Chrome's does; New URL on +'s menu (held or right-clicked, only when links open in Anur) opens a new tab with that bar empty and focused.
- **Agents use Anur's browser only behind a switch** (Harshit, 2026-12-12): Settings → Browser → Let agents use Anur's browser, off by default. Off, no session lists the browser's tools, so they cost an agent nothing; on, a chat that starts gets them (a terminal agent at once, from the file Anur rewrites), and each call checks the switch again. The first is `anur_web_open`: a page opens in a new tab behind the one in front, never moving the person (`threads.md`), and only http and https. A chat's pages share a tab group named for the chat, in a colour of its own, as Claude in Chrome groups its tabs (Harshit, 2026-12-12): the group knows its chat by id, so it outlives the chat and takes its later pages; another chat gets its own group, even for a page already open; a terminal agent's pages share one group, Claude Code; the group's name follows the chat's until the person renames it. Groups are where a chat's reach will end once agents read and act on pages: a chat works only on its own group's tabs, and dragging a tab out hands it back to the person. Web tabs keep their page while they're behind (2026-12-12, Harshit): every tab in an agent's group, the one in front, and the person's 4 most recently shown stay mounted and hidden (`layout/web-alive.ts`); older ones unload and reload when shown, as a browser discards tabs. Not all of them: each is a whole browser process. Doc tabs are kept too, by their own rule ("Doc tabs keep their page and map while behind"). An agent reads its pages with `anur_web_read` (2026-12-12), under the same switch: only those in its own chat's group (a tab dragged in is handed over), as text read in a world of Anur's own so the page's scripts can't change it, cut at 30,000 characters with `from` to read on, or as a screenshot. The window tells main which kept page is whose (`web:pages`), and main reads only a webview that window hosts in the web session. A page behind isn't drawn, so for a screenshot the window draws it for a moment out of sight: under the tab in front, or under the whole app (`web:wake`). An agent acts on its pages with `anur_web_act` (2026-12-12), one tool with its actions a field to stay short: click, type, press a key, scroll, go to an address, back, forward, reload, on the elements `anur_web_read` numbers (`as: elements`); each action answers with the page's elements again, so the next needs no read. Clicks and keys go in as a person's, through Chromium's DevTools protocol, attached for the action only: Electron's own input events are dropped by a page behind. Keys need a focused page, so for one the page takes the focus for the action and whatever had it gets it back; no action leaves the person's focus in a page behind. Anur doesn't type into password fields or pick files for an agent: the person does. After an action the page stays drawn until it has stopped changing (400 ms still, 0.8 to 4 s), as an app like GitHub's draws its update on a frame and a page behind gets none; the element list walks into open shadow roots, where web components such as MDN's keep their fields; and an agent picks among its pages by where each is now. Tried on npm, GitHub and MDN (2026-12-12), then on Linear and Gmail signed in, read-only (Harshit's go-ahead, 2026-12-12): search and open an issue, search and open an email. From Gmail: only a control the browser disables is refused, never one marked `aria-disabled` (Gmail's folded search is, and opens on a click); and rows in a grid or tree grid, and options in a list box, are elements, as inboxes and tables draw their rows. All three web tools stay behind tool search (Harshit, 2026-12-12): one lookup a chat, never a cost on every turn; the agent's own browser tools (Claude in Chrome) stay as they are. A chat started on a website's tab is about that page, so the tab joins the chat's group as if its agent had opened it (Harshit, 2026-12-13, after a Kiro chat started on a Linear tab was told the page was open and then told by `anur_web_read` that it had none); a tab already in a group, or pinned, stays where the person put it. A page opened in the last 10 seconds is read once it has stopped changing, as Linear shows "Loading…" after its load event. A focusable box with a text cursor is a textbox, named by the hint inside it, since an editor like Linear's comment box only appears once it has focus; `type` goes to whatever has the focus once that settles, and refuses, typing nothing, when that takes no text (it had reported "Typed into" a button). Whatever the element list misses, an agent can still reach (Harshit, 2026-12-13): `click` and `type` take x and y, a point on its last screenshot, instead of a number, as Claude in Chrome clicks; a screenshot is at the page's own size, so its pixels are where the click lands. A point keeps the same limits: nothing disabled, no file picker, no password field, and typing only once a field has taken the focus. Rather than a rule per site for the list.
- **Sign-ins are made in the tab, or brought in from Chrome for sites the person ticks** (Harshit). A site's own login page shows as it is, with no Anur line about it. Signed-in sites is one row ("14 sites. Your sign-ins stay on this Mac.") whose Manage… opens a list to search and tick, to sign out of the ticked ones; a long list never fills Settings. Bring in… lists a Chrome profile's sites by name, read from a copy of its cookie store with nothing decrypted, so macOS asks nothing; only Bring in reads Chrome's Keychain password, and the sheet says first why macOS will ask ("The macOS prompt is fine as long as the person knows why they clicked", Harshit). The prompt names `security`, the Mac's own tool that reads it (`main/web/chrome.ts`). Chrome only for now; Arc, Brave and Edge keep theirs the same way. From macOS 27 the system blocks one app reading another's data, with no prompt, so Bring in first asks the person to open Chrome's folder in the Mac's own file picker (Continue, then Open), which lets Anur read it until it quits; Full Disk Access is never asked for (Harshit, 2026-12-09; Firefox does the same, Mozilla bug 2087802).
- **A website runs in a `<webview>` in its own session, `persist:web`, with none of Anur**: main forces the session, no preload, no Node and a sandbox on every webview, takes only http(s), and grants no camera, microphone, location or notifications. A link the site opens in a new tab becomes a new Anur tab; a sign-in popup (Google, Slack) gets a small window of its own in the same session, so it can answer its opener. Its sign-ins are never synced or shared.
- **Its chat is about the page**: the chip says the site and the menu "This page"; the agent is told the address, to read it there (Claude Code reads it with WebFetch, signed out).
- **A chat started on a website is private for good** (Harshit: the page may hold the person's own data): its lock is shut and can't be clicked, Make public isn't offered, and main refuses it (`privateLocked`, a `private-locked` file in the chat's private folder). It's not tied to websites: any place that may hold the person's own data can start chats this way (Harshit asked for it to be reusable).
- Not yet: a webview reloads when its tab is shown again, and the tab keeps the address it opened on, not where the page went. "Signed-in" means the site still holds a cookie, so a site visited but not signed in can be listed. Agent tools that work in the tab come later.

## Tabs work as Chrome's do (2026-12-10)

- **Pins, groups and the keys work as in Chrome** (Harshit asked; he picked the shortcuts and menu items below, and asked that pins and groups be thought through as a person uses them). `layout/tabs.ts`, `regions/TabBar.tsx`.
- **A pin shows its doc's first letter on a colour taken from its name**, not one doc icon for every pin, so pins tell apart as Chrome's favicons do. Not the site's favicon: the page loads no pictures from the network.
- **Dragging a tab among the pins pins it, and dragging a pin past them unpins it.** A group drags by its name, all its tabs with it, and never lands inside another group.
- **⌘-click and ⇧-click pick several tabs**; the right-click menu then pins, groups or closes them all (Add N tabs to new group).
- **⌘⇧T reopens what was closed, latest first**, where it stood: pinned, or in its group, made again if it went. A close of several (others, to the left or right, a group) comes back as one. Kept for the window's life, never saved; a tab closed because its doc was deleted isn't offered.
- **⌘1 to ⌘8 show that tab on show, ⌘9 the last**, even while typing.
- **⌘-click on Back or Forward opens that step in a new tab, as in Chrome** (Harshit, 2026-12-13): behind the one in front, with the tab's whole history so it can go back and on from there; ⌘⇧-click brings it to the front, and a middle-click opens it behind. The doc header's arrows only (`stepInNewTab` in `layout/tabs.ts`); a website's own bar doesn't yet, since its history is the page's, not the tab's.
- **The tab menu adds Duplicate tab, Close tabs to the left, and Copy path and Reveal in Finder** (Copy link for a website).
- **Renaming a group picks its old name**, so typing replaces it; Return and Esc stop at the field. Found by hand: Return there also added a box on the map behind it.
- **A doc opened from outside Anur opens in a tab of its own** (Harshit, 2026-12-13): an anur:// link, a file from Finder, or a terminal agent's file from outside the open folder goes to the tab already showing that doc, else the empty tab in front, else a new tab, as a browser opens a link from another app (`openFromOutside` in `layout/tabs.ts`). It never takes the place of the doc in front. An agent asking to show a doc in the open folder still opens it in the tab in front; the same `outside` flag on `app:open-doc` would change that.
- Not done: double-clicking the empty bar for a new tab. That space drags the window, and on a Mac a double-click there zooms it, which Chrome does too.

## Two tabs on one doc keep their own place (2026-12-10)

- **Each tab keeps its own scroll and cursor on the Page, and its own pan and zoom on the Map**, even on the same doc (Harshit: scrolling one tab scrolled its twin). A tab new to the doc (a duplicate, a link opened beside) starts where the doc already is.
- **The Page keeps one editor per doc and swaps its place between tabs** (`editor/Page.tsx`, the effect on `viewKey`): it is not rebuilt per tab, which would drop undo and could reopen it on text older than what's typed. A doc renamed in its tab keeps its place.
- **The Map is drawn afresh for each tab** (`key` is the tab and the doc) and keeps its place under the tab and doc (`placeKey`), and under the doc alone as its latest. The web map, with no tabs, keeps it by doc as before.
- **Every other file view keeps its place the same way** (Harshit, 2026-12-10): by tab and file, and by the file as its latest, so a new tab opens where it was (`layout/view-places.ts`, kept while Anur runs, as the map's). A drawing keeps Excalidraw's pan and zoom; an HTML page its scroll, read and set from outside it by main (`page:place`), so the file never changes. **A new file view goes inside `KeepsScroll`** (as images are) and keeps whatever scrolls in it; one that moves some other way keeps its own, under its own `kind`.
- **The files panel lists every file but code** (Harshit, 2026-12-13): a deck, a spreadsheet, text, fonts, a zip, anything with an ending that isn't source code, config, data or build output (`CODE_EXTS` in `main/folder/list-docs.ts`), so a repo's panel is still its writing and not its code. Files Anur shows (images, PDFs, media, canvases, HTML) open in a tab; every other one opens in its default app, as PowerPoint opens a `.pptx`. Files with no ending (`Makefile`, `LICENSE`) stay out. Before, only the kinds Obsidian shows were listed, and a `.pptx` in a vault never appeared.
- **Drawings are listed in the files panel** as files that open in their tab, Obsidian's `.excalidraw.md` too (reverses #286's hiding them). No setting to hide file types: there never was one, and none is needed.

## Doc tabs keep their page and map while behind (2026-12-12)

- **The 3 most recently shown docs keep their page and map mounted, hidden, the one in front among them** (Harshit, after web tabs got the same, #866): switching back is instant, with nothing read and nothing rebuilt, and each keeps its scroll, cursor, map and undo history (`layout/doc-alive.ts`). The most recent, not the neighbours left and right: people go back and forth between a few tabs that are rarely side by side. 3 is a starting number, not measured; a page is a few MB. Tabs on one doc share one page, as before; its map is still drawn per tab. Older docs close and open again when shown, as before.
- **A page behind another tab stands down** (`editor/Page.tsx` `shown`): it follows its file (main watches every kept doc, `DocWatcher`, and stops when the window says it no longer keeps it, `doc:kept`), but writes nothing. What was typed saves as it goes behind; after that its saver is held (`Autosaver.hold`), it applies no edits as they land, and it leaves a run's status, a revert, relinking and a restore to main, which writes a doc that isn't the open one itself. So the rule holds: only the open doc's editor writes the file. It takes no focus and doesn't answer the camera (`dropCamera`), Think or History. Back in front, it tells main it's the open doc (`doc:shown`, nothing read; a doc main stopped watching, as after a move, is read again) and lands what came meanwhile. When what's in front is no doc (a web page, the Chats, My tasks or Decisions view, the system map, an image, a task), the window tells main so (`doc:shown` with no path): no doc is open, so main lands an agent's edits in Auto in their files itself, and Use all goes to main, rather than both waiting on a page that stands down (2026-12-13: a whole-space chat opened from Chats kept every edit as a proposal, and Use all stayed on Using…).
- **A doc moved outside Anur keeps its chats** (2026-12-13: an agent's `mv` left a strategy doc's two chats on a path that was gone). A move in Anur says where the doc went; one made by an agent's shell, Finder or Obsidian doesn't, so the folder's watch finds it among the docs gone and the docs new in one look (`folder/outside-moves.ts`): the new one has the text Anur last saved of the gone one, else the same file name with no other gone or new doc sharing it, else the same place under a folder already seen to move. Only a one-to-one match counts; anything else stays a new doc, since a wrong pair would give one doc another's chats. The doc keeps its ID, so its chats, history and layout follow it; an ID its new path was given meanwhile gives way, unless that ID has chats of its own (a doc moved back onto its old place). Its tabs, bookmarks and the page on screen follow it (`docs:moved`), and broken links are offered to be written again, as after a drag. Only moves seen while Anur is open are followed.
- **Decisions kept on a doc follow it when it moves**, in Anur or outside it. They're stored by path (`section:<doc>#<section>`), so before this a move, a drag included, left them on a path that was gone and the doc's chats stopped seeing them. Each is kept again at the new path (`revise`), with who decided it unchanged.
- **A map behind another tab sits under a hidden React `<Activity>`**: its effects are taken down, so it has no keys (map keys, ⌘Z), listeners, focus or `getElementById` slots, and it fills neither the path row's crumbs nor the Style and View panels (`MapView` `shown`). Its state stays; its effects come back with it. The app's own keys (⌘F, ⌘Z, the palette) act on the open doc's editor only.
- **Only the doc in front talks to the app**: each kept page's sections, editor and save status go to the app through its own callbacks, heard only from the one in front and kept for the others, so switching back sets them before the next paint (`App.tsx`). Global page queries in checks and probes look in `.doc-tab.front`.
