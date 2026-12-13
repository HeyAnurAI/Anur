import { useRef } from "react";
import { anur } from "../bridge.ts";
import { keyLabel } from "../keys.ts";
import { PlusIcon } from "./Icons.tsx";

/** How long a press on + is held before its menu opens. */
const HOLD_MS = 450;

/**
 * The tab bar's +: a click makes a new tab; held, or right-clicked, it offers
 * New tab and, when links open in Anur, New URL: a new web tab whose address
 * bar waits to be typed in, as Chrome's new tab does.
 */
export function NewTabButton({
  onNewTab,
  onNewUrl,
}: {
  onNewTab: () => void;
  onNewUrl: () => void;
}) {
  const held = useRef<ReturnType<typeof setTimeout> | null>(null);
  const opened = useRef(false);
  const menu = () => {
    opened.current = true;
    void anur.call("settings:get", {}).then(({ openLinksIn }) => {
      const items = [
        { id: "new-tab", label: "New tab" },
        ...(openLinksIn === "anur" ? [{ id: "new-url", label: "New URL" }] : []),
      ];
      return anur.call("menu:popup", { items }).then(({ id }) => {
        if (id === "new-tab") onNewTab();
        if (id === "new-url") onNewUrl();
      });
    });
  };
  const letGo = () => {
    if (held.current) clearTimeout(held.current);
    held.current = null;
  };
  return (
    <span className="new-tab">
      <button
        className="icon-button"
        type="button"
        aria-label="New tab"
        aria-haspopup="menu"
        title={keyLabel("New tab (⌘T); hold for more")}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          opened.current = false;
          held.current = setTimeout(menu, HOLD_MS);
        }}
        onPointerUp={letGo}
        onPointerLeave={letGo}
        onPointerCancel={letGo}
        onContextMenu={(e) => {
          e.preventDefault();
          letGo();
          menu();
        }}
        onClick={() => {
          // A hold opened the menu: its release isn't also a click.
          if (opened.current) {
            opened.current = false;
            return;
          }
          onNewTab();
        }}
      >
        <PlusIcon />
      </button>
    </span>
  );
}
