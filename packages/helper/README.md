# Anur Connect

Anur Connect lets the map on the web reach the person's own agent: a loopback socket for one paired page, and the map's tools for the agent it runs. It is one small Swift program (`mac/`), a menu-bar app; `src/protocol.ts` is what the page and the app say to each other, and `src/shared.ts` is the prompt, tools and numbers the app bundles as `shared.json`, so TypeScript stays the one source.

- **Pairing:** the link carries a one-time code and when it expires (10 minutes); the page trades the code for a token it keeps. The browser's Origin and Host are checked in the handshake.
- **The agent:** found from the login shell's PATH, so an app opened from Finder finds it too. Each turn gets the map's tools over MCP on a second loopback port, with a token of its own. The page names the agent only from what the app reports, and checks every tool call itself.
- **In a terminal:** `pnpm map:helper` builds it for this Mac and runs it there (`AnurConnect --serve`).
- **Tests:** `src/server.test.ts` drives the real binary with a fake `claude`; macOS only.
- **Build:** `pnpm --filter @anur/helper app --identity "<Developer ID>"` makes the app for Apple silicon and Intel, and a disk image laid out as Anur's. The disk image still needs notarising before anyone else opens it.
