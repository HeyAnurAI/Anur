import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("navigator", { platform: "Win32" });
const { keyLabel, modHeld } = await import("./keys.ts");

describe("keyLabel", () => {
  it("keeps the Mac's symbols on a Mac", () => {
    expect(keyLabel("New tab (⌘T)", true)).toBe("New tab (⌘T)");
  });

  it("names the keys in words elsewhere, Ctrl then Alt then Shift", () => {
    expect(keyLabel("⌘S", false)).toBe("Ctrl+S");
    expect(keyLabel("Page (⇧⌘M)", false)).toBe("Page (Ctrl+Shift+M)");
    expect(keyLabel("Back (⌘⌥←)", false)).toBe("Back (Ctrl+Alt+←)");
    expect(keyLabel("⌘Enter to open in a new tab", false)).toBe("Ctrl+Enter to open in a new tab");
    expect(keyLabel("Open it (⌘-click: in a new tab)", false)).toBe(
      "Open it (Ctrl+click: in a new tab)",
    );
    expect(keyLabel("Hide files (⌘\\)", false)).toBe("Hide files (Ctrl+\\)");
  });

  it("leaves text with no key symbols alone", () => {
    expect(keyLabel("Enter", false)).toBe("Enter");
  });
});

describe("modHeld", () => {
  it("is ⌘ on a Mac and Ctrl elsewhere", () => {
    expect(modHeld({ metaKey: true, ctrlKey: false }, true)).toBe(true);
    expect(modHeld({ metaKey: false, ctrlKey: true }, true)).toBe(false);
    expect(modHeld({ metaKey: false, ctrlKey: true }, false)).toBe(true);
    expect(modHeld({ metaKey: true, ctrlKey: false }, false)).toBe(false);
  });
});
