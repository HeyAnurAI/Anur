import { describe, expect, it, vi } from "vitest";
import { followTheme, loadTheme, saveTheme } from "./theme-pref.ts";

const store = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v),
  };
};

describe("the theme preference", () => {
  it("follows the system until a theme is picked, then remembers it", () => {
    const s = store();
    expect(loadTheme(s)).toBe("system");
    saveTheme(s, "dark");
    expect(loadTheme(s)).toBe("dark");
  });

  it("reads anything unknown, or blocked storage, as the system's", () => {
    expect(loadTheme({ getItem: () => "purple" })).toBe("system");
    expect(
      loadTheme({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe("system");
  });

  it("follows a theme picked in another window", () => {
    const s = store();
    const root = { dataset: {} as Record<string, string> };
    const target = new EventTarget();
    vi.stubGlobal("window", Object.assign(target, { localStorage: s }));
    vi.stubGlobal("document", { documentElement: root });
    const stop = followTheme();
    saveTheme(s, "dark");
    target.dispatchEvent(Object.assign(new Event("storage"), { key: "anur.theme" }));
    expect(root.dataset.theme).toBe("dark");
    stop();
    vi.unstubAllGlobals();
  });
});
