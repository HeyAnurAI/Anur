import { useSyncExternalStore } from "react";

/**
 * What the right-hand panel shows: the chat, or on a map its Style (the picked
 * boxes' marks, the map's look) or its View (which tasks to show). One at a
 * time, switched by the icons on the panel's rail, on the Mac and the web map
 * alike. It changes only when the person picks an icon, or opens a chat:
 * picking a box never switches it. A new face gets a name here, an icon on the
 * rail (`RightRail`) and a slot in the panel (`panelSlot`).
 */
export type PanelFace = "chat" | "style" | "view";

/** The element a map's face is drawn into, in the panel, while that face shows. */
export const panelSlot = (face: Exclude<PanelFace, "chat">) => `map-${face}-panel`;

let face: PanelFace = "chat";
const heard = new Set<() => void>();

export function panelFace(): PanelFace {
  return face;
}

export function setPanelFace(next: PanelFace): void {
  if (next === face) return;
  face = next;
  for (const tell of heard) tell();
}

export function usePanelFace(): PanelFace {
  return useSyncExternalStore((tell) => {
    heard.add(tell);
    return () => {
      heard.delete(tell);
    };
  }, panelFace);
}
