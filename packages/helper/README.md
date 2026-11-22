# The helper, and Anur Connect

The helper lets the map on the web reach the person's own agent: a loopback socket for one paired page, and the map's tools for the agent it runs. `src/` is the helper; `mac/` is Anur Connect, the menu-bar app that keeps it running for people without the repo.

- **Pairing:** the helper's link carries a one-time code and when it expires (10 minutes); the page trades the code for a token it keeps.
- **The agent:** found from the login shell's PATH, as the Mac app finds it, so an app opened from Finder finds it too. The page names it only from what the helper reports.
- **Anur Connect** runs the helper as one executable, built with Node's single executable applications from an official Node (Homebrew's is split into libraries). It restarts the helper if it stops, passes on `anur-connect://` links, and offers Open at Login, off by default.
- **Build:** `pnpm app --node <official node> --node-x64 <official x64 node> --identity "<Developer ID>"`. The disk image still needs notarising before anyone else opens it.
