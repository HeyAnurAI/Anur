/**
 * Claude Code for the evals, run as the app runs it: through `@heyanurai/agents`. Every chat
 * is kept apart from the person's own setup (`alone.ts`), and only the tools an eval allows run.
 */
import path from "node:path";
import { Agents, claudeCode, type McpServer, type Raw, type ToolCall } from "@heyanurai/agents";
import { findClaude, loginPath } from "../packages/desktop/src/agent/find-claude.ts";
import { alone } from "./alone.ts";
import { gotModel, listedAs } from "./models.ts";

export type Usage = { input: number; cachedRead: number; cachedWrite: number; output: number };
export const NONE: Usage = { input: 0, cachedRead: 0, cachedWrite: 0, output: 0 };
export const add = (a: Usage, b: Usage): Usage => ({
  input: a.input + b.input,
  cachedRead: a.cachedRead + b.cachedRead,
  cachedWrite: a.cachedWrite + b.cachedWrite,
  output: a.output + b.output,
});

/** Where an eval's stand-in for the app answers Anur's tools. */
export type Mcp = { socket: string; token: string };

/** Anur's own tools, as the app gives them to a chat. */
export const anurTools = ({ socket, token }: Mcp): McpServer => ({
  name: "anur",
  command: process.execPath,
  args: [path.join(import.meta.dirname, "../packages/desktop/src/agent/mcp-server.ts")],
  env: { ANUR_SOCKET: socket, ANUR_TOKEN: token },
});

export type Chat = Awaited<ReturnType<Awaited<ReturnType<typeof runClaude>>["open"]>>;

export async function runClaude(
  /** Whether a tool the agent asks to run may. */
  allow: (tool: ToolCall, session: string) => boolean,
  env: Record<string, string> = {},
) {
  const claude = await findClaude(await loginPath());
  if (!claude) throw new Error("Claude Code isn't installed.");
  const agents = new Agents({
    agents: [
      {
        ...claudeCode({ executable: claude, env }),
        session: ({ context }) => ({ meta: context as Raw }),
      },
    ],
    client: "anur-eval",
    // A chat stays open for the whole run, however many there are.
    limits: { sessions: Infinity, idleMs: Infinity },
  });
  return {
    /** `setup`: what Claude Code is started with, apart from the person's own setup unless given. */
    async open(o: {
      cwd: string;
      mcpServers?: readonly McpServer[];
      setup?: { _meta: Raw };
      model?: string;
    }) {
      let text = "";
      const calls: string[] = [];
      const declined: string[] = [];
      const session = await agents.open({
        agent: "claude-code",
        cwd: o.cwd,
        mcpServers: o.mcpServers ?? [],
        context: (o.setup ?? alone())._meta,
        permission: ({ tool, session }) => {
          if (allow(tool, session.id)) return "allow";
          declined.push(tool.title);
          return "cancel";
        },
      });
      session.on((e) => {
        if (e.type === "text") text += e.text;
        if (e.type === "tool" && e.raw?.sessionUpdate === "tool_call") calls.push(e.tool.title);
      });
      let modelName: string | null = null;
      if (o.model) {
        const offered = session.choices.find((c) => c.id === "model")?.values ?? [];
        const model = listedAs(o.model, offered);
        if (!model) {
          await session.close();
          throw new Error(
            `Claude Code doesn't offer ${o.model}: ${offered.map((v) => v.value).join(", ")}`,
          );
        }
        await session.set({ model });
        // The model the chat got, as Claude Code names it.
        const choice = session.choices.find((c) => c.id === "model");
        const named = choice?.values.find((v) => v.value === choice.current);
        const got = [named?.name, named?.description].filter(Boolean).join(" · ");
        if (!gotModel(o.model, choice?.current, got))
          throw new Error(`Model ${o.model} wasn't set: ${String(choice?.current)} (${got})`);
        modelName = got || o.model;
      }
      return {
        id: session.id,
        /** The model's name, when one was asked for. */
        modelName,
        async ask(prompt: string): Promise<{ reply: string; usage: Usage; ms: number }> {
          const before = text.length;
          const started = performance.now();
          const { usage } = await session.send(prompt).result;
          return {
            reply: text.slice(before).trim(),
            usage: {
              input: usage?.input ?? 0,
              cachedRead: usage?.cacheRead ?? 0,
              cachedWrite: usage?.cacheWrite ?? 0,
              output: usage?.output ?? 0,
            },
            ms: Math.round(performance.now() - started),
          };
        },
        /** The title of each tool call it made, in order. */
        calls: (): string[] => calls,
        /** The tools it asked to run and couldn't. */
        declined: (): string[] => declined,
        /** Ends the session, so its Claude Code process doesn't stay running. */
        end: () => session.close().catch(() => undefined),
      };
    },
    close: () => {
      void agents.close();
    },
  };
}
