import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../styles/chat.css";
import { Markdown } from "./Markdown.tsx";

const calls: { channel: string; req: unknown }[] = [];
Object.assign(window, {
  anur: {
    call: vi.fn((channel: string, req: unknown) => {
      calls.push({ channel, req });
      return Promise.resolve(channel === "link:open" ? { tab: false } : { ok: true });
    }),
  },
});

let host: HTMLElement | null = null;
const show = (text: string, width = 320) => {
  host = document.createElement("div");
  host.className = "think-message agent";
  host.style.width = `${String(width)}px`;
  document.body.append(host);
  const root = createRoot(host);
  flushSync(() => {
    root.render(createElement(Markdown, { text }));
  });
  return host;
};

afterEach(() => {
  host?.remove();
  calls.length = 0;
});

const LONG = "Create a cloud scheduled task with exactly these settings, and nothing else at all";

describe("a code block in the chat", () => {
  it("copies exactly its code, and says so", async () => {
    const el = show(
      `Paste this:\n\n\`\`\`\n${LONG}\n\n  Name: Daily X drafts\n\`\`\`\n\nThen check.`,
    );
    const button = el.querySelector<HTMLButtonElement>(".md-codeblock-copy");
    expect(button?.textContent).toBe("Copy");
    button?.click();
    await vi.waitFor(() => {
      expect(button?.textContent).toBe("Copied");
    });
    expect(calls).toEqual([
      { channel: "clipboard:write", req: { text: `${LONG}\n\n  Name: Daily X drafts` } },
    ]);
  });

  it("scrolls a long line sideways inside itself; Copy stays in view", () => {
    const el = show(`\`\`\`\n${LONG}\n\`\`\``, 240);
    const pre = el.querySelector<HTMLElement>(".md-codeblock");
    const wrap = el.querySelector<HTMLElement>(".md-codeblock-wrap");
    const button = el.querySelector<HTMLElement>(".md-codeblock-copy");
    if (!pre || !wrap || !button) throw new Error("no code block");
    expect(pre.scrollWidth).toBeGreaterThan(pre.clientWidth);
    expect(wrap.getBoundingClientRect().width).toBeLessThanOrEqual(240);
    const b = button.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    expect(b.right).toBeLessThanOrEqual(w.right);
    expect(b.left).toBeGreaterThanOrEqual(w.left);
  });

  it("lets its text be selected", () => {
    const el = show("```\nselect me\n```");
    const code = el.querySelector("code");
    if (!code) throw new Error("no code");
    expect(getComputedStyle(code).userSelect).not.toBe("none");
    window.getSelection()?.selectAllChildren(code);
    expect(window.getSelection()?.toString()).toBe("select me");
  });
});

describe("a link in the chat", () => {
  it("opens through Anur, never in the chat's own page", () => {
    const el = show("See [the tap](https://github.com/HiAnur/homebrew-tap).");
    const a = el.querySelector("a");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    a?.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(calls).toEqual([
      { channel: "link:open", req: { url: "https://github.com/HiAnur/homebrew-tap" } },
    ]);
  });
});

describe("lists in the chat", () => {
  it("shows the numbers and the nesting", () => {
    const el = show("3. Three\n   - sub\n4. Four");
    const ol = el.querySelector("ol");
    expect(ol?.start).toBe(3);
    expect(el.querySelector("ol > li > ul > li")?.textContent).toBe("sub");
    expect([...(ol?.children ?? [])].map((li) => li.firstElementChild?.textContent)).toEqual([
      "Three",
      "Four",
    ]);
  });
});
