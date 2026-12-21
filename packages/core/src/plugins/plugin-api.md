# @anur/plugin-api

The types and schemas an [Anur](https://heyanur.ai) plugin builds against: the context Anur gives
it (`PluginContext`), what it gives back (`PluginInstance`), its manifest (`FeedPlugin`), its
panel (`PanelPiece`) and task trackers (`TaskTracker`). Generated from Anur's core by
`pnpm plugin-api:publish` in HeyAnurAI/Anur; never edit this repo by hand.

```json
"devDependencies": { "@anur/plugin-api": "github:HeyAnurAI/plugin-api#v<version>" }
```

The major version is Anur's runtime API (`RUNTIME_API`): a plugin's manifest `apiVersion` names the
one it needs.

- [What a plugin is](#what-a-plugin-is)
- [Start a plugin](#start-a-plugin)
- [The manifest](#the-manifest)
- [`activate` and the context](#activate-and-the-context)
- [A whole example: a panel that counts the page's words](#a-whole-example-a-panel-that-counts-the-pages-words)
- [Panels](#panels)
- [Settings](#settings)
- [Actions and the status bar](#actions-and-the-status-bar)
- [Asking the person's agent](#asking-the-persons-agent)
- [Running programs, secrets and the browser](#running-programs-secrets-and-the-browser)
- [Anur's voice](#anurs-voice)
- [A task tracker](#a-task-tracker)
- [Testing](#testing)
- [Building and releasing](#building-and-releasing)
- [Rules](#rules)

## What a plugin is

One ES module that exports `activate`. Anur calls it once for each folder the plugin is on in,
with a `PluginContext` for that folder, and calls `stop` on what it returns when the plugin is
switched off or the folder closes. Anur draws everything a person sees (settings, buttons, the
panel, the status bar item) from what the plugin declares and says; the module only does the work.

Plugins run in Anur's Mac and Windows apps (Node, in the app's main process) and, where a plugin
allows it, on the web map. Anur's feed installs only plugins it has signed: today those are Anur's
own (`kind: "standard"`), such as [git-plugin](https://github.com/HeyAnurAI/git-plugin),
[linear-plugin](https://github.com/HeyAnurAI/linear-plugin) and
[video-plugin](https://github.com/HeyAnurAI/video-plugin).

## Start a plugin

Use [HeyAnurAI/plugin-template](https://github.com/HeyAnurAI/plugin-template) ("Use this
template"), then:

1. In `manifest.json`, set `id` (lowercase: `wordcount`), `name` and `what`; in `package.json`,
   set `name` to `<id>-plugin`.
2. Write the plugin in `src/index.ts`.
3. `pnpm install`, then `pnpm test` (typecheck and tests).

```
manifest.json      what Anur shows and checks: the feed entry, less its file and hash
src/index.ts       export function activate(ctx: PluginContext): PluginInstance
test/*.test.ts     vitest, with a context made of only what the plugin uses
plugin.config.mjs  optional: values put into the build
```

## The manifest

`manifest.json` is the plugin's feed entry (`FeedPlugin`) without `file` and `sha256`, which the
feed adds. Anur checks it against `FeedPlugin` before the plugin starts.

```json
{
  "id": "wordcount",
  "name": "Word count",
  "what": "Counts the words on the page in front, and how long it takes to read.",
  "version": "0.1.0",
  "apiVersion": 7,
  "kind": "standard",
  "platforms": ["mac", "windows"],
  "panel": { "name": "Word count", "icon": "text" },
  "settings": [
    {
      "type": "choice",
      "key": "pace",
      "label": "Reading pace",
      "choices": [
        { "value": "200", "label": "Slow" },
        { "value": "250", "label": "Usual" }
      ],
      "default": "250",
      "panel": true
    }
  ],
  "actions": [{ "id": "recount", "label": "Count again" }]
}
```

| Field          | What                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`           | `^[a-z][a-z0-9-]{1,40}$`; also the built file's name.                                                                                      |
| `name`, `what` | Its name, and one sentence on what it does (Settings shows both).                                                                          |
| `version`      | `x.y.z`. Bump it for every change that should reach people.                                                                                |
| `apiVersion`   | The `RUNTIME_API` it needs: 7 for this package's 7.x.                                                                                      |
| `kind`         | `"standard"`: made by Anur.                                                                                                                |
| `platforms`    | `"mac"`, `"windows"`, `"web"`; left out, everywhere. Elsewhere it never starts.                                                            |
| `icon`         | Its card's icon in Settings, from Anur's own set.                                                                                          |
| `settings`     | `PluginSetting`s Anur draws per folder: `toggle`, `choice`, `text` (`multiline` for a few lines). `panel: true` sets it in the panel only. |
| `personal`     | Its settings are the person's own: kept on this computer, never in the folder or offered to teammates.                                     |
| `actions`      | Buttons in its settings, by the action they run.                                                                                           |
| `panel`        | A panel of its own on the left: its `name` and ribbon `icon`.                                                                              |
| `tracker`      | A task tracker it connects: `name` ("Create Linear issue"), `icon`, `place` ("team").                                                      |
| `openFrom`     | A way to open a folder from elsewhere (`{ "label": "Open from GitHub" }`); the module then exports an `OpenFrom` too.                      |

## `activate` and the context

```ts
import type { PluginContext, PluginInstance } from "@anur/plugin-api";

export function activate(ctx: PluginContext): PluginInstance {
  ctx.status({ text: "Word count is on" });
  return { stop: () => ctx.status(null) };
}
```

What `PluginContext` gives, for the one folder it was made for:

| Member                                   | What                                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `folder`, `inICloud`, `person`           | The folder's path, whether it syncs through iCloud Drive, and who the person is (`name`, `handle`).        |
| `setting(key)`, `setSetting(key, value)` | A declared setting's value in this folder, typed as declared.                                              |
| `page()`, `onPage(fn)`                   | The page in front (`path`, `read()` for its saved text), or null; hear when it changes (returns the stop). |
| `panel(pieces)`                          | What the plugin's panel shows; null empties it.                                                            |
| `status(s)`                              | Its status bar item: `text`, `tone`, the `lines` and `actions` a click shows; null for none.               |
| `notify(text, tone)`                     | A note to the person, once.                                                                                |
| `ask(text, opts)`                        | One question to the person's own agent, outside any chat.                                                  |
| `voice`                                  | Anur's voice: `ready()`, `speak(text)` as a WAV.                                                           |
| `run(cmd, args, opts)`                   | Runs a program with the person's login PATH; never throws for a non-zero exit.                             |
| `secret`                                 | One encrypted secret for the plugin (`get`, `set`; null clears it).                                        |
| `openExternal(url)`, `trash(file)`       | Open a link in the browser; move a file to the Trash.                                                      |
| `every(ms, fn)`, `onQuit(fn)`            | Run on a timer (at least 2 s; returns the stop); run before Anur quits.                                    |
| `filesChanged()`                         | Tell Anur the folder's files changed outside it, as a pull does.                                           |
| `subscribe?(channel, fn)`                | Where the app has it: live notices on a channel of Anur's backend.                                         |

What `activate` returns (`PluginInstance`): `actions` by id, `settingsChanged` (a setting changed in
this folder), `tracker` (a `TaskTracker`), and `stop`.

## A whole example: a panel that counts the page's words

With the manifest above:

```ts
import type { PanelPiece, PluginContext, PluginInstance, PluginPage } from "@anur/plugin-api";

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

export function activate(ctx: PluginContext): PluginInstance {
  let count: { page: string; words: number } | null = null;

  const draw = () => {
    const pieces: PanelPiece[] = count
      ? [
          { type: "text", label: count.page, value: `${String(count.words)} words` },
          {
            type: "text",
            value: `About ${String(Math.ceil(count.words / Number(ctx.setting<string>("pace"))))} min to read`,
            quiet: true,
          },
          { type: "setting", key: "pace" },
          {
            type: "buttons",
            buttons: [{ action: "recount", label: "Count again", primary: true }],
          },
        ]
      : [{ type: "text", value: "Open a page to count its words." }];
    ctx.panel(pieces);
  };

  const read = async (page: PluginPage | null) => {
    count = page ? { page: page.path, words: words(await page.read()) } : null;
    draw();
  };

  void read(ctx.page());
  const stopPage = ctx.onPage((page) => void read(page));

  return {
    actions: {
      recount: async () => {
        const page = ctx.page();
        // An action's string is shown to the person as what went wrong; undefined is success.
        if (!page) return "Open a page first.";
        await read(page);
        ctx.notify(`${String(count?.words ?? 0)} words`);
        return undefined;
      },
    },
    settingsChanged: draw,
    stop: () => {
      stopPage();
      ctx.panel(null);
    },
  };
}
```

## Panels

A plugin whose manifest declares `panel` gets a panel on the left. It says what the panel shows,
top to bottom, with `ctx.panel(pieces)`, and calls it again whenever that changes. At most 24
pieces; `PanelPieces` is the schema Anur checks them with, and pieces it can't draw are refused
whole (the panel keeps what it showed before).

| Piece                                             | What                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `{ type: "text", label?, value, quiet? }`         | A line of words; `quiet` draws it small and grey.                                                 |
| `{ type: "setting", key, needs? }`                | One of its settings, drawn as Settings draws it; `needs: "voice"` keeps it off until voice is on. |
| `{ type: "agent", key }`                          | A picker for who answers `ask`, kept under the text setting `key`.                                |
| `{ type: "buttons", buttons, note? }`             | Up to 3 buttons, each running an action; `primary` is the one to press; `icon: "trash"`.          |
| `{ type: "steps", steps, progress? }`             | Work under way: each step `done`, `now` or `todo`, and progress 0 to 1.                           |
| `{ type: "working", agent, since, doing? }`       | The agent at work, as a chat shows it.                                                            |
| `{ type: "media", kind, file, label? }`           | A video, audio or image file it made, by its full path.                                           |
| `{ type: "list", title?, action, rows, remove? }` | Rows; a press runs `action` with the row's `id`; `remove` adds a trash icon per row.              |

Work under way, with the agent writing:

```ts
ctx.panel([
  {
    type: "steps",
    steps: [
      { label: "Read the page", state: "done" },
      {
        label: "Write the summary",
        state: "now",
        working: { agent: "Claude Code", since: Date.now() },
      },
      { label: "Save it", state: "todo" },
    ],
    progress: 0.4,
  },
  { type: "buttons", buttons: [{ action: "cancel", label: "Cancel" }] },
]);
```

## Settings

Declare them in the manifest; read them with `ctx.setting<T>(key)`, typed as declared (`boolean` for
a toggle, `string` for a choice or text), and change them with `ctx.setSetting`. Anur calls
`settingsChanged` when the person changes one. Settings are per folder, and travel with the folder
to teammates unless the plugin is `personal`.

```ts
const on = ctx.setting<boolean>("narration");
const length = Number(ctx.setting<string>("length"));
await ctx.setSetting("length", "60");
```

## Actions and the status bar

An action is a function in `actions`, by id. It runs from a settings button (`actions` in the
manifest), a panel button, a status bar button or a list row (given the row's `id`). It resolves to
`undefined` when it went well, or a sentence saying what went wrong, which Anur shows. A thrown
Error's message is shown the same way.

```ts
ctx.status({
  text: "Synced",
  tone: "ok",
  lines: [{ label: "Repo", value: "HeyAnurAI/voice", href: "https://github.com/HeyAnurAI/voice" }],
  actions: [{ id: "sync", label: "Sync now" }],
});
```

## Asking the person's agent

`ctx.ask(text)` puts one question to the person's own coding agent (Claude Code, Codex and the
others Anur runs), outside any chat. The agent uses no tools and reads only `text`, so put
everything it needs in it. It resolves to the answer's text, or null when no agent answered in
time (three minutes unless `timeoutMs` says).

```ts
const page = ctx.page();
if (page) {
  const answer = await ctx.ask(
    `Summarise this page in three bullet points:\n\n${await page.read()}`,
    {
      timeoutMs: 120_000,
      pick: ctx.setting<string>("model"), // what an `agent` piece kept; left out, a new chat's agent
      tokens: (n) => console.log(`${String(n)} tokens`),
      working: ({ agent, writing }) => console.log(agent, writing ? "writing" : "thinking"),
    },
  );
  if (answer === null) ctx.notify("Your agent didn't answer. Check it's connected.", "warn");
}
```

`readAgentPick(text)` reads an `agent` piece's kept setting back as an `AgentPick`. To set the
starting choices, give the text setting a default such as
`{"picks":[{"id":"effort","value":"low"}]}`.

## Running programs, secrets and the browser

```ts
const { code, stdout, stderr } = await ctx.run("git", ["status", "--porcelain"], {
  cwd: ctx.folder,
  timeoutMs: 10_000,
});

await ctx.secret.set(JSON.stringify({ token })); // encrypted on this computer, never in the folder
const saved = await ctx.secret.get();

await ctx.openExternal("https://linear.app/oauth/authorize?…"); // a sign-in in the browser
```

`run` never throws for a non-zero exit: check `code`. Tests can run programs as `ctx.run` does with
`runWith` from `@anur/plugin-tools/test`.

## Anur's voice

```ts
if (await ctx.voice.ready()) {
  const wav = await ctx.voice.speak("Your video is ready."); // at most 600 characters a call
}
```

`ready()` is false while voice is off, still downloading, or where the app has none.

## A task tracker

A plugin that connects a tracker (Linear, Jira, Asana) declares `tracker` in its manifest and
returns a `TaskTracker` from `activate`. Anur then draws a box's issue tag, card and menu the same
way for every tracker, and keeps headings in step with issue states.

```ts
import type { PluginContext, PluginInstance, TaskTracker, TrackerIssue } from "@anur/plugin-api";

export function activate(ctx: PluginContext): PluginInstance {
  const tracker: TaskTracker = {
    owns: (url) => url.startsWith("https://tracker.example.com/"),
    state: async () => ({ ready: true, connected: (await ctx.secret.get()) !== null, places: [] }),
    connect: async () => {
      await ctx.openExternal("https://tracker.example.com/oauth");
      return { ready: true, connected: false, places: [] };
    },
    disconnect: () => ctx.secret.set(null),
    create: async (title, place, more): Promise<TrackerIssue> => {
      throw new Error(`Not written yet: ${title} in ${place} (${more?.status ?? "pending"})`);
    },
    read: async () => [],
    setStatus: async () => {},
  };
  return { tracker };
}
```

Statuses are read as five (`TrackerStatus`: `pending`, `in_progress`, `done`, `blocked`,
`cancelled`). `watch`, `update`, `search` and `members` are optional. A failing call throws an
Error whose message a person can read. [linear-plugin](https://github.com/HeyAnurAI/linear-plugin)
is the full example.

## Testing

Give `activate` a context with only what the plugin uses:

```ts
import type { PluginContext } from "@anur/plugin-api";
import { PanelPieces } from "@anur/plugin-api";
import { expect, it } from "vitest";
import { activate } from "../src/index.ts";

it("counts the page in front", async () => {
  const panels: unknown[] = [];
  const ctx = {
    page: () => ({ path: "plan.md", read: async () => "one two three" }),
    onPage: () => () => {},
    panel: (p: unknown) => panels.push(p),
    setting: () => "250",
  } as unknown as PluginContext;
  activate(ctx);
  await new Promise((r) => setTimeout(r, 0));
  const last = panels.at(-1);
  expect(PanelPieces.safeParse(last).success).toBe(true); // Anur would draw it
  expect(JSON.stringify(last)).toContain("3 words");
});
```

Check panels with `PanelPieces` and a manifest with `FeedPlugin`, as Anur does.

## Building and releasing

- `pnpm build` (`anur-plugin build` from [plugin-tools](https://github.com/HeyAnurAI/plugin-tools))
  bundles `src/index.ts` into `dist/<id>-<version>.mjs`.
- Every change that should reach people bumps `version` in `manifest.json`.
- On a merge to main, the template's GitHub Actions test, build and make the release `v<version>`.
- A release reaches nobody by itself: Anur's [plugin-feed](https://github.com/HeyAnurAI/plugin-feed)
  names the version, then signs and publishes the feed that Anur installs from.

## Rules

- Draw nothing yourself: say what to show (`panel`, `status`, `notify`) and Anur draws it.
- Stop what you start: return the stops from `onPage` and `every` from `stop`.
- Never keep secrets in the folder: use `ctx.secret`.
- Never throw for an expected failure in an action: return the sentence to show.
- Pass everything `ask` needs in its text: the agent reads nothing else.
- Keep `apiVersion` to the `RUNTIME_API` whose features you use.
