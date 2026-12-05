# Anur

A map you think and get work done on with your own agent. Each heading in a plain Markdown doc is a box on the map. Ask on a box and the answers come back as faint options you keep or drop; `/plan` turns a box into tasks; Execute runs a task with your own Claude Code and its status lands on the box. The map remembers what you decided, so every run starts knowing what matters.

It runs on your Mac, on your files, with the agent you already use: Anur adds the map and the context, never a model of its own.

## Where it runs

- **Anur for Mac**: the Electron app in `packages/desktop`. A folder you open is a space; its docs, maps and chats live in the folder, with Anur's records in `.anur/`.
- **The map on the web**: `packages/web`, at spaces.heyanur.ai. One map in the browser, driving your agent on your Mac through Anur Connect (`packages/helper`).

## Repo

| Package             | What                                                                       |
| ------------------- | -------------------------------------------------------------------------- |
| `packages/core`     | Sections, IDs, context and the run pipeline. No Electron, React or disk.   |
| `packages/desktop`  | The Mac app: main, preload, renderer, agent host and MCP server.           |
| `packages/web`      | The map on the web.                                                        |
| `packages/helper`   | Anur Connect, the web map's helper on your Mac, and its protocol.          |
| `packages/services` | Backend services shared by the Mac app and the web: AWS, guest API, usage. |
| `packages/system`   | The system map: repos, parts and IDs read from a folder.                   |
| `plugins/git`       | The Git plugin: a space on GitHub, kept in sync.                           |
| `evals/`            | The evals that check runs and context; they spend your own tokens.         |
| `brand/`            | The app icon, the mark, and light and dark colour and type tokens.         |

## Develop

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

`pnpm dev` starts the Mac app from source; `pnpm check` runs what CI runs (typecheck, lint, format, tests).

How to work in this repo, for people and agents, starting with the first rule every change is held to: [`AGENTS.md`](AGENTS.md). How things are done here: [`docs/patterns.md`](docs/patterns.md).

## License

Apache 2.0; see `LICENSE` and `NOTICE`. Copyright 2026 The Anur authors.
