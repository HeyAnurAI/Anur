# Anur on the web

One address: the Mac app's own interface (`packages/desktop/src/renderer/src/App.tsx`), unchanged, on folders on the person's Mac, through Anur Connect (Design - Web Spaces). No account, and no server of ours holds a doc: files are read and written on the Mac.

```
page (static) ── WebSocket on 127.0.0.1 ── Anur Connect ── agent host ── the person's agent
   │                                          │
   the Mac app's interface                    the Mac app's own folder, doc and map code
```

- `src/main.tsx` starts it as the Mac app's window starts, with the web's bridge (`bridge.ts`) as its `window.anur`: the Mac app's requests go to Connect by their own names, and the web answers the rest it can.
- Until Connect answers, the page shows the Connect screen (`Connect.tsx`): Download for Mac, Open Anur Connect. The web maps only through Connect.
- `app:info` says `platform: "web"`, and `renderer/src/web-host.ts` is where the interface differs on the web: its Settings, private chats, no Finder.
- A doc's chats run in Connect's agent host as the Mac app's main runs them: one `Threads` a folder (`agent/space-host.ts`), the same request handlers (`main/threads/thread-requests.ts`), and the hub linked to the host in the same process (`HostLink`, `threads/hub.ts`). Chats are private on the web, kept in Connect's data folder.
- Decisions and My tasks are served the same way (`decision-requests.ts`, `task-requests.ts`). Decisions kept for every space go into Claude Code's own file only; which other agents are on is the Mac app's to say.
- A chat about the whole space and a chat's Undo run in Connect too; the system map's chats don't, as the system map isn't on the web.
- A folder's other requests (search, ink, table widths, links after a move, journal, recovery, bases, drawings, templates, storage) are served the same way (`folder-requests.ts`, `space-requests.ts`).
- What the web answers itself (`bridge.ts`): the tour, remembered in this browser; Print, by the browser's own; and, as the Mac app does with none, what only the Mac has (What's new, the Markdown opener, Finder's clipboard, Anur's browser, past Claude Code chats, the system map). People aren't on the web. Task trackers, such as Linear, run in Connect with the Mac app's code (`trackers/folder-trackers.ts`); the plugin signs in through its own server on 127.0.0.1.
- Plugins run in Connect as in the Mac app (`plugins/folder-plugins.ts`, `plugins/plugins.ts`): installed in Connect's data folder, started for each folder a page opens, their sign-ins locked with the Mac's Keychain (`agent/keychain-lock.ts`). Settings shows Core plugins, Plugins and Storage on the web.
- `window.anurUnserved()` in the console lists what the interface asked that the web doesn't answer yet.

## Run it

1. `pnpm map:web` serves the built page at http://localhost:4390.
2. `pnpm map:helper` starts the helper and opens the page already paired. Use Chrome.

People without the repo use **Anur Connect**, the menu-bar app that is the helper: the page offers it as Download for Mac, and opens it with `anur-connect://open`. `pnpm --filter @anur/helper app --identity "<Developer ID>"` builds it and its disk image into `packages/helper/dist`.

`ANUR_MAP_URL` is the one setting for where the map lives; the helper pairs only with that origin. `ANUR_MAP_MODEL` picks the model, `ANUR_MAP_PORT` the helper's port, `ANUR_MAP_OPEN=0` prints the link instead of opening it.

Threads work as on the desktop: one direction on one box, each with its own session, never seeing another's chat. Options hang on the map under the box they're for, with Add, Explore and Skip.

## Who gets in

The page opens without signing in (Harshit, 2026-12-15).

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
