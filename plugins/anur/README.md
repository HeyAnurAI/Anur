# Anur

A Claude Code plugin for [Anur](https://heyanur.ai), the mind map you think on and get work done
on with your own coding agent. Your maps are plain Markdown files. With the plugin, Claude Code
can turn a chat into a map in Anur, open files there, read and mark a map's sections, and keep the
decisions you make so your team's agents follow them.

It needs the Anur app on the same computer. Anur doesn't have to be open: with it closed the
tools still work on the repo you're in, and only showing a doc needs it open.

## Install

First install Anur:

- Mac: `brew install heyanurai/tap/anur`, or `curl -fsSL https://apps.heyanur.ai/install.sh | sh`
- Windows: the installer at https://apps.heyanur.ai/windows/AnurSetup.exe

Then, in Claude Code:

```
/plugin install anur --marketplace HeyAnurAI/Anur
```

On Claude Code before 2.1.275, in two steps:

```
/plugin marketplace add HeyAnurAI/Anur
/plugin install anur@heyanurai-anur
```

Without Anur, the plugin's MCP server starts with no tools, and Claude tells you how to install
Anur instead of failing quietly. If you already added Claude Code from Anur's Settings, Anur's own
copy of the server is used and the plugin's steps aside, so no tool is listed twice.

## Use

Type `/anur map`, or `/anur:anur map` if another `/anur` is in your Claude Code.

- `/anur map`: turns this chat into a map in Anur: a heading for each topic, a first draft
  under each, with the chat's summary and the files and pages it used.
- `/anur new`: starts a map of headings only.
- `/anur open`: opens a file in Anur, at the section being discussed.
- Decisions: when you make a choice that should outlast the task ("no, three retries, not
  infinite"), Claude records it in the repo's `.anur/decisions/`, where it's committed with the
  code. Findings you agree to keep go there too.
- On a map: ask Claude to go deeper on a box, plan it, check it or execute it, and it starts that
  run in Anur.

The tools are Anur's MCP server, `anur_*`: `anur_create_doc`, `anur_open`, `anur_shown`,
`anur_outline`, `anur_read_section`, `anur_search_sections`, `anur_set_mark`,
`anur_section_bundle`, `anur_list_threads`, `anur_links`, `anur_propose_preview`,
`anur_run_action`, `anur_note_decision`, `anur_propose_finding` and `anur_drop_decision`. With
Anur's browser switched on for agents (Settings → Browser), `anur_web_open`, `anur_web_read` and
`anur_web_act` too.

## What it sends, and where

The plugin itself sends nothing over the network. Its MCP server is a program inside the Anur app,
started on your computer by Claude Code:

- **To Anur, on this computer.** Each tool call goes to the running Anur app over a local socket
  that only your account can open. With Anur closed, the server reads and writes the files in your
  folder itself. Nothing in a tool call leaves the computer.
- **Into your files.** Maps are Markdown files in the folder open in Anur. Decisions and findings
  go to `.anur/decisions/` in the repo, which is committed and pushed with your code like any
  other file.
- **To Claude.** What a tool returns (a map's outline, a section's text) becomes part of your
  Claude Code conversation, which goes to Anthropic as everything else in it does.
- **From the Anur app.** Anur sends anonymous usage counts to PostHog (labels and counts only,
  never doc text, file names, paths or who you are), which you can turn off in Settings → General
  → Share usage data. A run started with `anur_run_action` runs your own agent, as Anur does when
  you click. See Anur's [README](https://github.com/HeyAnurAI/Anur#readme) for the app.

## More

- [Anur](https://heyanur.ai) and its [source](https://github.com/HeyAnurAI/Anur)
- Issues: https://github.com/HeyAnurAI/Anur/issues
- License: Apache-2.0
