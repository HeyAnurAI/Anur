# Installing Anur's MCP server (for agents)

These steps are for an agent, such as Cline, that sets up Anur's MCP server for a person. Anur's server ships inside the Anur desktop app: it isn't an npm or Python package, and it needs no API key.

## 1. Make sure Anur is installed

- **macOS:** look for `/Applications/Anur.app`. If it isn't there, run `brew install heyanurai/tap/anur`. Without Homebrew, run `curl -fsSL https://apps.heyanur.ai/install.sh | sh`.
- **Windows:** look for `%LOCALAPPDATA%\Programs\Anur\Anur.exe`. If it isn't there, ask the person to download and run https://apps.heyanur.ai/windows/AnurSetup.exe. It installs for their account without an administrator.

## 2. Add the server to the MCP settings

Add one server named `anur`. It runs on Anur's own binary, with `ELECTRON_RUN_AS_NODE=1`. Replace `<home>` with the person's home folder, written out in full.

**macOS:**

```json
{
  "mcpServers": {
    "anur": {
      "command": "/Applications/Anur.app/Contents/MacOS/Anur",
      "args": ["/Applications/Anur.app/Contents/Resources/app.asar/out/main/mcp-server.js"],
      "env": {
        "ELECTRON_RUN_AS_NODE": "1",
        "ANUR_TERMINAL": "<home>/Library/Application Support/Anur Desktop/agent/terminal.json"
      }
    }
  }
}
```

**Windows** (`<local>` is `%LOCALAPPDATA%`, and `<roaming>` is `%APPDATA%`, both written out in full):

```json
{
  "mcpServers": {
    "anur": {
      "command": "<local>\\Programs\\Anur\\Anur.exe",
      "args": ["<local>\\Programs\\Anur\\resources\\app.asar\\out\\main\\mcp-server.js"],
      "env": {
        "ELECTRON_RUN_AS_NODE": "1",
        "ANUR_TERMINAL": "<roaming>\\Anur Desktop\\agent\\terminal.json"
      }
    }
  }
}
```

`ANUR_TERMINAL` is how the server finds the running app. The file exists only once Anur has been opened. Until then the server still works: its tools read and write the folder's Markdown from disk.

## 3. Check it

Call `anur_outline` on any Markdown file in the workspace. It should list the file's headings. Opening a doc in the app with `anur_open` needs Anur running.

## Notes

- If the person uses Claude Code, Kiro, GitHub Copilot CLI, OpenCode, Grok CLI, Codex or Gemini (Google's Antigravity CLI), switching that agent on in Anur's Settings → Agents adds this same server for them.
- The server sends nothing off the computer. It talks to Anur over a local socket that only the person's account can open.
