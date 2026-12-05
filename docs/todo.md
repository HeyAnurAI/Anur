# To do

Engineering work we've decided to do but haven't, by priority. Take an item off when it lands, with its PR; add one with why it matters and what done looks like. Decisions themselves go in [`decisions.md`](decisions.md).

- **P0**: now; it blocks other work.
- **P1**: next.
- **P2**: later; worth doing, nothing waits on it.
- **P3**: parked until something changes.

## P0

- **An eval that tasks get done.** The first rule's "smarter" has no check for getting work done: `evals/scenarios/` checks brainstorming only. Scenarios with stand-in Gmail, Linear and Calendar tools run Execute and score whether the task was done and whether its report was honest. Done: `evals/execute/` with a baseline score.

## P1

- **LongMemEval harness on main.** Branch `longmemeval`: full context, Anur, and Anur with meaning search on LongMemEval_S, scored with the paper's own checks. Done: merged, with how to run it in its header.
- **All 500 LongMemEval questions,** both ways, now that search by meaning has landed. 180 unseen so far: Anur 86%, full context 93%, at a quarter of the new tokens. Needed before any public claim. Done: the run and its page in the vault.
- **A person's own change replaces their decision from the terminal too.** #574 did it for threads; `claude-skill/terminal.ts` still records it as a dispute. Done: the same rule and test there.

## P2

- **Agents read too few of the sections they find.** Counting questions fail when the search finds 3–6 sessions and the agent reads one or two, even with several reads in one call (#575). Done: a change that closes the gap on fresh LongMemEval questions.
- **The context benchmark waits out a usage limit.** At turn 160 two ways failed at the limit and were re-run by hand; the LongMemEval harness already waits and retries. Done: `evals/context-bench/run.ts` does the same.
- **Sign-off changes left waiting.** On the hiring and migration scenarios, agents recorded "emails sign off as …" under 0.7 sure, so it never reached other chats. Done: a sign-off the person states is recorded sure enough to settle, on a benchmark run.
- **`hookups.test.ts` fails under a full test run** and passes alone. Done: it passes in `pnpm check` every time.

## P3

- **Search by meaning on the web map and phone.** They have no local model, so they search by words. Done when their chats need it: a browser model (transformers.js) or an index built on a server.
- **LongMemEval_M,** ~500 sessions a question, far past any context window: Anur's strongest case. The file is 2.7 GB, too big to parse whole in Node, and the Mac was short of disk. Done: a run with a streaming reader.
