/**
 * Folders on the person's Mac, opened through Anur Connect (Design - Web Spaces):
 * the ones chosen before, Open a folder… in the Mac's own picker, and the open
 * folder's docs, as the Mac app's files panel lists them. A doc opens as the map.
 */
import { useCallback, useEffect, useState } from "react";
import type { FolderState } from "../../desktop/src/shared/ipc-contract.ts";
import { FileTree, type MakeRequest } from "../../desktop/src/renderer/src/regions/FileTree.tsx";
import { useFileActions } from "../../desktop/src/renderer/src/layout/file-actions.ts";
import { SpaceList } from "../../desktop/src/renderer/src/regions/Spaces.tsx";
import type { DocRef } from "./saved.ts";

/** The folder open through Connect, kept as main tells the Mac's window. */
function useFolder(): [FolderState | null, (folder: FolderState) => void] {
  const [folder, setFolder] = useState<FolderState | null>(null);
  useEffect(() => {
    void window.anur.call("folder:current", {}).then(setFolder);
    return window.anur.on("folder:changed", setFolder);
  }, []);
  return [folder, setFolder];
}

/** A change to the files runs at once: the open doc follows its file (doc-sync.ts). */
const runNow = <T,>(_paths: readonly string[], run: () => Promise<T>) => run();
const noLinks = () => undefined;

export function FoldersButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="settings-button web-folders-button"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={onToggle}
    >
      Folders
    </button>
  );
}

export function Folders({
  doc,
  onOpenDoc,
  onOpenMoved,
  onClose,
}: {
  /** The doc open as the map now, if it is one. */
  doc: DocRef | null;
  onOpenDoc: (doc: DocRef) => void;
  /** The doc open as the map moved: the map follows it to `to`, its chats with it. */
  onOpenMoved: (to: string) => void;
  onClose: () => void;
}) {
  const [folder, setFolder] = useFolder();
  const [said, setSaid] = useState<string | null>(null);
  const [request, setRequest] = useState<MakeRequest | null>(null);
  const space = folder?.path ?? null;
  const open = doc && doc.space === space ? doc.path : null;
  // The Mac app's own files panel actions (layout/file-actions.ts), with the web's places to go.
  const openDoc = useCallback(
    (path: string) => {
      if (space && /\.md$/i.test(path)) onOpenDoc({ space, path });
    },
    [space, onOpenDoc],
  );
  const followMoved = useCallback(
    (docs: readonly { from: string; to: string }[], now: FolderState) => {
      setFolder(now);
      const moved = docs.find((m) => m.from === open);
      if (moved) onOpenMoved(moved.to);
    },
    [open, onOpenMoved, setFolder],
  );
  const closeGone = useCallback(
    (docs: readonly string[]) => {
      if (open && !docs.includes(open))
        setSaid(`${open} went to the Trash. The map keeps its text.`);
    },
    [open],
  );
  const actions = useFileActions({
    folder,
    setFolder,
    openDoc,
    tell: setSaid,
    touching: runNow,
    offerLinks: noLinks,
    followMoved,
    closeGone,
  });
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (
        !(e.target as Element | null)?.closest(".web-folders, .web-folders-button, .web-ctx-menu")
      )
        onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [onClose]);

  const choose = () => {
    setSaid(null);
    void window.anur.call("folder:choose", {}).then((r) => {
      if (r.kind === "refused") setSaid(r.reason);
      else if (r.kind === "elsewhere") setSaid("That folder is open in another tab.");
    });
  };

  return (
    <div className="web-history web-folders" role="dialog" aria-label="Folders on your Mac">
      {folder ? (
        <>
          <div className="web-folders-head">
            <h4 title={folder.path}>{folder.name}</h4>
            {actions ? (
              <span className="web-folders-make">
                <button
                  type="button"
                  className="settings-button"
                  onClick={() => {
                    setRequest((r) => ({ kind: "doc", n: (r?.n ?? 0) + 1 }));
                  }}
                >
                  New doc
                </button>
                <button
                  type="button"
                  className="settings-button"
                  onClick={() => {
                    setRequest((r) => ({ kind: "folder", n: (r?.n ?? 0) + 1 }));
                  }}
                >
                  New folder
                </button>
              </span>
            ) : null}
          </div>
          {folder.docs.length === 0 && folder.folders.length === 0 ? (
            <p className="quiet">No docs in this folder yet.</p>
          ) : null}
          <div className="web-folders-tree">
            <FileTree
              docs={folder.docs}
              folders={folder.folders}
              files={folder.files}
              offloaded={folder.offloaded}
              selected={open}
              root={folder.path}
              actions={actions}
              editable={Boolean(actions)}
              request={request}
              onSelect={openDoc}
            />
          </div>
          <hr className="web-more-rule" />
        </>
      ) : null}
      <h4>Folders on your Mac</h4>
      {/* The Mac app's own list of spaces; read again as another folder opens. */}
      <SpaceList key={folder?.path ?? ""} />
      <button type="button" className="settings-button web-folders-choose" onClick={choose}>
        Open a folder…
      </button>
      {said ? (
        <p className="quiet" role="alert">
          {said}
        </p>
      ) : null}
    </div>
  );
}
