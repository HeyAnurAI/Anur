import { describe, expect, it } from "vitest";
import { terminalHandler, type TerminalDeps } from "./terminal.ts";

/** `anur_web_open` from the person's terminal: a page opens behind, in the front window. */
function setup(openWeb?: (id: number, url: string) => boolean) {
  const opened: { id: number; url: string }[] = [];
  const deps = {
    front: () => ({ folder: "/tmp/f", docs: [], webContentsId: 7 }),
    open: () => true,
    ...(openWeb
      ? {
          openWeb: (id: number, url: string) => {
            opened.push({ id, url });
            return openWeb(id, url);
          },
        }
      : {}),
  };
  return { call: terminalHandler(deps as unknown as TerminalDeps), opened };
}

describe("anur_web_open", () => {
  it("opens an http or https page in the front window", async () => {
    const { call, opened } = setup(() => true);
    expect(await call("anur_web_open", { url: "https://linear.app" })).toEqual({
      text: "Opened https://linear.app/ in a tab in Anur, behind the one the person is on.",
    });
    expect(opened).toEqual([{ id: 7, url: "https://linear.app/" }]);
  });

  it("refuses any other address, and opens nothing", async () => {
    const { call, opened } = setup(() => true);
    for (const url of ["file:///etc/hosts", "javascript:alert(1)", "anur://open", "linear.app"])
      expect(await call("anur_web_open", { url })).toHaveProperty("error");
    expect(opened).toEqual([]);
  });

  it("says the browser is off when the person hasn't let agents use it", async () => {
    const { call } = setup(() => false);
    expect(await call("anur_web_open", { url: "https://linear.app" })).toEqual({
      error:
        "Anur's browser is off for agents (Settings → Browser). Ask the person to switch it on.",
    });
  });
});

describe("anur_web_read", () => {
  it("reads in the front window, as the terminal's own group", async () => {
    const asked: { id: number; args: unknown }[] = [];
    const deps = {
      front: () => ({ folder: "/tmp/f", docs: [], webContentsId: 7 }),
      open: () => true,
      readWeb: (id: number, args: unknown) => {
        asked.push({ id, args });
        return Promise.resolve({ text: "Team (https://linear.app/team)" });
      },
    };
    const call = terminalHandler(deps as unknown as TerminalDeps);
    expect(await call("anur_web_read", { page: "linear" })).toEqual({
      text: "Team (https://linear.app/team)",
    });
    expect(asked).toEqual([{ id: 7, args: { page: "linear" } }]);
  });

  it("says so when Anur can't read pages", async () => {
    const { call } = setup();
    expect(await call("anur_web_read", {})).toEqual({ error: "Anur can't read pages here." });
  });
});

describe("anur_web_act", () => {
  it("acts in the front window, as the terminal's own group", async () => {
    const asked: { id: number; args: unknown }[] = [];
    const deps = {
      front: () => ({ folder: "/tmp/f", docs: [], webContentsId: 7 }),
      open: () => true,
      actWeb: (id: number, args: unknown) => {
        asked.push({ id, args });
        return Promise.resolve({ text: "Clicked [2]." });
      },
    };
    const call = terminalHandler(deps as unknown as TerminalDeps);
    expect(await call("anur_web_act", { action: "click", ref: 2 })).toEqual({
      text: "Clicked [2].",
    });
    expect(asked).toEqual([{ id: 7, args: { action: "click", ref: 2 } }]);
  });

  it("says so when Anur can't use pages", async () => {
    const { call } = setup();
    expect(await call("anur_web_act", { action: "reload" })).toEqual({
      error: "Anur can't use pages here.",
    });
  });
});
