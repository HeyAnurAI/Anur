# What a told line means: the test

`said.ts` holds 150 lines: 115 that ask for an action, in words the action list (`layout/actions.ts`) doesn't have, and 35 that must stay chats. Each says the action, its value and its boxes. The lines were written by the same hand as the actions, so this is a first cut and not an independent benchmark.

Run from `packages/desktop`, where the bundled model is:

- `node ../../evals/intent/run.ts`: the bundled meaning model alone (bge-small), at several settings of how sure it must be. Writes `results.json`.
- `node ../../evals/intent/agent-run.ts full|short haiku|sonnet`: the person's own agent through the `claude` CLI, given every action (`full`) or the meaning model's first six (`short`). Writes `results-agent-*.json`. Each line starts a process, so `wallMs` is mostly that; `apiMs` is the model's own time.

Results, 2026-12-08 (actions right of 115 · wrong action run · chats left alone of 35 · time a line):

| Reader                                                          | Right | Wrong | Chats left alone | Time   |
| --------------------------------------------------------------- | ----- | ----- | ---------------- | ------ |
| bge-small alone, middle setting                                 | 51    | 10    | 26               | 1.4 ms |
| Claude Code, Haiku, every action with its description           | 105   | 8     | 32               | 0.9 s  |
| Claude Code, Haiku, the first six                               | 94    | 7     | 33               | 1.0 s  |
| Claude Code, Sonnet, every action with its description          | 112   | 1     | 35               | 0.85 s |
| Qwen2.5 0.5B (q4_k_m, 491 MB), picking from the first six       | 5     | 99    | 3                | 0.13 s |
| FunctionGemma 270M (Q4_K_M, 253 MB), picking from the first six | 70    | 44    | 1                | 0.6 s  |

Before the actions had one-line descriptions (`does`), Haiku read 90 right and left 24 for a chat; that file was overwritten by the run after.

The two local models were run with `node-llama-cpp` from a scratch folder, as downloaded and not fine-tuned; those scripts aren't kept here, only their result files (`results-local-*.json`).
