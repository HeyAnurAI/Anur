import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { today, type MeaningHit } from "@anur/core";
import type { FolderState } from "../../shared/ipc-contract.ts";
import { loadDeviceId } from "../../device/device-id.ts";
import { AppSettingsStore } from "../app-settings.ts";
import { CommittedDecisions, personIn } from "../committed-decisions.ts";
import { describeFolder } from "../folder/describe-folder.ts";
import { HomeVersions } from "../folder/home-versions.ts";
import { personName } from "../folder/people.ts";
import { namesOf } from "../folder/storage.ts";
import { lastSavedIn } from "../folder/versions.ts";
import type { ToolAnswer } from "../threads/anur-socket.ts";
import type { AgentHub } from "../threads/hub.ts";
import { Threads } from "../threads/threads.ts";
import { terminalHandler, type TerminalDeps } from "./terminal.ts";
import { threadsTools } from "./threads-tools.ts";

const run = promisify(execFile);

/** The repo a folder is in, or the folder itself outside one. */
async function repoOf(cwd: string): Promise<string> {
  try {
    const { stdout } = await run("git", ["-C", cwd, "rev-parse", "--show-toplevel"], {
      timeout: 5000,
    });
    return stdout.trim() || cwd;
  } catch {
    return cwd;
  }
}

/** Where Anur's meaning model and this Mac's index of it are, as Anur last wrote them. */
export type MeaningAt = { model: string; onnx: string; store: string };

/** Tools that change what's on disk: their answer says Anur shows it when opened. */
const WRITES = new Set([
  "anur_note_decision",
  "anur_propose_finding",
  "anur_drop_decision",
  "anur_set_mark",
  "anur_create_doc",
  "anur_propose_preview",
]);

/** With Anur closed no agent runs: every agent reads as not connected, so none is started. */
const noAgents = new Proxy(
  {},
  {
    get: (_t, prop) =>
      prop === "status"
        ? (agent: string) => ({
            id: agent,
            connected: false,
            reason: "Anur is closed.",
            agent: null,
          })
        : () => {
            throw new Error("No agent runs while Anur is closed.");
          },
  },
) as AgentHub;

type Nearest = (query: string, skip: string[], max: number) => Promise<MeaningHit[] | null>;

/** Search by meaning from this Mac's index, brought up to date first; null when it can't be. */
async function meaningSearch(
  at: MeaningAt | null,
  folder: FolderState,
  waitMs: number,
): Promise<Nearest | null> {
  if (!at) return null;
  try {
    // Loaded only for a search: the model is far heavier than this program's start.
    const [{ loadEmbedder, MODEL_ID }, { MeaningIndex }, { VectorStore }] = await Promise.all([
      import("../meaning/embedder.ts"),
      import("../meaning/meaning-index.ts"),
      import("../meaning/store.ts"),
    ]);
    const embedder = await loadEmbedder({ model: at.model, onnx: at.onnx });
    // The same store Anur's meaning process keeps for this folder (meaning/entry.ts).
    const key = createHash("sha1").update(folder.path).digest("hex").slice(0, 16);
    const index = new MeaningIndex(
      () => embedder,
      () => VectorStore.open(path.join(at.store, key), MODEL_ID),
      MODEL_ID,
    );
    await index.folder(folder.path, folder.docs);
    // What isn't embedded by then is still found by its words, and the rest waits:
    // embedding on would hold the query's own embedding up behind it.
    await Promise.race([index.settled(), new Promise((r) => setTimeout(r, waitMs))]);
    await index.halt();
    return (query, skip, max) => index.search(folder.path, query, new Set(skip), max);
  } catch {
    return null;
  }
}

/**
 * Anur's `/anur` tools from a Claude Code session while Anur is closed (P0.5):
 * on the session's repo, read from disk, and answered by the same threads
 * code as with Anur open (threads-tools.ts), so an agent is never worse off
 * for Anur being quit. Reads, marks, new docs, proposed edits and decisions
 * all work; only showing a doc needs Anur, which shows the rest when it opens.
 */
export async function closedApp(
  tool: string,
  args: Record<string, unknown>,
  at: { cwd: string; appSupport: string; meaning?: MeaningAt | null; meaningWaitMs?: number },
  deps: Partial<TerminalDeps> = {},
): Promise<ToolAnswer> {
  // As git names it, through any symlink, so the session is found inside its repo.
  const cwd = await realpath(at.cwd).catch(() => at.cwd);
  const root = await repoOf(cwd);
  const device = await loadDeviceId(at.appSupport).catch(() => "terminal");
  const settings = await new AppSettingsStore(at.appSupport).load();
  const folder = await describeFolder(root, null);
  const versions = new HomeVersions(root, device, {
    memoryFor: (home) => lastSavedIn(at.appSupport, home),
    recording: () => settings.features.history,
  });
  const committed = new CommittedDecisions(root, device);
  const createdBy = async (p: string) => ({
    owner: (await personIn(p).catch(() => null)) ?? (await personName(p, settings.name)),
    created: today(),
  });
  const searching = tool === "anur_search_sections";
  const meaning = searching
    ? await meaningSearch(at.meaning ?? null, folder, at.meaningWaitMs ?? 3000)
    : null;
  const threads = new Threads({
    folder: root,
    device,
    appSupport: at.appSupport,
    hub: noAgents,
    hookScript: "",
    node: process.execPath,
    locate: (rel, text) => versions.locate(rel, text),
    anurDirOf: (doc) => versions.anurDirOf(doc),
    relOf: (doc) => versions.relOf(doc),
    anurDirs: () => versions.anurDirs(),
    committed: {
      keep: committed.keep.bind(committed),
      drop: committed.drop.bind(committed),
      revise: committed.revise.bind(committed),
      keepFor: committed.keepFor.bind(committed),
      collected: () => committed.all([]),
    },
    emit: () => undefined,
    previewsChanged: () => undefined,
    defaultAgent: () => settings.defaultAgent,
    features: () => settings.features,
    people: async () => ({
      me: await personName(root, settings.name),
      byDevice: await namesOf(root),
    }),
    createdBy: () => createdBy(root),
    folderState: () => folder,
    ...(meaning ? { meaning } : {}),
  });
  const handler = terminalHandler({
    front: () => ({ folder: root, docs: folder.docs, webContentsId: 0 }),
    ...threadsTools(() => ({ folder, threads }), { createdBy, open: () => false }),
    committed: () => committed,
    me: () => personName(root, settings.name),
    ...deps,
  });
  const r = await handler(tool, { ...args, _cwd: cwd });
  if (!("text" in r)) return r;
  // Without Anur's model, the search was by words alone: said, so the agent knows.
  if (searching && !meaning)
    return {
      text: `${r.text}\n\n(Searched by words only: search by meaning needs Anur opened once on this Mac.)`,
    };
  return WRITES.has(tool)
    ? { text: `${r.text} Anur is closed; it shows there when the person opens it.` }
    : r;
}

/** Where Anur last left its meaning files: written beside the terminal's socket at launch. */
export async function meaningFromTerminalFile(file: string): Promise<MeaningAt | null> {
  try {
    const m = (JSON.parse(await readFile(file, "utf8")) as { meaning?: Partial<MeaningAt> })
      .meaning;
    return typeof m?.model === "string" && typeof m.onnx === "string" && typeof m.store === "string"
      ? { model: m.model, onnx: m.onnx, store: m.store }
      : null;
  } catch {
    return null;
  }
}
