import { useEffect, useRef, useState } from "react";
import { anur } from "../bridge.ts";
import { keyLabel } from "../keys.ts";
import { OpenFromButtons } from "./PluginUI.tsx";
import { SpaceStartMap, type SpacePeek } from "./SpaceStartMap.tsx";
import { SpaceList } from "./Spaces.tsx";
import { useWebConnect } from "../web-host.ts";

/**
 * Open a space, in two panels (mock: `Mock - Open a Space First Screen.html`, B): the map
 * on the left plays what Anur does, or draws the space the pointer rests on; the choice
 * is on the right. On the web with no agent through Anur Connect, the choice is the web's:
 * map in this browser, or get Connect (mock: `Mock - Web Without Connect First Screen.html`, A).
 */
export function SpacesStart({
  onNewFolder,
  onOpenFolder,
}: {
  onNewFolder: () => void;
  onOpenFolder: () => void;
}) {
  const peek = useHoverPeek();
  const webConnect = useWebConnect();
  return (
    <div className="page-empty spaces-start">
      <SpaceStartMap peek={peek.shown} />
      <div className="spaces-start-side">
        <h1>{webConnect ? "Start a map" : "Open a space"}</h1>
        <p>Plan on a map, and let your own agent get it done.</p>
        {webConnect ? (
          <webConnect.Start />
        ) : (
          <div className="page-empty-buttons">
            <button className="primary-button" type="button" onClick={onNewFolder}>
              New space
            </button>
            <button className="secondary-button" type="button" onClick={onOpenFolder}>
              Open folder as space <span className="kbd">{keyLabel("⌘O")}</span>
            </button>
            <OpenFromButtons />
          </div>
        )}
        <SpaceList onHover={peek.hover} />
      </div>
    </div>
  );
}

/** The hovered space's preview, each read once per screen; null while none is hovered. */
function useHoverPeek(): {
  shown: SpacePeek | null;
  hover: (space: { path: string; name: string } | null) => void;
} {
  const [hovered, setHovered] = useState<{ path: string; name: string } | null>(null);
  const [read, setRead] = useState<Map<string, SpacePeek | null>>(() => new Map());
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!hovered || asked.current.has(hovered.path)) return;
    const { path, name } = hovered;
    asked.current.add(path);
    void anur.call("spaces:peek", { path }).then(
      (r) => {
        setRead((was) => new Map(was).set(path, r.docs ? { name, docs: r.docs } : null));
      },
      () => undefined,
    );
  }, [hovered]);
  return { shown: hovered ? (read.get(hovered.path) ?? null) : null, hover: setHovered };
}
