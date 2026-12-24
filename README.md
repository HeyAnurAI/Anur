<p align="center">
  <img src="brand/app-icon-1024.png" alt="Anur" width="96" />
</p>

<h1 align="center">Anur</h1>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-13%2B%20Apple%20silicon-black?logo=apple" alt="macOS 13 or later, Apple silicon" />
  <img src="https://img.shields.io/badge/Windows-10%2B-0078D4?logo=windows" alt="Windows 10 or later" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-blue" alt="License: Apache 2.0" /></a>
</p>

<p align="center">
  <b>A mind map you think on, and get work done on, with your own agent.</b><br />
  Plain Markdown files. Your own coding agent. Nothing locked in.
</p>

<p align="center">
  <img src="docs/images/readme/demo.gif" alt="Anur, today's app, sped up. On a map of a doc called Launch the new pricing, the person asks on the Annual discount? box whether to offer an annual discount. Claude Code puts four options on the map as dashed boxes and says they all keep the doc's decision of monthly billing only at launch. The person keeps one, which becomes a box. Plan on the Launch box puts its tasks under it; Execute on Write the pricing FAQ writes five questions and answers under the task, and the task gets its done mark. The page shows the FAQ written into the Markdown." width="880" />
</p>

<p align="center">
  <a href="https://apps.heyanur.ai/mac/Anur.dmg"><b>Download for Mac</b></a>
  &nbsp;·&nbsp;
  <a href="https://apps.heyanur.ai/windows/AnurSetup.exe"><b>Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://heyanur.ai">heyanur.ai</a>
</p>

Every heading in a Markdown doc is a box on a map. Ask on a box and the answers come back as options you keep or drop. `/plan` turns a box into tasks. Execute runs a task with your own coding agent, and its status lands back on the box. The map remembers what you decided, so every run starts knowing what matters.

## Install

**Mac** (Apple silicon, macOS 13 or later). One line in Terminal; it checks the download's SHA-512 before it installs anything, and needs no `sudo`:

```bash
curl -fsSL https://apps.heyanur.ai/install.sh | sh
```

Or with Homebrew:

```bash
brew install heyanurai/tap/anur
```

