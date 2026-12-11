import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FolderState } from "../../../shared/ipc-contract.ts";
import { CommandPalette } from "./CommandPalette.tsx";

type Entry = { id?: string; label?: string; separator?: boolean; enabled?: boolean };
const calls: { channel: string; req: unknown }[] = [];
let pick: string | null = null;
Object.assign(window, {
  anur: {
    call: vi.fn((channel: string, req: unknown) => {
      calls.push({ channel, req });
      if (channel === "menu:popup") return Promise.resolve({ id: pick });
      if (channel === "folder:search")
        return Promise.resolve({
          matches: [{ path: "Plan.md", line: 3, column: 0, text: "slides for the week" }],
          skipped: 0,
        });
      return Promise.resolve({ ok: true });
    }),
  },
});

const folder = {
  name: "Space",
  path: "/Users/me/Space",
  mode: "writable",
  reason: null,
  docs: ["Plan.md", "gtm/Slides plan.md"],
  folders: ["gtm"],
  files: ["gtm/Week 50 Slides.pdf"],
  times: {},
  truncated: false,
  cloud: null,
  gitInCloud: false,
  offloaded: [],
  conflicts: [],
} as FolderState;

let host: HTMLElement | null = null;
const opened: [string, boolean][] = [];
const onClose = vi.fn();
const palette = async (query: string) => {
  host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  flushSync(() => {
    root.render(
      createElement(CommandPalette, {
        open: true,
        onClose,
        folder,
        onOpen: (p: string, t: boolean) => opened.push([p, t]),
        onOpenLine: () => undefined,
        onNewDoc: null,
        onNewDrawing: null,
        onSwitchView: null,
        onThread: null,
        onAsk: null,
        onSystem: null,
      }),
    );
  });
  const input = host.querySelector("input");
  if (!input) throw new Error("no input");
  Reflect.set(HTMLInputElement.prototype, "value", query, input);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await vi.waitFor(() => {
    expect(host?.querySelectorAll(".palette-action").length).toBeGreaterThan(0);
  });
  return host;
};
const row = (el: HTMLElement, text: string) => {
  const b = [...el.querySelectorAll<HTMLElement>(".palette-action")].find((x) =>
    x.textContent.includes(text),
  );
  if (!b) throw new Error(`no row ${text}`);
  return b;
};
const rightClick = (el: HTMLElement) => {
  const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
};
const menuIds = () => {
  const popup = calls.filter((c) => c.channel === "menu:popup").at(-1);
  return (popup?.req as { items: Entry[] }).items.map((e) => e.id ?? "—");
};

afterEach(() => {
  host?.remove();
  calls.length = 0;
  opened.length = 0;
  pick = null;
  onClose.mockClear();
});

describe("right-click in search", () => {
  it("on a PDF: open in its app, then where it is, never the text menu", async () => {
    const el = await palette("slides");
    const e = rightClick(row(el, "Week 50 Slides"));
    expect(e.defaultPrevented).toBe(true);
    expect(menuIds()).toEqual([
      "open-app",
      "—",
      "reveal",
      "copy-path",
      "copy-full-path",
      "copy-anur-link",
      "copy-anur-app-link",
    ]);
  });

  it("on a doc: open, open in a new tab, bookmark, then where it is", async () => {
    const el = await palette("slides");
    rightClick(row(el, "Slides plan"));
    expect(menuIds()).toEqual([
      "open",
      "open-tab",
      "bookmark",
      "—",
      "reveal",
      "copy-path",
      "copy-full-path",
      "copy-anur-link",
      "copy-anur-app-link",
    ]);
  });

  it("Reveal in Finder reveals that file, and search stays open", async () => {
    pick = "reveal";
    const el = await palette("slides");
    rightClick(row(el, "Week 50 Slides"));
    await vi.waitFor(() => {
      expect(calls.some((c) => c.channel === "doc:reveal")).toBe(true);
    });
    expect(calls.find((c) => c.channel === "doc:reveal")?.req).toEqual({
      path: "gtm/Week 50 Slides.pdf",
      how: "finder",
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Copy full path copies the folder's path and the file's", async () => {
    pick = "copy-full-path";
    const el = await palette("slides");
    rightClick(row(el, "Week 50 Slides"));
    await vi.waitFor(() => {
      expect(calls.find((c) => c.channel === "clipboard:write")?.req).toEqual({
        text: "/Users/me/Space/gtm/Week 50 Slides.pdf",
      });
    });
  });

  it("Open in new tab opens the doc in one and closes search", async () => {
    pick = "open-tab";
    const el = await palette("slides");
    rightClick(row(el, "Slides plan"));
    await vi.waitFor(() => {
      expect(opened).toEqual([["gtm/Slides plan.md", true]]);
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("a line found in the text has its doc's menu", async () => {
    const el = await palette("slides");
    await vi.waitFor(() => {
      expect(el.textContent).toContain("slides for the week");
    });
    pick = "copy-path";
    rightClick(row(el, "slides for the week"));
    await vi.waitFor(() => {
      expect(calls.find((c) => c.channel === "clipboard:write")?.req).toEqual({ text: "Plan.md" });
    });
  });
});
