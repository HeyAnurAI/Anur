/**
 * Beside the map: the desktop's side chat itself (32.4), its threads served by
 * the bridge; what connecting Anur Connect needs shows above it. A Style tab, as
 * the Mac's, gives the map a slot for the picked boxes' marks and color.
 */
import { useCallback, useEffect, useState } from "react";
import { FILE } from "./agent-changes.ts";
import { ConnectPanel, useConnect } from "./Connect.tsx";
import type { Session, Shown } from "./session.ts";
import { Think } from "./shared-ui.ts";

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
  const [request, setRequest] = useState<{ thread: string; n: number } | null>(null);
  /** Chat or Style, as the Mac's right-hand panel on the map. */
  const [tab, setTab] = useState<"chat" | "style">("chat");
  useEffect(() => {
    const on = (e: Event) => {
      const { thread } = (e as CustomEvent<{ thread: string }>).detail;
      setRequest((r) => ({ thread, n: (r?.n ?? 0) + 1 }));
      setTab("chat");
    };
    // ⌘-click on a box: its chats, in the Chat tab even with Style showing.
    const toChat = () => {
      setTab("chat");
    };
    window.addEventListener("anur:open-thread", on);
    window.addEventListener("anur:open-panel", toChat);
    return () => {
      window.removeEventListener("anur:open-thread", on);
      window.removeEventListener("anur:open-panel", toChat);
    };
  }, []);
  // The map finds the Style tab's slot when it shows, and fills it.
  useEffect(() => {
    window.dispatchEvent(new Event("anur:panel-tab"));
  }, [tab]);
  const { tree, selected } = shown;
  const section = tree?.sections[selected] ?? tree?.sections[0] ?? null;
  return (
    <aside className="web-chat" aria-label="Chats">
      <div
        className={`panel-tabs${tab === "style" ? " style-on" : ""}`}
        role="tablist"
        aria-label="Panel"
      >
        {(["chat", "style"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
            }}
          >
            {t === "style" ? "Style" : "Chat"}
          </button>
        ))}
      </div>
      {connect ? <ConnectPanel step={connect} /> : null}
      {tab === "style" ? <div id="map-style-panel" role="tabpanel" aria-label="Style" /> : null}
      <Think
        docPath={FILE}
        docText={docText}
        tree={tree}
        section={section}
        writable
        request={request}
        onJump={() => undefined}
        page={page}
        view="map"
        files={false}
      />
    </aside>
  );
}
