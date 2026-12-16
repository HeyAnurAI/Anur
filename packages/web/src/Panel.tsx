/**
 * Beside the map: the desktop's side chat itself (32.4), its threads served by
 * the bridge; what connecting Anur Connect needs shows above it. Style, picked
 * on the rail as on the Mac, gives the map a slot for the picked boxes' marks and color.
 */
import { useCallback, useEffect, useState } from "react";
import { FILE } from "./agent-changes.ts";
import { ConnectPanel, useConnect } from "./Connect.tsx";
import type { Session, Shown } from "./session.ts";
import { Think, camera, panelSlot, setPanelFace, usePanelFace } from "./shared-ui.ts";

export function Panel({ session, shown }: { session: Session; shown: Shown }) {
  const connect = useConnect(shown.link, {
    signIn: () => {
      session.signIn();
    },
    update: () => {
      session.updateConnect();
    },
  });
  const docText = useCallback(() => session.get().text ?? "", [session]);
  const page = useCallback(() => session.view(), [session]);
  // A chat's label on the map opens it here, as on the Mac.
  const [request, setRequest] = useState<{ thread: string; n: number; behind?: boolean } | null>(
    null,
  );
  /** The chat or Style, as the Mac's right-hand panel on the map (layout/panel-face.ts). */
  const tab = usePanelFace();
  useEffect(() => {
    const on = (e: Event) => {
      // ⌘-clicked: in a tab behind the chat in front, as on the Mac.
      const { thread, behind } = (e as CustomEvent<{ thread: string; behind?: boolean }>).detail;
      setRequest((r) => ({ thread, n: (r?.n ?? 0) + 1, ...(behind ? { behind } : {}) }));
      setPanelFace("chat");
    };
    // ⌘-click on a box: its chats, even with Style showing.
    const toChat = () => {
      setPanelFace("chat");
    };
    window.addEventListener("anur:open-thread", on);
    window.addEventListener("anur:open-panel", toChat);
    return () => {
      window.removeEventListener("anur:open-thread", on);
      window.removeEventListener("anur:open-panel", toChat);
    };
  }, []);
  // The map finds Style's slot when it shows, and fills it.
  useEffect(() => {
    window.dispatchEvent(new Event("anur:panel-tab"));
  }, [tab]);
  const { tree, selected } = shown;
  const section = tree?.sections[selected] ?? tree?.sections[0] ?? null;
  return (
    <aside className="web-chat" aria-label="Chats">
      {/* First, so the chat and what connecting needs, after it, go out of sight under it. */}
      {tab !== "chat" ? (
        <div
          id={panelSlot(tab)}
          className="panel-face"
          role="region"
          aria-label={tab === "style" ? "Style" : "View"}
        />
      ) : null}
      {connect ? <ConnectPanel step={connect} /> : null}
      <Think
        docPath={FILE}
        docText={docText}
        tree={tree}
        section={section}
        writable
        request={request}
        onJump={(index) => {
          // "Show … on the map" from a chat: the box is picked, and the camera goes to it.
          session.select(index);
          camera().focus([session.get().selectedBox], true);
        }}
        page={page}
        view="map"
        files={false}
        shared={false}
      />
    </aside>
  );
}
