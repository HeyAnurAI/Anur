import { describe, expect, it } from "vitest";
import type { FolderState } from "../../shared/ipc-contract.ts";
import { voiceTold } from "../../shared/voice-ask.ts";
import { threadRequests } from "./thread-requests.ts";
import type { Threads } from "./threads.ts";

/** The handlers over a folder whose chats start when `release` is called, one by one. */
function host(allowed: number, running: () => number) {
  const started: string[] = [];
  const waiting: (() => void)[] = [];
  const t = {
    start: (_doc: string, _text: string, section: { path: string[] }) =>
      new Promise((done) => {
        waiting.push(() => {
          started.push(section.path.join("/"));
          done({ kind: "started", thread: { id: section.path.join("/") } });
        });
      }),
  } as unknown as Threads;
  const folder = { path: "/f", docs: ["Plan.md"] } as unknown as FolderState;
  const h = threadRequests({
    folderOf: () => folder,
    threadsFor: () => t,
    versionsFor: () => null,
    threadable: () => true,
    permission: () => undefined,
    told: voiceTold(),
    folderChanged: () => Promise.resolve(),
    openExternal: () => Promise.resolve(),
    replaceDoc: () => undefined,
    runs: { allowed: () => allowed, running },
  });
  const ask = (name: string, capped: boolean) =>
    h["thread:start"](
      {
        path: "Plan.md",
        text: "# Plan\n",
        section: { index: 0, path: [name] },
        message: "-",
        agent: "claude-code",
        options: [],
        purpose: "build",
        ...(capped ? { capped: true } : {}),
      },
      1,
    );
  return { ask, started, release: () => waiting.shift()?.() };
}

describe("Runs at once across the host (Design - Several Plans)", () => {
  it("a plan's step waits while every run is in use; a chat the person starts doesn't", async () => {
    const h = host(1, () => 1);
    expect(await h.ask("Step", true)).toEqual({ kind: "waits" });
    const mine = h.ask("Lone", false);
    h.release();
    expect(await mine).toMatchObject({ kind: "started" });
  });

  it("counts a step still starting, so two asked at once never both take the last run", async () => {
    const h = host(1, () => 0);
    const first = h.ask("One", true);
    expect(await h.ask("Two", true)).toEqual({ kind: "waits" });
    h.release();
    expect(await first).toMatchObject({ kind: "started" });
  });

  it("says how many runs are free, and frees a start that fails", async () => {
    let fail = true;
    const folder = { path: "/f", docs: ["Plan.md"] } as unknown as FolderState;
    const t = {
      start: () =>
        fail ? Promise.reject(new Error("no")) : Promise.resolve({ kind: "refused", reason: "x" }),
    } as unknown as Threads;
    const h = threadRequests({
      folderOf: () => folder,
      threadsFor: () => t,
      versionsFor: () => null,
      threadable: () => true,
      permission: () => undefined,
      told: voiceTold(),
      folderChanged: () => Promise.resolve(),
      openExternal: () => Promise.resolve(),
      replaceDoc: () => undefined,
      runs: { allowed: () => 2, running: () => 1 },
    });
    expect(h["runs:free"]({}, 1)).toEqual({ free: 1 });
    const ask = {
      path: "Plan.md",
      text: "# Plan\n",
      section: { index: 0, path: ["Plan"] },
      message: "-",
      agent: "claude-code" as const,
      options: [],
      purpose: "build" as const,
      capped: true,
    };
    await expect(h["thread:start"](ask, 1)).rejects.toThrow("no");
    // The failed start isn't counted: the run is free again.
    expect(h["runs:free"]({}, 1)).toEqual({ free: 1 });
    fail = false;
  });
});