Or [download `Anur.dmg`](https://apps.heyanur.ai/mac/Anur.dmg) and drag Anur into Applications.

**Windows**: [download `AnurSetup.exe`](https://apps.heyanur.ai/windows/AnurSetup.exe). The installer isn't signed yet, so Windows may ask you to confirm it.

Both update themselves. Anur runs your own agent, so you'll want one of the [agents below](#agents) installed and signed in.

**In Claude Code**, add Anur's plugin: `/anur map` turns a chat into a map in Anur, `/anur open` opens a file there, and the decisions you make are kept for your team's agents. It needs the app above.

```
/plugin install anur --marketplace HeyAnurAI/Anur
```

What it does and sends: [`plugins/anur`](plugins/anur/README.md).

## How it works

```mermaid
flowchart LR
    D[Your Markdown<br/>every heading a box] --> M[The map]
    M -->|ask on a box| A[Your agent<br/>Claude Code, Kiro, Copilot…]
    K[Kept decisions<br/>what you said should hold] --> A
    A -->|options| C{Keep or drop}
    C -->|keep| D
    M -->|/plan| T[Tasks<br/>owner, priority, status]
    T -->|Execute| A
    A -->|status lands back| T
    Y[You] -.->|say what should hold,<br/>or correct the agent| K
```

Your files stay the truth: a kept option or a task's status is written into the Markdown, so Obsidian, GitHub and any editor see it too. What you decide is kept beside the files in `.anur/` and given to every run.

Your agent works from the outline and opens only the sections it needs, not the whole folder. On all 500 questions of [LongMemEval](https://arxiv.org/abs/2410.10813), that answered 82.6% against 85.2% for the same model given the whole history, at about a quarter of the token cost: [the write-up](https://heyanur.ai/blog/longmemeval), and [every answer, grade and token count](https://github.com/HeyAnurAI/longmemeval-results). The harness is `evals/longmemeval/`.

## Features

### Your Markdown is the map

Open any folder of Markdown, an Obsidian vault included. Every heading is a box, branching from the doc's title; switch to Page to read and write it as a doc. Nothing is imported or converted.

<table>
  <tr>
    <td width="62%"><img src="docs/images/readme/map.png" alt="The doc Launch the new pricing as a mind map: Who it's for, Plans, Decided, Launch and Open questions branch from the title, each in its own colour." /></td>
    <td><img src="docs/images/readme/page.png" alt="The same doc as a page: its headings and text, as written in the Markdown file." /></td>
  </tr>
</table>

### Ask on any box, keep what you want

Pick a box and ask. The agent answers in a chat under that box and puts its suggestions on the map as dashed options beside it. Keep one and it becomes part of the doc; drop the rest.

<p align="center">
  <img src="docs/images/readme/choices.png" alt="Three dashed options beside Annual discount?: Two months free, 25% off at $9 a seat, and No annual plan yet." width="700" />
</p>

### Plan it, then get it done with your own agent

`/plan` turns a box into tasks. Each task shows its status, owner and priority, and the service it acts in (Gmail, Stripe, Linear, GitHub). Execute runs it with your own agent, using your own tools and sign-ins, and the status updates on the box as it works.

<p align="center">
  <img src="docs/images/readme/tasks.png" alt="Three tasks under Launch: Write the pricing FAQ done, Add Stripe checkout in progress, Email the beta list not started, with Execute and Done offered on it." width="560" />
</p>

### Decisions stick

When you say what should hold, or correct the agent, Anur keeps it, and every later run is told. Here the agent knows the doc already decided on monthly billing at launch, and says so before it suggests an annual discount.

<p align="center">
  <img src="docs/images/readme/decisions.png" alt="The agent's reply: it would launch without an annual plan, because the doc's Decided section says monthly billing only at launch." width="340" />
</p>

### Your agent, at full power

Anur drives the coding agent you already use, signed in with your own plan. It adds the map, the context and its tools; it never runs a model of its own, and the agent keeps every tool, connector and permission it has.

### Share a map

The [map on the web](https://spaces.heyanur.ai) drives the agent on your Mac through Anur Connect, and teammates see the same boxes, tasks and decisions.

## What people use it for

**Spec a feature.** Ask on a box; the agent puts two readings beside it as options. Keep one, `/plan` it, and Execute opens the pull request.

<p align="center">
  <img src="docs/images/readme/use-spec.png" alt="A map of Webhook retries. Beside Retry timing, the agent's two options: 24 hours, 8 attempts and 3 days, 15 attempts. Under Build, three tasks: Retry queue on SQS done, Backoff in the sender in progress, Open the PR on GitHub not started." width="760" />
</p>

**Think through your Obsidian vault.** Open the vault as it is and ask a question whose answer is spread across notes; the agent finds the parts it needs.

<p align="center">
  <img src="docs/images/readme/use-vault.png" alt="A chat about the whole vault: asked what people would pay for across the interviews, the agent answers with one line each for Dana, Omar and Priya, from three separate notes." width="760" />
</p>

**Turn a plan into tickets.** `/plan` a design doc, and Execute files the issues in Linear or GitHub with your agent's own sign-in; each task's status shows on its box.

<p align="center">
  <img src="docs/images/readme/use-tickets.png" alt="A map of Onboarding revamp. Under Tickets, four tasks: two Linear issues filed, one in progress, and a GitHub tracking issue not started, each with its owner and the service's mark." width="760" />
</p>

**Map your code.** Open a repo and Anur draws its parts, the tables and queues they use and the services they call, with the decisions kept on each.

## Agents

Anur drives the coding agent you already use, signed in with your own plan. It adds the map, the context and its tools, and never runs a model of its own.

| Agent                                                     | Mac         | Windows     |
| --------------------------------------------------------- | ----------- | ----------- |
| [Claude Code](https://claude.com/claude-code)             | Yes         | Yes         |
| [Kiro CLI](https://kiro.dev)                              | Yes         | Coming soon |
| [Grok CLI](https://x.ai)                                  | Yes         | Coming soon |
| [GitHub Copilot CLI](https://github.com/features/copilot) | Yes         | Coming soon |
| [OpenCode](https://opencode.ai)                           | Yes         | Coming soon |
| [Codex](https://openai.com/codex)                         | Yes         | Coming soon |
| [Antigravity CLI](https://antigravity.google)             | Yes         | Coming soon |
| [Gemini CLI](https://github.com/google-gemini/gemini-cli) | Coming soon | Coming soon |

Using another agent? [Ask for it](https://github.com/HeyAnurAI/Anur/issues), or add it: each agent is one entry in [`packages/desktop/src/shared/agents.ts`](packages/desktop/src/shared/agents.ts), and [the agent layer](docs/patterns.md#the-agent-layer) lists the steps.

## MCP server

[![Anur MCP server on Glama](https://glama.ai/mcp/servers/HeyAnurAI/Anur/badges/score.svg)](https://glama.ai/mcp/servers/HeyAnurAI/Anur) [![Anur on the MCP registry](https://img.shields.io/badge/MCP%20registry-io.github.HeyAnurAI%2Fanur-blue)](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.HeyAnurAI/anur)

Anur gives your agent an MCP server, `anur`, so it can work on your maps from its own terminal: read and search the docs in the folder you're in, change a section, mark a task's status, open a doc as a map in Anur, and keep what you decided so every later run is told.

**It needs Anur installed** ([Install](#install) above). The server ships inside the app, not as an npm or Python package: it runs on Anur's own binary.

**Setting it up:** switch your agent on in Anur's Settings → Agents. Anur adds its MCP server and the `/anur` skill to that agent's own config (for Claude Code, `claude mcp add-json anur … --scope user`) and puts them back after an update moves the app. Removing the agent there removes both. In Claude Code you can add it without opening Anur first: [Anur's plugin](plugins/anur/README.md) brings the same server and skill. For any other MCP client, such as Cline, [`llms-install.md`](llms-install.md) has the server's settings, written for an agent to follow.

| Tool                                                        | What it does                                                                              |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `anur_search_sections`, `anur_read_section`, `anur_outline` | Find and read sections of the folder's Markdown docs, by heading                          |
| `anur_section_bundle`                                       | What a chat on a section starts with: the section, the text above it, the rest of the doc |
| `anur_links`                                                | Where a section's links go, and which sections link to it                                 |
| `anur_propose_preview`, `anur_create_doc`                   | Replace a section's text (you can undo it in Anur), or write a new doc                    |
| `anur_set_mark`                                             | Set a task's status on its box                                                            |
| `anur_open`, `anur_shown`, `anur_run_action`                | Open a doc as a map in Anur, see what it shows, run an action on it                       |
| `anur_note_decision`, `anur_drop_decision`                  | Keep a decision you made, or drop one, so later runs follow it                            |
| `anur_propose_finding`                                      | Keep a fact the agent checked, once you agree                                             |
| `anur_list_threads`                                         | Which sections have chats in Anur, and whether one is running                             |
| `anur_web_open`, `anur_web_read`, `anur_web_act`            | Use Anur's browser, only with Settings → Browser → Let agents use Anur's browser on       |

**What leaves your computer:** nothing, from the server itself. It talks to Anur over a local socket that only your account can open; with Anur closed, its tools read and write the folder from disk. The browser tools are there only while you allow them, and then fetch the pages your agent asks for.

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
