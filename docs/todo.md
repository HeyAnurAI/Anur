# To do

Engineering work we've decided to do but haven't, by priority. Take an item off when it lands, with its PR; add one with why it matters and what done looks like. Decisions themselves go in [`decisions.md`](decisions.md).

- **P0**: now; it blocks other work.
- **P0.5**: right after P0.
- **P1**: next.
- **P2**: later; worth doing, nothing waits on it.
- **P3**: parked until something changes.

## P0

## P0.5

## P1

- **All 500 LongMemEval questions,** both ways, now that search by meaning has landed. 180 unseen so far: Anur 86%, full context 93%, at a quarter of the new tokens. Needed before any public claim. Done: the run and its page in the vault.
- **Revisit moving the Page to a rich editor** (Harshit, 2026-12-10). The Page is CodeMirror on the Markdown itself, so tables, embeds, lists and the like are ours to build; a rich editor brings them out of the box. The drawback known so far: section IDs, which `.anur/` keeps for each heading (threads, decisions and map places hang on them), must survive the editor's own model and every save back to Markdown. There may be others (the map and Page sharing one doc, undo, Obsidian round trips, the web map). Done: a short write-up in the vault weighing it, with a spike that keeps section IDs through edits, and a yes or no. Weighed on 2026-12-10 and not taken for now ("The page reads as a doc" in `docs/decisions.md`): section IDs turned out not to be the blocker, the file being rewritten is; what a rich editor would have fixed for people was done on the editor we have. Still open: the write-up in the vault, and the yes or no once hosting is decided.
- **A person's own change replaces their decision from the terminal too.** #574 did it for threads; `claude-skill/terminal.ts` still records it as a dispute. Done: the same rule and test there.

## P2

- **Two speed evals broke with today's UI** (2026-12-12). `evals/app` speed-new-map waits for the first-question box, which a new tab no longer has, and speed-plan's typed `/plan` never starts a turn, so both time nothing. speed-research works and is what #519's trim and `Agent` were weighed with; fix these two before the next speed question.
- **The agent works in a website tab** (Harshit, 2026-12-09, decided, not now). A chat on a website tab reads the page with WebFetch, signed out, so it can't see what the person sees. Anur gives it tools of its own on that tab: read the page (text, buttons and fields as shown), click, type or fill a form, and a screenshot, acting through the tab's page in main (`main/web/web-tabs.ts`). The tools go only to chats started on a website tab, never to other chats, so no other chat carries them (Harshit: "we don't overload the agent"). They act only in the tab the chat is about, ask before anything that submits, sends, buys or deletes, and never type a password. Done: a chat on a signed-in Linear tab reads an issue and changes its status by clicking, as the person watches.
- **Agents read too few of the sections they find.** Counting questions fail when the search finds 3–6 sessions and the agent reads one or two, even with several reads in one call (#575). Done: a change that closes the gap on fresh LongMemEval questions.
- **The context benchmark waits out a usage limit.** At turn 160 two ways failed at the limit and were re-run by hand; the LongMemEval harness already waits and retries. Done: `evals/context-bench/run.ts` does the same.
- **Sign-off changes left waiting.** On the hiring and migration scenarios, agents recorded "emails sign off as …" under 0.7 sure, so it never reached other chats. Done: a sign-off the person states is recorded sure enough to settle, on a benchmark run.
- **`hookups.test.ts` fails under a full test run** and passes alone. Done: it passes in `pnpm check` every time.

- **Kiro misses the team's decisions in a repo with only `CLAUDE.md`.** Anur doesn't make an `AGENTS.md` there, as OpenCode would stop reading the person's `CLAUDE.md`. Proposed: the block also in `.kiro/steering/anur-decisions.md`, a file of Anur's own that only Kiro reads, written by the hook beside the other two. Done: Kiro lists a decision kept in such a repo.
- **Not-yet-merged decisions reach only Claude Code.** `CLAUDE.local.md` has no equivalent in Kiro, Copilot or OpenCode, and Grok skips it because git ignores it. Done: a not-yet-merged decision reaches one other agent's next session, from a file it really reads.
- **Readable stack traces from a release, without shipping the source** (Harshit, 2026-12-11). Released code is minified with no source maps, so a bug report's stack shows short names. Maps in the app would add ~64 MB (the renderer's alone 49 MB, each embedding our source whole) and the build machine's paths, so they stay out. Proposed: build hidden maps (`sourcemap: "hidden"`), keep `!out/**/*.map` out of `files` in `electron-builder.yml`, and have `scripts/release.mjs` store each version's maps privately (beside the bug reports), to map a report's stack back to the source. Done: a release the same size as before, and a bug report from it whose stack names our files and lines.

## P3

- **Search by meaning on the web map and phone.** They have no local model, so they search by words. Done when their chats need it: a browser model (transformers.js) or an index built on a server.
- **LongMemEval_M,** ~500 sessions a question, far past any context window: Anur's strongest case. The file is 2.7 GB, too big to parse whole in Node, and the Mac was short of disk. Done: a run with a streaming reader.
