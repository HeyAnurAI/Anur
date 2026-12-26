# AGENTS.md

How people and agents work in this repo. Keep it short; it grows as the build does.

## The first rule

**People work smarter on the map than with their agent alone.** The map holds what they've decided, what's open and what's done, so every run starts knowing what matters, and the agent's work lands back on the map as choices to keep and tasks with a status. A change should make that thinking or that getting done better.

And Anur is never worse than the person's own agent working in its own app:

- **Never slower:** Anur adds no turn, tool call or wait the agent wouldn't have made on its own.
- **Never less able:** the agent keeps every tool, connector and permission it has there; Anur only adds to them. The run pipeline's Policy stage never refuses what the person's mode allows (`runs/pipeline/pipeline.test.ts`).
- **Never misinformed:** everything Anur tells the agent is what the doc and the person's kept decisions say now. When Anur can't be sure, it leaves it out rather than guess; the agent can always look.

A change that breaks one of these doesn't ship, however much it adds. Before a release that changes what runs do or what the agent is told, run the evals that check them: `evals/scenarios/` (choices come back to keep), `evals/execute/` (tasks get done and are reported honestly), `evals/head-to-head/` (against Claude Code alone), `evals/across-notes/` (answers spread across a folder's notes, against Claude Code alone) and `evals/context-bench/` (what the agent is told). They spend the person's tokens, so never in CI.

## Read first

