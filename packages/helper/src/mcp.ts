/**
 * Just enough MCP over HTTP for the map's tools, served by the helper to the
 * Claude Code it started and to nothing else.
 */
import { z } from "zod";
import { TOOLS, ToolCall } from "./protocol.ts";

export const SERVER = "map";
export const TOOL_NAMES = Object.keys(TOOLS).map((name) => `mcp__${SERVER}__${name}`);

const Rpc = z.object({
  id: z.union([z.string(), z.number()]).nullish(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).nullish(),
});

export type RunTool = (tool: ToolCall) => Promise<{ ok: boolean; text: string }>;

/** The answer to one request; null for a notification, which has none. */
export async function answerMcp(body: unknown, run: RunTool): Promise<object | null> {
  const request = Rpc.safeParse(body);
  if (!request.success)
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } };
  const { id, method, params } = request.data;
  if (id === undefined || id === null) return null;
  const result = (value: object) => ({ jsonrpc: "2.0", id, result: value });
  switch (method) {
    case "initialize":
      return result({
        protocolVersion:
          typeof params?.["protocolVersion"] === "string"
            ? params["protocolVersion"]
            : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: SERVER, version: "0.0.0" },
      });
    case "ping":
      return result({});
    case "tools/list":
      return result({
        tools: Object.entries(TOOLS).map(([name, { description, input }]) => ({
          name,
          description,
          inputSchema: z.toJSONSchema(input, { io: "input" }),
        })),
      });
    case "tools/call": {
      const call = ToolCall.safeParse({
        name: params?.["name"],
        args: params?.["arguments"] ?? {},
      });
      const said = call.success
        ? await run(call.data)
        : { ok: false, text: `Not understood: ${z.prettifyError(call.error)}` };
      return result({ content: [{ type: "text", text: said.text }], isError: !said.ok });
    }
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `No method ${method}` } };
  }
}
