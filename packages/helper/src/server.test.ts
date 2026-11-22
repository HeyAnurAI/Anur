import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import type { Agent, TurnEnd, TurnInput } from "./claude.ts";
import { SUBPROTOCOL, ToPage, type Ask } from "./protocol.ts";
import { startHelper } from "./server.ts";

const origin = "http://localhost:4390";
const token = "a".repeat(64);
const undo: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const f of undo.splice(0).reverse()) await f();
});

async function setup(turn: (input: TurnInput) => Promise<TurnEnd>) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "anur-helper-test-"));
  undo.push(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const agent: Agent = {
    info: () =>
      Promise.resolve({
        id: "test",
        name: "Test agent",
        state: "ready",
        install: "https://example.com/",
      }),
    signIn: () => Promise.resolve(),
    turn,
  };
  const helper = await startHelper({ dir, origin, port: 0, token, agent });
  undo.push(() => helper.close());

  const open = (secret: string, from = origin) =>
    new Promise<{ socket: WebSocket; got: ToPage[] } | null>((resolve) => {
      const socket = new WebSocket(`ws://127.0.0.1:${String(helper.port)}`, [SUBPROTOCOL, secret], {
        origin: from,
      });
      const got: ToPage[] = [];
      socket.on("message", (data: Buffer) => {
        got.push(ToPage.parse(JSON.parse(data.toString())));
      });
      socket.on("open", () => {
        undo.push(() => {
          socket.terminate();
        });
        resolve({ socket, got });
      });
      socket.on("error", () => {
        resolve(null);
      });
    });
  return { helper, open };
}

const ask = (over: Partial<Ask> = {}): Ask => ({
  type: "ask",
  turn: randomUUID(),
  message: "Plan it",
  map: "# Trip\n",
  changed: false,
  selected: null,
  about: null,
  session: null,
  history: [{ who: "person", text: "Somewhere warm" }],
  ...over,
});

const rpc = (method: string, params: object = {}) =>
  JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });

