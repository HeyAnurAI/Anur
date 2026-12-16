# The map on the web (demo)

One map in the browser, and the person's own Claude Code on their Mac. No account, and no server of ours holds the map; the hosted page lets in only people a founder approved.

```
page (static) ── WebSocket on 127.0.0.1 ── helper ── claude -p ── Anthropic
   │                                          │
   map, threads, their sessions               the map's tools, carried out by the page
   in IndexedDB
```

## Folders on the Mac

With an Anur Connect that answers them, **Folders** in the bar opens `space.html`: the Mac app's own interface (`packages/desktop/src/renderer/src/App.tsx`), unchanged, for folders on the person's Mac (Design - Web Spaces). It has the Mac app's start page and spaces, left panel, tabs, Map · Page and right panel.

- `src/space-main.tsx` starts it as the Mac app's window starts, with the web map's bridge (`bridge.ts`) as its `window.anur`: the Mac app's folder and file requests go to Connect by their own names, and the web answers the rest it can.
- `app:info` says `platform: "web"`: where the interface must differ on the web, it switches on that.
- Requests that belong to one doc on the Mac (map layout and marks, people, previews, chats) answer as the Mac app does for a folder with no section IDs until Connect serves them per doc; chats say they come in the next step.
- `window.anurUnserved()` in the console lists what the interface asked that the web doesn't answer yet.

## Run it

1. `pnpm map:web` serves the built page at http://localhost:4390.
2. `pnpm map:helper` starts the helper and opens the page already paired. Use Chrome.

People without the repo use **Anur Connect**, the menu-bar app that is the helper: the page offers it as Download for Mac, and opens it with `anur-connect://open`. `pnpm --filter @anur/helper app --identity "<Developer ID>"` builds it and its disk image into `packages/helper/dist`.

`ANUR_MAP_URL` is the one setting for where the map lives; the helper pairs only with that origin. `ANUR_MAP_MODEL` picks the model, `ANUR_MAP_PORT` the helper's port, `ANUR_MAP_OPEN=0` prints the link instead of opening it.

Threads work as on the desktop: one direction on one box, each with its own session, never seeing another's chat. Options hang on the map under the box they're for, with Add, Explore and Skip.

## Who gets in

The map opens after signing in with Google (`src/sign-in.ts`, `src/SignIn.tsx`): Anur's Cognito user pool in HeyAnurAI/AnurService (`AuthStack`, client `web`), the authorization-code flow with PKCE. Its client returns only to `https://spaces.heyanur.ai/` and `http://localhost:4390/`, so try it locally on port 4390; `VITE_SIGN_IN=off` skips it.

The waitlist is off for now: the hosted page opens for anyone. Built with `VITE_WAITLIST=on`, it opens only with a link made for one person, and anyone else sees one screen: leave an email to join the waitlist.

```
visitor ── joins on the page ──▶ "You're on the list" email
founder ── admin.heyanur.ai ──▶ Approve ──▶ "You're in" email, with the person's link
person ── opens the link ──▶ the map; the link is kept in that browser and checked on every load
```

- The waitlist, the two emails and the admin page live in HeyAnurAI/AnurService (`lambda/waitlist`, the public API at `api.heyanur.ai/unauthenticated`). `packages/services/src/waitlist` calls it; `src/gate.ts` decides, `src/Waitlist.tsx` is the screen.
- Deny, or Send link again, on the admin page ends a link: the next load shows the waitlist with "Your link no longer works."
- A page served from this Mac (`localhost`) keeps nobody out. To see the gate locally, build with `VITE_WAITLIST_API=/api` and follow `lambda/waitlist/local_server_test.go` in AnurService: it serves this page at `http://map.localhost:4392`, fakes the admin sign-in and shows the emails instead of sending them.
- The check runs in the page. It keeps out people without a link, not someone who reads the page's code.

## Hosting

AWS Amplify Hosting (app `map`, us-east-1, aws-anur) builds `packages/web` from the `web-live` branch with `amplify.yml`, and serves it at `https://spaces.heyanur.ai` (also `https://web-live.dsdgo1z69t65d.amplifyapp.com`) with the headers in `customHttp.yml`. Merging to main deploys nothing: moving `web-live` to main is the deploy.

For a hosted page, start the helper with its address, as its Connect screen shows: `ANUR_MAP_URL=https://<the address> pnpm map:helper`.

## Not in the demo

- The domain.
- Safari, and a browser on another device: both need a relay.
- Images and drawings in boxes, proposed actions with Run, branching a thread, files and the web for the agent.
- Anthropic's terms for running Claude Code in a product are to be confirmed before anyone outside uses it.
