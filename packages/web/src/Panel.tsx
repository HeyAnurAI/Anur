/**
 * Beside the map: the desktop's side chat itself (32.4), its threads served by
 * the bridge; what connecting Anur Connect needs shows above it. Style is a bar
 * on the map, as on the Mac.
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
  useEffect(() => {
    const on = (e: Event) => {
      const { thread } = (e as CustomEvent<{ thread: string }>).detail;
      setRequest((r) => ({ thread, n: (r?.n ?? 0) + 1 }));
    };
    window.addEventListener("anur:open-thread", on);
    return () => {
      window.removeEventListener("anur:open-thread", on);
    };
  }, []);
  const { tree, selected } = shown;
  const section = tree?.sections[selected] ?? tree?.sections[0] ?? null;
  return (
    <aside className="web-chat" aria-label="Chats">
      {connect ? <ConnectPanel step={connect} /> : null}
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
