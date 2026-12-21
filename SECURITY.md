# Security

## Reporting a vulnerability

Please report it privately, through
[GitHub's private vulnerability reporting](https://github.com/HeyAnurAI/Anur/security/advisories/new),
not in a public issue. Say what it affects (the Mac or Windows app, Anur Connect, the map on the
web, the MCP server or a plugin), how to reproduce it, and what it lets someone do. You'll hear
back within three working days, and a fix goes out in the next release.

## Supported versions

Fixes go into the latest release, which is the only supported version. The apps and Anur Connect
update themselves.

## What Anur guards

- The MCP server talks to the app over a local socket that only your account can use, and the app
  answers only requests carrying a token it gave out.
- Anur Connect listens on `127.0.0.1`, and takes calls only from the map's own site, paired with a
  one-time code or the token kept on your Mac.
- Websites open in Anur's browser run sandboxed, with no access to Anur. Agents can use that browser
  only while you allow it in Settings.
- Plugins from Anur's feed install only when the feed is signed by Anur and the file matches its hash.
- A plugin's sign-in is encrypted with your system's own key store, and never written to your folder.

Anur runs your own coding agent, with the tools and permissions you gave it. What the agent itself
does with them is its maker's to fix; a way around a limit Anur sets on it is ours, so report that here.
