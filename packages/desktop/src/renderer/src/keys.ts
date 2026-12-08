/**
 * Shortcuts are written once, with the Mac's symbols (⌘⇧M). On Windows the
 * same keys are Ctrl, Alt and Shift, so a shortcut is shown in those words.
 */
export const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform);

const WORDS = [
  ["⌘", "Ctrl"],
  ["⌥", "Alt"],
  ["⇧", "Shift"],
] as const;

/** `text` with each run of Mac key symbols named as `mac` says: "⇧⌘M" → "Ctrl+Shift+M", "⌘-click" → "Ctrl+click". */
export function keyLabel(text: string, mac = IS_MAC): string {
  if (mac) return text;
  return text.replace(/([⌘⌥⇧]+)-?/g, (run: string) =>
    WORDS.filter(([sym]) => run.includes(sym))
      .map(([, word]) => `${word}+`)
      .join(""),
  );
}

/** Whether the computer's shortcut key is held: ⌘ on a Mac, Ctrl elsewhere. */
export const modHeld = (e: { metaKey: boolean; ctrlKey: boolean }, mac = IS_MAC) =>
  mac ? e.metaKey : e.ctrlKey;
