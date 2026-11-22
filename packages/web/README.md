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

People without the repo use **Anur Connect**, a menu-bar app that runs the same helper: the page offers it as Download for Mac, and opens it with `anur-connect://open`. `pnpm --filter @anur/helper app --node <official node> [--node-x64 <official x64 node>] --identity "<Developer ID>"` builds it and its disk image into `packages/helper/dist`; `--dev-node <any node>` builds one that runs on this Mac only.

`ANUR_MAP_URL` is the one setting for where the map lives; the helper pairs only with that origin. `ANUR_MAP_MODEL` picks the model, `ANUR_MAP_PORT` the helper's port, `ANUR_MAP_OPEN=0` prints the link instead of opening it.

Threads work as on the desktop: one direction on one box, each with its own session, never seeing another's chat. Options hang on the map under the box they're for, with Add, Explore and Skip.

## Hosting

AWS Amplify Hosting (us-east-2) builds `packages/web` from the `web-live` branch with `amplify.yml`, and serves it with the headers in `customHttp.yml`. Merging to main deploys nothing: moving `web-live` to main is the deploy.

For a hosted page, start the helper with its address, as its Connect screen shows: `ANUR_MAP_URL=https://<the address> pnpm map:helper`.

## Not in the demo

- Notarising and publishing Anur Connect (`apps/Anur-Connect.dmg` on spaces.hianur.com), and updating it by itself.
- The domain.
- Safari, and a browser on another device: both need a relay.
- Images and drawings in boxes, proposed actions with Run, branching a thread, files and the web for the agent.
- Anthropic's terms for running Claude Code in a product are to be confirmed before anyone outside uses it.
