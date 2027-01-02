/** The app's own thread for a LongMemEval question: its tools answered as Anur answers them. */
import type { buildSectionTree } from "../../packages/core/src/index.ts";
import type { ToHost } from "../../packages/desktop/src/agent/protocol.ts";
import { describeFolder } from "../../packages/desktop/src/main/folder/describe-folder.ts";
import { HomeVersions } from "../../packages/desktop/src/main/folder/home-versions.ts";
import type { MeaningIndex } from "../../packages/desktop/src/main/meaning/meaning-index.ts";
import type {
  AnurSocket,
  ToolAnswer,
  ToolHandler,
} from "../../packages/desktop/src/main/threads/anur-socket.ts";
import type { AgentHub } from "../../packages/desktop/src/main/threads/hub.ts";
import { Threads } from "../../packages/desktop/src/main/threads/threads.ts";
import { tempDir } from "../temp.ts";
import { DOC_FILE } from "./data.ts";

/**
 * A real Anur thread on the doc's Questions section, so the agent's tool calls
 * get the app's own answers (Threads.tool), never a copy; `heard` sees each one.
 */
export async function threadFor(
  folder: string,
  doc: string,
  tree: ReturnType<typeof buildSectionTree>,
  index: number,
  meaning: Pick<MeaningIndex, "search"> | null,
  socket: AnurSocket,
  heard: (tool: string, args: unknown, answer: ToolAnswer) => Promise<void>,
): Promise<{ threads: Threads; token: string }> {
  const versions = new HomeVersions(folder, "lme");
  const state = await describeFolder(folder, null);
  const sent: ToHost[] = [];
  const hub = {
    status: () => ({ id: "claude-code", connected: true, reason: null, agent: null }),
    commands: () => null,
    route: () => undefined,
    drop: () => undefined,
    send: (m: ToHost) => sent.push(m),
  } as unknown as AgentHub;
  const heardSocket = {
    path: socket.path,
    issue: (h: ToolHandler) =>
      socket.issue(async (tool, args) => {
        const answer = await h(tool, args);
        await heard(tool, args, answer);
        return answer;
      }),
    revoke: (t: string) => {
      socket.revoke(t);
    },
  } as unknown as AnurSocket;
  const threads = new Threads({
    folder,
    device: "lme",
    appSupport: await tempDir("anur-lme-support-"),
    hub,
    hookScript: "/x/hook.js",
    node: process.execPath,
    locate: (rel, text) => versions.locate(rel, text),
    anurDirOf: (d) => versions.anurDirOf(d),
    anurDirs: () => versions.anurDirs(),
    relOf: (d) => versions.relOf(d),
    emit: () => undefined,
    previewsChanged: () => undefined,
    defaultAgent: () => "claude-code",
    committed: {
      keep: () => Promise.resolve(null),
      drop: () => Promise.resolve(true),
      collected: () => Promise.resolve([]),
    },
    folderState: () => state,
    mcp: { socket: heardSocket, script: "" },
    ...(meaning
      ? {
          meaning: (words: string, skip: string[], max: number) =>
            meaning.search(folder, words, new Set(skip), max),
        }
      : {}),
  });
  const section = tree.sections[index];
  if (!section) throw new Error("The doc has no Questions section.");
  const r = await threads.start(
    DOC_FILE,
    doc,
    { index, path: section.path },
    "Answer the question.",
  );
  if (r.kind !== "started") throw new Error(r.reason);
  const sentPrompt = sent.find((m) => m.type === "prompt");
  const mcp = sentPrompt?.type === "prompt" ? sentPrompt.spec.mcp : null;
  const token =
    mcp && "env" in mcp ? mcp.env.find((e) => e.name === "ANUR_TOKEN")?.value : undefined;
  if (!token) throw new Error("The thread got no tool token.");
  return { threads, token };
}
