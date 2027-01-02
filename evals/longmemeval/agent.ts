/**
 * Claude Code over ACP for the LongMemEval run, as the context benchmark
 * drives it (context-bench/run.ts connect): one model for every chat, each
 * prompt's tokens from Claude Code's own usage, and only the tools a way
 * allows may run.
 */
import { alone } from "../alone.ts";
import { add, anurTools, NONE, runClaude, type Mcp, type Usage } from "../claude.ts";
import { aliasNote } from "../models.ts";
import { tempDir } from "../temp.ts";

export { add, NONE, type Mcp, type Usage };
/** Everything the model read on a prompt. */
export const context = (u: Usage) => u.input + u.cachedRead + u.cachedWrite;

export async function connect(model: string, allow: RegExp) {
  const claude = await runClaude((tool) => allow.test(tool.title));
  const cwd = await tempDir("anur-lme-");
  let modelName = model;
  let noted = false;
  return {
    modelName: () => modelName,
    /**
     * Every chat is kept from the person's own MCP servers (their live Anur, their
     * connectors): only `mcp` reaches it. Left in, a judge read about 600k tokens of
     * their connectors' tools with every answer it graded, and graded less steadily
     * (2026-12-31). `settings`: still read their Claude Code settings and the folder's
     * `CLAUDE.md`, for a way that measures Claude Code as it runs in a folder; without
     * it the chat has none of them either (`evals/alone.ts`).
     */
    async session(
      mcp: Mcp | null = null,
      tools: readonly string[] | null = null,
      at = cwd,
      settings = false,
    ) {
      const options = tools ? { tools: [...tools] } : {};
      const chat = await claude.open({
        cwd: at,
        model,
        setup: settings
          ? { _meta: { claudeCode: { options: { ...options, strictMcpConfig: true } } } }
          : alone(options),
        mcpServers: mcp ? [anurTools(mcp)] : [],
      });
      modelName = chat.modelName ?? model;
      if (!noted) process.stderr.write(aliasNote(model, modelName));
      noted = true;
      let used = NONE;
      return {
        id: chat.id,
        async ask(prompt: string) {
          const answer = await chat.ask(prompt);
          used = add(used, answer.usage);
          return answer;
        },
        used: () => used,
        calls: chat.calls,
        end: chat.end,
      };
    },
    close: claude.close,
  };
}
