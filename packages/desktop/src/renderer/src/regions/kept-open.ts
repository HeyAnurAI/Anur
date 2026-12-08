import { useState } from "react";

/** Whether a fold is open, the same on every box, kept on this Mac or browser: open until folded. */
export function useKeptOpen(key: string): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem(key) !== "0";
    } catch {
      return true;
    }
  });
  const set = (next: boolean) => {
    if (next === open) return;
    setOpen(next);
    try {
      window.localStorage.setItem(key, next ? "1" : "0");
    } catch {
      // No storage: it's only remembered until the window closes.
    }
  };
  return [open, set];
}
