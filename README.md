<p align="center">
  <img src="brand/app-icon-1024.png" alt="Anur" width="96" />
</p>

<h1 align="center">Anur</h1>

<p align="center">
  <b>A mind map you think on, and get work done on, with your own agent.</b><br />
  Plain Markdown files. Your own coding agent. Nothing locked in.
</p>

<p align="center">
  <a href="https://apps.heyanur.ai/mac/Anur.dmg"><b>Download for Mac</b></a>
  &nbsp;·&nbsp;
  <a href="https://apps.heyanur.ai/windows/AnurSetup.exe"><b>Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://heyanur.ai">heyanur.ai</a>
</p>

---

Every heading in a Markdown doc is a box on a map. Ask on a box and the answers come back as options you keep or drop. `/plan` turns a box into tasks. Execute runs a task with your own coding agent, and its status lands back on the box. The map remembers what you decided, so every run starts knowing what matters.

## Install

**Mac** (Apple silicon): [download `Anur.dmg`](https://apps.heyanur.ai/mac/Anur.dmg), or with Homebrew:

```bash
brew install heyanurai/tap/anur
```

**Windows**: [download `AnurSetup.exe`](https://apps.heyanur.ai/windows/AnurSetup.exe). The installer isn't signed yet, so Windows may ask you to confirm it.

Both update themselves. Anur runs your own agent, so you'll want one of the [agents below](#agents) installed and signed in.

## Agents

Anur drives the coding agent you already use, signed in with your own plan. It adds the map, the context and its tools, and never runs a model of its own.

| Agent                                                     | Mac         | Windows     |
| --------------------------------------------------------- | ----------- | ----------- |
| [Claude Code](https://claude.com/claude-code)             | Yes         | Yes         |
| [Kiro CLI](https://kiro.dev)                              | Yes         | Coming soon |
| [Grok CLI](https://x.ai)                                  | Yes         | Coming soon |
| [GitHub Copilot CLI](https://github.com/features/copilot) | Yes         | Coming soon |
| [OpenCode](https://opencode.ai)                           | Yes         | Coming soon |
| [Codex](https://openai.com/codex)                         | Coming soon | Coming soon |
| [Gemini CLI](https://github.com/google-gemini/gemini-cli) | Coming soon | Coming soon |

Using another agent? [Ask for it](https://github.com/HeyAnurAI/Anur/issues), or add it: each agent is one entry in [`packages/desktop/src/shared/agents.ts`](packages/desktop/src/shared/agents.ts), and [the agent layer](docs/patterns.md#the-agent-layer) lists the steps.

## Anur and Obsidian

Obsidian is a great place to write notes. Anur is a place to think them through and act on them.

|                            | Obsidian                       | Anur                                                        |
| -------------------------- | ------------------------------ | ----------------------------------------------------------- |
| Your files                 | Plain Markdown in a folder     | Plain Markdown in a folder (open your vault as it is)       |
| The shape of your thinking | A graph of links between notes | A mind map of every heading, inside and across docs         |
| Working with an agent      | Through plugins                | Built in: ask, plan and run on any box, with your own agent |
| What you decided           | Wherever you wrote it          | Kept, and given to every run so the agent doesn't forget    |
| What's done                | Checkboxes you tick            | Each task's status shows on its box as the agent works      |
| Working together           | Sync and share files           | Share a map; teammates see the same boxes and decisions     |

A map shows you the whole of a problem at once: what's open, what's decided and what's done, side by side. You stop scrolling and start seeing where the gaps are, and so does your agent.

## How it works

- **Your files are the truth.** Anur reads and writes plain Markdown. Its own records sit beside them in `.anur/`; delete it and you lose no doc.
- **Your agent, at full power.** Anur adds a map and context to the agent you already use; it never runs a model of its own, and the agent keeps every tool and permission it has.
- **Decisions stick.** When you say what should hold, or correct the agent, Anur keeps it, and every later run is told.
- **On your computer.** The Mac and Windows apps work on folders on your disk. The [map on the web](https://spaces.heyanur.ai) drives the agent on your Mac through Anur Connect.

## Build from source

Node is pinned in `.nvmrc`; use pnpm.

```bash
pnpm install
```

```bash
pnpm dev
```

```bash
pnpm check
```

`pnpm dev` starts the app from source; `pnpm check` runs what CI runs (typecheck, lint, format, tests).

| Package             | What                                                                     |
| ------------------- | ------------------------------------------------------------------------ |
| `packages/core`     | Sections, IDs, context and the run pipeline. No Electron, React or disk. |
| `packages/desktop`  | The app: main, preload, renderer, agent host and MCP server.             |
| `packages/web`      | The map on the web.                                                      |
| `packages/helper`   | Anur Connect, the web map's helper on your Mac, and its protocol.        |
| `packages/services` | Backend services shared by the app and the web.                          |
| `packages/system`   | The system map: repos, parts and IDs read from a folder.                 |
| `plugins/`          | Plugins, such as Git and Linear.                                         |
| `evals/`            | Evals that check runs and context; they spend your own tokens.           |
| `brand/`            | The app icon, the mark, and colour and type tokens.                      |

## Contributing

Read [`AGENTS.md`](AGENTS.md) first: how people and agents work in this repo, and the rule every change is held to. [`docs/patterns.md`](docs/patterns.md) says how things are done here. Bugs and ideas go in [Issues](https://github.com/HeyAnurAI/Anur/issues).

## License

Apache 2.0; see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Copyright 2026 The Anur authors.