describe("the helper", () => {
  it("pairs by its link, once", async () => {
    const { helper, open } = await setup(() => Promise.resolve({ kind: "done" }));
    const link = helper.link();
    expect(Number(/until=(\d+)/.exec(link)?.[1]) - Date.now()).toBeGreaterThan(9 * 60 * 1000);
    const code = `code.${/pair=([0-9a-f]+)/.exec(link)?.[1] ?? ""}`;
    const page = await open(code);
    await vi.waitFor(() => {
      expect(page?.got[0]).toMatchObject({
        type: "ready",
        token,
        version: 2,
        agent: { name: "Test agent", state: "ready" },
      });
    });
    expect(await open(code)).toBeNull();
  });

  it("runs the agent's own sign-in, then says how the agent stands", async () => {
    let signedIn = false;
    const dir = mkdtempSync(path.join(os.tmpdir(), "anur-helper-test-"));
    undo.push(() => {
      rmSync(dir, { recursive: true, force: true });
    });
    const agent: Agent = {
      info: () =>
        Promise.resolve({
          id: "test",
          name: "Test agent",
          state: signedIn ? "ready" : "signed-out",
          install: "https://example.com/",
        }),
      signIn: () => {
        signedIn = true;
        return Promise.resolve();
      },
      turn: () => Promise.resolve({ kind: "done" }),
    };
    const statuses: unknown[] = [];
    const helper = await startHelper({
      dir,
      origin,
      port: 0,
      token,
      agent,
      onStatus: (s) => statuses.push(s),
    });
    undo.push(() => helper.close());
    const socket = new WebSocket(
      `ws://127.0.0.1:${String(helper.port)}`,
      [SUBPROTOCOL, `token.${token}`],
      {
        origin,
      },
    );
    const got: ToPage[] = [];
    socket.on("message", (data: Buffer) => got.push(ToPage.parse(JSON.parse(data.toString()))));
    undo.push(() => {
      socket.terminate();
    });
    await vi.waitFor(() => {
      expect(got[0]).toMatchObject({ type: "ready", agent: { state: "signed-out" } });
    });
    socket.send(JSON.stringify({ type: "sign-in" }));
    await vi.waitFor(() => {
      expect(got.at(-1)).toMatchObject({ type: "agent", agent: { state: "ready" } });
    });
    expect(statuses).toContainEqual({ pages: 1, agent: "Test agent connected" });
  });

  it("refuses another site holding the token", async () => {
    const { open } = await setup(() => Promise.resolve({ kind: "done" }));
    expect(await open(`token.${token}`, "https://evil.example")).toBeNull();
  });

  it("serves the tools to this turn's agent only", async () => {
    let refused: number[] = [];
    let said = "";
    let url = "";
    const { open } = await setup(async ({ mcp }) => {
      url = mcp.url;
      const post = (headers: Record<string, string>) =>
        fetch(mcp.url, {
          method: "POST",
          headers,
          body: rpc("tools/call", { name: "read_map", arguments: {} }),
        });
      refused = [
        (await post({})).status,
        (await post({ Authorization: `Bearer ${mcp.token}`, Origin: origin })).status,
      ];
      said = await (await post({ Authorization: `Bearer ${mcp.token}` })).text();
      return { kind: "done" };
    });
    const page = await open(`token.${token}`);
    page?.socket.on("message", (data: Buffer) => {
      const m = ToPage.parse(JSON.parse(data.toString()));
      if (m.type === "tool")
        page.socket.send(
          JSON.stringify({ type: "tool-result", call: m.call, ok: true, text: "# Trip" }),
        );
    });
    page?.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(page?.got.at(-1)?.type).toBe("done");
    });
    expect(refused).toEqual([404, 404]);
    expect(said).toContain("# Trip");
    // With the turn over, its tools are gone.
    expect((await fetch(url, { method: "POST", body: rpc("tools/list") })).status).toBe(404);
  });

  it("never resumes a session it didn't make", async () => {
    const turns: TurnInput[] = [];
    const { open } = await setup((input) => {
      turns.push(input);
      return Promise.resolve({ kind: "done" });
    });
    const page = await open(`token.${token}`);
    const theirs = randomUUID();
    page?.socket.send(JSON.stringify(ask({ session: theirs })));
    await vi.waitFor(() => {
      expect(turns).toHaveLength(1);
    });
    expect(turns[0]?.resume).toBe(false);
    expect(turns[0]?.session).not.toBe(theirs);
  });

  it("resumes its own, and starts again from what was said when it's gone", async () => {
    const turns: TurnInput[] = [];
    const { open } = await setup((input) => {
      turns.push(input);
      return Promise.resolve({ kind: input.resume ? "no-session" : "done" });
    });
    const page = await open(`token.${token}`);
    page?.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(page?.got.at(-1)?.type).toBe("done");
    });
    page?.socket.send(JSON.stringify(ask({ session: turns[0]?.session ?? null })));
    await vi.waitFor(() => {
      expect(turns).toHaveLength(3);
    });
    expect(turns[1]?.resume).toBe(true);
    expect(turns[1]?.prompt).not.toContain("Somewhere warm");
    expect(turns[2]?.resume).toBe(false);
    expect(turns[2]?.prompt).toContain("Somewhere warm");
    expect(turns[2]?.prompt).toContain("# Trip");
  });

  it("runs threads side by side, each with its own session", async () => {
    const turns: TurnInput[] = [];
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { open } = await setup(async (input) => {
      turns.push(input);
      await gate;
      return { kind: "done" };
    });
    const page = await open(`token.${token}`);
    page?.socket.send(JSON.stringify(ask()));
    page?.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(turns).toHaveLength(2);
    });
    expect(turns[0]?.session).not.toBe(turns[1]?.session);
    expect(turns[0]?.mcp.token).not.toBe(turns[1]?.mcp.token);
    release();
    await vi.waitFor(() => {
      expect(page?.got.filter((m) => m.type === "done")).toHaveLength(2);
    });
  });

  it("stops one thread and leaves the other running", async () => {
    const turns: TurnInput[] = [];
    const { open } = await setup(
      (input) =>
        new Promise((resolve) => {
          turns.push(input);
          input.signal.addEventListener("abort", () => {
            resolve({ kind: "stopped" });
          });
        }),
    );
    const page = await open(`token.${token}`);
    const first = ask();
    page?.socket.send(JSON.stringify(first));
    page?.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(turns).toHaveLength(2);
    });
    page?.socket.send(JSON.stringify({ type: "stop", turn: first.turn }));
    await vi.waitFor(() => {
      expect(page?.got.at(-1)).toMatchObject({ type: "done", turn: first.turn, stopped: true });
    });
    expect(turns.map((t) => t.signal.aborted)).toEqual([true, false]);
  });

  it("stops the turn when the page goes", async () => {
    let stopped = false;
    let started = false;
    const { open } = await setup(
      ({ signal }) =>
        new Promise((resolve) => {
          started = true;
          signal.addEventListener("abort", () => {
            stopped = true;
            resolve({ kind: "stopped" });
          });
        }),
    );
    const page = await open(`token.${token}`);
    page?.socket.send(JSON.stringify(ask()));
    await vi.waitFor(() => {
      expect(started).toBe(true);
    });
    page?.socket.close();
    await vi.waitFor(() => {
      expect(stopped).toBe(true);
    });
  });
});
