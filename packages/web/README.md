# The map on the web (demo)

One map in the browser, and the person's own Claude Code on their Mac. No account, no server of ours.

```
page (static) ── WebSocket on 127.0.0.1 ── helper ── claude -p ── Anthropic
   │                                          │
   map, threads, their sessions               the map's tools, carried out by the page
   in IndexedDB
```

## Run it

1. `pnpm map:web` serves the built page at http://localhost:4390.
2. `pnpm map:helper` starts the helper and opens the page already paired. Use Chrome.

`ANUR_MAP_URL` is the one setting for where the map lives; the helper pairs only with that origin. `ANUR_MAP_MODEL` picks the model, `ANUR_MAP_PORT` the helper's port, `ANUR_MAP_OPEN=0` prints the link instead of opening it.

Threads work as on the desktop: one direction on one box, each with its own session, never seeing another's chat. Options hang on the map under the box they're for, with Add, Explore and Skip.

## Not in the demo

- A packaged, signed helper and its updates.
- Hosting and the domain.
- Safari, and a browser on another device: both need a relay.
- Images and drawings in boxes, proposed actions with Run, branching a thread, files and the web for the agent.
- Anthropic's terms for running Claude Code in a product are to be confirmed before anyone outside uses it.
