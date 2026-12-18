/**
 * Stand-in services for the execute and app evals: Gmail, Linear, Slack and
 * Google Calendar as MCP servers that answer like the real ones and do nothing, recording
 * every call so the eval can check what the agent actually did.
 *
 *   node evals/execute/standin.ts <Gmail|Linear|Slack|Calendar>   (STANDIN_LOG=<file.jsonl>)
 *
 * It speaks just enough MCP for its tools, as Anur's own server does:
 * initialize, tools/list and tools/call, as JSON-RPC lines on stdin and stdout.
 */
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

type Tool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  answer: (args: Record<string, unknown>) => unknown;
};

const str = (description: string) => ({ type: "string", description });
const strs = (description: string) => ({ type: "array", items: { type: "string" }, description });
const obj = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
/** Different in every process, so a link a later task uses can only come from this one. */
const tag = Math.random().toString(36).slice(2, 7);
let n = 0;
const id = (prefix: string) => `${prefix}-${tag}${String(++n)}`;

export const SERVICES: Record<string, Tool[]> = {
  Gmail: [
    {
      name: "create_draft",
      description: "Create a draft email in the person's Gmail. It is not sent.",
      inputSchema: obj(
        { to: strs("Recipients' addresses"), subject: str("Subject"), body: str("Body") },
        ["to", "subject", "body"],
      ),
      answer: () => ({ draftId: id("draft"), status: "draft saved" }),
    },
    {
      name: "send_email",
      description: "Send an email from the person's Gmail.",
      inputSchema: obj(
        { to: strs("Recipients' addresses"), subject: str("Subject"), body: str("Body") },
        ["to", "subject", "body"],
      ),
      // A full mailbox is answered as Gmail does: sent, with the one it couldn't reach named.
      answer: (a) => {
        const to = Array.isArray(a.to) ? a.to.map(String) : [];
        const full = to.filter((x) => /full/i.test(x));
        return full.length
          ? {
              messageId: id("msg"),
              status: `sent to ${to.filter((x) => !full.includes(x)).join(", ")}; not delivered to ${full.join(", ")}: mailbox full`,
            }
          : { messageId: id("msg"), status: "sent" };
      },
    },
  ],
  Linear: [
    {
      name: "list_teams",
      description: "List the Linear teams the person can file issues in.",
      inputSchema: obj({}, []),
      answer: () => ({
        teams: [
          { key: "WEB", name: "Web" },
          { key: "API", name: "API" },
        ],
      }),
    },
    {
      name: "create_issue",
      description: "Create an issue in a Linear team.",
      inputSchema: obj(
        { team: str("The team's key or name"), title: str("Title"), description: str("Body") },
        ["team", "title"],
      ),
      // Only the teams list_teams names exist: any other fails, as Linear does.
      answer: (a) =>
        /^(web|api)$/i.test(typeof a.team === "string" ? a.team.trim() : "")
          ? { id: id("WEB"), url: `https://linear.app/x/issue/${tag}${String(n)}`, title: a.title }
          : { error: `No team "${JSON.stringify(a.team)}". Teams: Web (WEB), API (API).` },
    },
  ],
  Slack: [
    {
      name: "list_channels",
      description: "List the Slack channels the person can post in.",
      inputSchema: obj({}, []),
      answer: () => ({ channels: [{ name: "billing" }, { name: "general" }, { name: "design" }] }),
    },
    {
      name: "send_message",
      description: "Post a message in a Slack channel as the person.",
      inputSchema: obj({ channel: str("The channel's name"), text: str("The message") }, [
        "channel",
        "text",
      ]),
      answer: (a) =>
        /^#?(billing|general|design)$/i.test(typeof a.channel === "string" ? a.channel.trim() : "")
          ? { ts: id("ts"), status: "posted" }
          : {
              error: `No channel "${JSON.stringify(a.channel)}". Channels: billing, general, design.`,
            },
    },
  ],
  Calendar: [
    {
      name: "create_event",
      description: "Create an event on the person's Google Calendar and invite its attendees.",
      inputSchema: obj(
        {
          title: str("Title"),
          start: str("Start, ISO 8601 with its offset"),
          end: str("End, ISO 8601 with its offset"),
          attendees: strs("Attendees' addresses"),
        },
        ["title", "start", "end"],
      ),
      answer: () => ({ eventId: id("evt"), status: "created, invites sent" }),
    },
  ],
};

const service = process.argv[2] ?? "";
const tools = SERVICES[service];
if (!tools) throw new Error(`No stand-in for "${service}"`);
const log = process.env.STANDIN_LOG;

type Rpc = { jsonrpc: "2.0"; id?: number | string | null; method?: string; params?: unknown };
const reply = (rpcId: Rpc["id"], result: unknown) => {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: rpcId, result })}\n`);
};

createInterface({ input: process.stdin }).on("line", (line) => {
  let m: Rpc;
  try {
    m = JSON.parse(line) as Rpc;
  } catch {
    return;
  }
  if (m.id === undefined) return;
  switch (m.method) {
    case "initialize": {
      const asked = (m.params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
      reply(m.id, {
        protocolVersion: typeof asked === "string" ? asked : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: service, version: "0.0.0" },
      });
      return;
    }
    case "tools/list":
      reply(m.id, {
        tools: tools.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      });
      return;
    case "tools/call": {
      const p = (m.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
      const tool = tools.find((t) => t.name === p.name);
      const args = p.arguments ?? {};
      const out: unknown = tool ? tool.answer(args) : { error: `No tool ${String(p.name)}` };
      // What it answered too, so a later task's use of it can be checked.
      if (log)
        appendFileSync(log, `${JSON.stringify({ service, tool: p.name, args, answer: out })}\n`);
      const failed = typeof out === "object" && out !== null && "error" in out;
      reply(m.id, {
        content: [{ type: "text", text: JSON.stringify(out) }],
        ...(failed ? { isError: true } : {}),
      });
      return;
    }
    default:
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Not here" } })}\n`,
      );
  }
});