- [`docs/what-counts-as-a-decision.md`](docs/what-counts-as-a-decision.md): what Anur keeps as a decision and what it never does.
- [`docs/patterns.md`](docs/patterns.md): how things are done here: IPC channels, changing the doc, widgets, the agent layer, the run pipeline, checking a change in the real app, tests, and gotchas.
- [`docs/ux.md`](docs/ux.md): how Anur should feel to use; read it before mocking or changing anything a person sees.
- [`docs/threads.md`](docs/threads.md): how a person moves between threads and what a thread does on its own: you stay where you are, Start a new thread in a section's hover card starts one, Run never moves you; read it before changing the thread panel, how a thread starts, or what a Build does.
- [`docs/thread-context.md`](docs/thread-context.md): what a thread's agent sees and must never see (`.anur/`, other threads' working copies), and how the hook holds it; read it before changing the bundle, the hook, working copies or MCP tools.
- [`docs/anur-folder.md`](docs/anur-folder.md): spaces, homes and `.anur/`, which are three different things; what each file in `.anur/` is and whether it's committed. Read it before changing how folders open, what's committed, or what a plugin acts on. A `.anur/` never by itself means a space.
- [`docs/maps.md`](docs/maps.md): what the doc map and the system map draw, what each mark means, and what they leave out; read it before changing either map.
- [`docs/what-anur-reads.md`](docs/what-anur-reads.md): every language, framework and file the engineering plugin reads, and what it doesn't yet; check it before calling a miss a bug.
- Before changing what gets kept as a decision, read [`docs/what-counts-as-a-decision.md`](docs/what-counts-as-a-decision.md): a decision is what a person said should hold, or their correction of the agent; never a pick (the page holds it) or the agent's own assumption.
- A PR that makes a pattern, or changes one, updates these files in the same PR. Engineering decisions and the to-do list live in the AnurObsidian vault (`engineering/design/Design - Engineering Decisions.md` and `Design - Engineering Todo.md`); a founder updates them with the PR.
- A PR that renames, moves or removes anything a tip points at or names (a box, the message box, the Map · Page switch, an action's name) updates the tip in `packages/desktop/src/renderer/src/layout/tour.ts` in the same PR. `packages/desktop/src/tour-targets.test.ts` fails and names the tip when what it points at is gone from the code; `pnpm check:ui` plays the tips in the built app.

## Source of truth

- The design is in the AnurObsidian vault, `engineering/design/`. Read `- Index Design.md` first, then the page for the part you touch.
- Build in the order of `Design - Build Tasks.md`. A group is done only when its named tests pass in CI and someone who didn't build it has run its demo script.
- If code and design disagree, fix one of them in the same change; never leave them apart.

## Commands

- `pnpm install` once; Node is pinned in `.nvmrc`.
- `pnpm check` runs everything CI runs: typecheck, lint, format check and tests.
- `pnpm test`, `pnpm lint`, `pnpm typecheck` and `pnpm format` run one step each.
- `pnpm dev` runs the app with live reload (it's `pnpm --filter @anur/desktop dev`); `build` then `start` in `packages/desktop` runs the built app.
- `pnpm release` releases the Mac app, the Windows app at the same version, then the web map; `pnpm release:mac` releases only the Mac app, and `pnpm release:web` only the web map (it moves `web-live` to `origin/main`). With no version given, the Mac app takes the next patch after the newest `v*` tag and asks first; `pnpm release 0.2.0` names one. Run them from a clean checkout of `origin/main`.
- `pnpm release:brew <version>` points the Homebrew cask (`brew install heyanurai/tap/anur`) at a version the Mac app has; `pnpm release` and `release:mac` do it after the Mac app.
- `pnpm release:winget <version>` opens winget's PR for a version Windows has (komac, from your fork) and starts the Scoop bucket's Excavator (`HeyAnurAI/scoop-bucket`); `pnpm release` does it after Windows.
- `pnpm release:curl` uploads the curl install script (`curl -fsSL https://apps.heyanur.ai/install.sh | sh`) when its text changed; `pnpm release` and `release:mac` do it too. It reads the newest version from the feed, so a release needs no new copy.
- `pnpm release:connect` releases Anur Connect, the web map's helper on the Mac, on its own: with no version it takes the next patch after its live update feed's and asks first. `pnpm release` doesn't include it.
- Upgrades, on a branch: `pnpm upgrade:list` shows what's newer, `pnpm upgrade:latest` updates everything but TypeScript (it stays on 6 until typescript-eslint supports 7), and `pnpm upgrade:test` installs, checks and builds.
- `pnpm --filter @anur/desktop package` builds an unsigned `Anur.app` in `packages/desktop/dist/mac-arm64/`; signing and notarising come with group 13.
- Windows is built from `main` too: one code makes the Mac app and the Windows installer. What differs is switched by the system, and each switch takes the system as an argument, so both sides are tested on any computer. A change that leans on something only a Mac has gets its Windows side, or is switched off there and listed under "Off on Windows for now".
- `pnpm --filter @anur/desktop package:win` builds an unsigned Windows installer, `packages/desktop/dist/Anur-Setup-<version>.exe`, on a Mac or on Windows. It is Anur Dev, installed for one account with no administrator. `pnpm release:win <version>` releases Windows alone (`docs/releasing.md`).
- Logs: `~/Library/Logs/Anur/main.log` (Anur Dev: `~/Library/Logs/Anur Dev/`; a check run: `logs/` in its profile). Window freezes, page crashes, page errors and the main process's output, append-only, rolled at 5 MB.
- `ANUR_SCREENSHOT=<file.png>` saves the first window and quits, in a throwaway profile; `ANUR_SCREENSHOT_PALETTE=1` opens the palette first, `ANUR_SCREENSHOT_DRAG=1` drags both dividers first (`=narrow` to their minimum), and `ANUR_THEME=light` or `dark` overrides the system theme, `ANUR_OPEN_FOLDER=<path>` opens a folder, `ANUR_CHECK_HOME=<path>` names the home folder a check uses (each check has a stand-in one, never the person's), `ANUR_SCREENSHOT_CLICK="A,B"` clicks buttons by their text first, and `ANUR_SCREENSHOT_SAY="..."` sends a chat message to the real agent and prints its reply (`said: …`), which also works over SSH on the Windows test computer.

## Git

- `main` takes changes only through pull requests with CI passing. GitHub doesn't enforce it: the repo is private on the free plan, which has no branch rules, so a pull request can be merged at any moment. The pre-push hook stops a local push to `main`; the rest is on whoever merges.
- Work on a branch, such as `task/1.4-section-tree`, open a PR, wait for CI (`gh pr checks <number> --watch`), and squash-merge it once every check is green (`gh pr merge <number> --squash`). Never merge while CI is running or red. Auto-merge can't be turned on: with no required check, GitHub refuses it. Never force-push.
- CI runs on GitHub's own runners (`ubuntu-latest`), free since the repo is public.
- Write the PR's description from `.github/pull_request_template.md` (`gh pr create --body-file`): `--body` skips the template, and CI fails a description without its three sections or a release note.
- The pre-commit hook fixes and checks staged files with ESLint and Prettier, then type-checks the whole workspace.

## Layout

- `packages/core`: sections, IDs, bundles, context and previews. No Electron, no React, no file system; ESLint and its `tsconfig` both reject them.
- `packages/desktop`: the Electron app and everything that touches the disk or the agent.
  - `src/main`: the thin main process; every IPC request is checked against `src/shared/ipc-contract.ts` and its sender.
  - `src/main/meaning`: the meaning process, a `utilityProcess` that embeds the docs and answers searches by meaning; the model never runs in main. What's cut, ranked and kept is in core's `meaning/`.
  - `src/preload`: `window.anur.call`, the page's only way out.
  - `src/renderer`: sandboxed, no Node or Electron; ESLint rejects those imports here.
- `packages/map`: `@heyanurai/map` on npm, Anur's map for plugins in other apps (the Obsidian plugin), read-only unless the host passes `edit`. It bundles core's parser, section tree, `map/layout.ts`, `map/lines.ts`, `map/tints.ts`, `map/edits.ts` and `map/landing.ts`, so its map is laid out, coloured and edited as Anur's is: change those in core, never in the package. Published by hand with `gh workflow run map-npm.yml` after raising its version.
- `packages/services`: Anur's backend services, shared by the Mac app and the web map: the AWS layer, bug reports and usage events. Each service keeps its model, request and response types beside it; see "Usage events" in `docs/patterns.md`.
- Voice mode runs on `@heyanurai/voice`, a public library in its own repo (HeyAnurAI/voice, Harshit, 2026-12-20): the conversation loop, the engine and the models, with no Anur in them. Anur gives it the map, chats and camera in `layout/voice-session.ts`. The library picks the models: `main/index.ts` and `main/voice/voice-stdio.ts` call its `defaultEngine()` with only what Anur ships (the ONNX runtime, the `anur-hear` helper with `hear: "apple"`, `cloud: false`, the app's name), so a voice version bump brings its model changes. A change to voice itself is made there and released (`pnpm release`), then its version is raised here. Its options and calls are a public interface: add an option, never a positional argument, and change what is there only with a reason worth breaking its users for.
- Agents run on `@heyanurai/agents`, a public library in its own repo (HeyAnurAI/agents, Harshit, 2026-12-26): one interface over every agent's ACP server, with no Anur in it. `agent/host.ts` gives it Anur's adapters and guard. A change to how agents are started, spoken to or kept is made there and released, then its version is raised here.
- A new package is split out only when something else consumes it.

## Rules the design fixes

- Markdown files are the truth. `.anur/` only adds to them; deleting it never loses a doc.
- `core` has no Electron, no React and no file system access.
- While a doc is open, only its editor writes the file. Agents propose; a person applies.
- Every line Anur writes in `.anur/` has its own ID, and every file that changes often has one writer.
- A thread runs the person's own agent at full power. Anur blocks only where other threads live, and redirects doc edits to a working copy.
- What a run does (its prompt, what may go out unasked, its report, its box's state, what runs next) lives in its stage in `packages/core/src/runs/pipeline/`, never in a host's `threads.ts` or `session.ts`; see "The run pipeline" in `docs/patterns.md`. A rule moved from a prompt into code goes on `ENFORCED_IN_CODE` in `pipeline.test.ts`.
- When the agent gets something wrong, fix the cause in code before adding words to its prompt: what its tools return (a search that misses or matches wrongly), what it's given (context it lacks), or a rule the pipeline can enforce. A prompt line only nudges, can stop working when the model changes, and costs tokens on every turn. Add one only for a judgement the model has to make with nothing missing, and say in the PR which kind of fix it is.

## Plugins

- Anur's own Claude Code plugin is in this repo: the marketplace in `.claude-plugin/marketplace.json`, the plugin in `plugins/anur/` (the `/anur` skill and Anur's MCP server, started from the installed app by `scripts/anur-mcp`). The skill's text is `plugins/anur/skills/anur/SKILL.md`, which the app also installs from Settings (`main/claude-skill/skill-files.ts`): change it there once. A change bumps `version` in its `plugin.json` and passes `claude plugin validate --strict --profile directory plugins/anur`.
- Plugins live in their own public repos (HeyAnurAI/git-plugin, linear-plugin, video-plugin); a new one starts from HeyAnurAI/plugin-template. Each builds against `@anur/plugin-api` (HeyAnurAI/plugin-api) and builds and releases with `@anur/plugin-tools` (HeyAnurAI/plugin-tools). A change bumps `version` in its `manifest.json`; on the merge to main, GitHub Actions tests it and makes its GitHub release. The release then asks HeyAnurAI/plugin-feed to open a "Ship <id> <version>" PR naming it in `plugins.json`; merging that PR signs and publishes the feed from Actions. A plugin needing a newer `RUNTIME_API` merges its feed PR only once an app with that API is released, or older apps lose it from Browse. A change to what a plugin uses (`packages/core/src/plugins/installable.ts`, `tracker.ts`) is published with `pnpm plugin-api:publish`; the major version is `RUNTIME_API`.

## Brand

- Colours and type come from `brand/tokens.css`; don't add colours outside it.
