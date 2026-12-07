// A stand-in for `claude` in the tests: records what it was given and acts
// as ANUR_FAKE_MODE says. Run with node by the test's own shebang.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const dir = process.env.ANUR_FAKE;
const mode = process.env.ANUR_FAKE_MODE ?? "done";
const args = process.argv.slice(2);
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const event = (e) => out({ type: "stream_event", event: e });

if (args[0] === "--version") {
  out("2.1.337 (Claude Code)");
  process.exit(0);
}

if (args[0] === "auth") {
  if (args[1] === "login") writeFileSync(path.join(dir, "signed-in"), "");
  else out({ loggedIn: mode !== "signed-out" || existsSync(path.join(dir, "signed-in")) });
  process.exit(0);
}

// Asked for its models and mode, as Claude Code answers any client: no turn.
if (args.includes("--input-format")) {
  out({
    type: "control_response",
    response: {
      subtype: "success",
      request_id: "anur",
      response: {
        current_permission_mode: "auto",
        models: [
          {
            value: "default",
            displayName: "Default (recommended)",
            description: "Opus 5.5",
            supportsEffort: true,
            supportedEffortLevels: ["low", "medium", "high"],
          },
          { value: "opus", displayName: "Opus 5.5", description: "Complex tasks" },
          { value: "claude-opus-4-8", displayName: "Opus 4.8", description: "", overflow: true },
        ],
      },
    },
  });
  process.exit(0);
}

const prompt = readFileSync(0, "utf8");
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith("CLAUDE")));
appendFileSync(
  path.join(dir, "turns.jsonl"),
  `${JSON.stringify({ args, prompt, env, pid: process.pid })}\n`,
);
const value = (flag) => args[args.indexOf(flag) + 1];

const answer = () => {
  event({ type: "message_start" });
  event({ type: "content_block_delta", delta: { type: "text_delta", text: "Hi" } });
  out({ type: "result", is_error: false, result: "Hi" });
  process.exit(0);
};

if (mode === "no-session" && args.includes("--resume")) {
  process.stderr.write(`No conversation found with session ID: ${value("--resume")}\n`);
  process.exit(1);
} else if (mode === "tools") {
  const { url, headers } = JSON.parse(readFileSync(value("--mcp-config"), "utf8")).mcpServers.map;
  const rpc = (method, params = {}) => JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const post = (h, body = rpc("tools/call", { name: "read_map", arguments: {} })) =>
    fetch(url, { method: "POST", headers: h, body });
  const refused = [
    (await post({})).status,
    (await post({ ...headers, Origin: "http://localhost:4390" })).status,
  ];
  const list = await (await post(headers, rpc("tools/list"))).json();
  const said = await (await post(headers)).json();
  const bad = await (
    await post(headers, rpc("tools/call", { name: "change_map", arguments: { changes: "x" } }))
  ).json();
  writeFileSync(path.join(dir, "tools.json"), JSON.stringify({ url, refused, list, said, bad }));
  answer();
} else if (mode === "steps") {
  // A step of its own and a subagent's, which stays inside it.
  const use = (id, name, input, parent = null) =>
    out({
      type: "assistant",
      parent_tool_use_id: parent,
      message: { content: [{ type: "tool_use", id, name, input }] },
    });
  use("s1", "mcp__claude_ai_Gmail__send_email", { to: "a@b.c" });
  use("s2", "Bash", { command: "ls", description: "List files" }, "s1");
  out({
    type: "user",
    parent_tool_use_id: null,
    message: { content: [{ type: "tool_result", tool_use_id: "s1", is_error: false }] },
  });
  answer();
} else if (mode === "permission") {
  const { url, headers } = JSON.parse(readFileSync(value("--mcp-config"), "utf8")).mcpServers.map;
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "ask_permission",
      arguments: { tool_name: "Bash", input: { command: "ls" }, tool_use_id: "u1" },
    },
  });
  const said = await (await fetch(url, { method: "POST", headers, body })).json();
  writeFileSync(path.join(dir, "permission.json"), JSON.stringify(said));
  answer();
} else if (mode === "gate") {
  const wait = () => (existsSync(path.join(dir, "release")) ? answer() : setTimeout(wait, 50));
  wait();
} else if (mode === "hang") {
  process.on("SIGTERM", () => {
    writeFileSync(path.join(dir, `stopped-${String(process.pid)}`), "");
    process.exit(0);
  });
  setInterval(() => undefined, 1000);
} else answer();
