/**
 * Folders on the person's Mac, opened through Anur Connect (Design - Web Spaces):
 * the ones chosen before, Open a folder… in the Mac's own picker, and the open
 * folder's docs, as the Mac app's files panel lists them. A doc opens as the map.
 */
import { useCallback, useEffect, useState } from "react";
import type { FolderState, Response } from "../../desktop/src/shared/ipc-contract.ts";
import { FileTree } from "../../desktop/src/renderer/src/regions/FileTree.tsx";
import type { DocRef } from "./saved.ts";

type Space = Response<"spaces:list">["spaces"][number];

/** The folder open through Connect, kept as main tells the Mac's window. */
function useFolder(): FolderState | null {
  const [folder, setFolder] = useState<FolderState | null>(null);
  useEffect(() => {
    void window.anur.call("folder:current", {}).then(setFolder);
    return window.anur.on("folder:changed", setFolder);
  }, []);
  return folder;
}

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
  onClose,
}: {
  /** The doc open as the map now, if it is one. */
  doc: DocRef | null;
  onOpenDoc: (doc: DocRef) => void;
  onClose: () => void;
}) {
  const folder = useFolder();
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const list = useCallback(() => {
    void window.anur.call("spaces:list", {}).then((r) => {
      setSpaces(r.spaces);
    });
  }, []);
  useEffect(list, [list, folder?.path]);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest(".web-folders, .web-folders-button, .menu"))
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
  const openSpace = (path: string) => {
    setSaid(null);
    void window.anur.call("spaces:open", { path }).then((r) => {
      if (r.error) setSaid(r.error);
    });
  };

  return (
    <div className="web-history web-folders" role="dialog" aria-label="Folders on your Mac">
      {folder ? (
        <>
          <h4 title={folder.path}>{folder.name}</h4>
          {folder.docs.length === 0 ? (
            <p className="quiet">No docs in this folder yet.</p>
          ) : (
            <div className="web-folders-tree">
              <FileTree
                docs={folder.docs}
                folders={folder.folders}
                offloaded={folder.offloaded}
                selected={doc && doc.space === folder.path ? doc.path : null}
                root={folder.path}
                onSelect={(path) => {
                  if (/\.md$/i.test(path)) onOpenDoc({ space: folder.path, path });
                }}
              />
            </div>
          )}
          <hr className="web-more-rule" />
        </>
      ) : null}
      <h4>Folders on your Mac</h4>
      {spaces.length === 0 ? <p className="quiet">None opened yet.</p> : null}
      {spaces
        .filter((v) => v.path !== folder?.path)
        .map((v) => (
          <div key={v.path} className="web-history-row">
            <button
              type="button"
              className="web-history-open"
              title={v.path}
              onClick={() => {
                openSpace(v.path);
              }}
            >
              <span className="name">{v.name}</span>
              <span className="when">{v.path}</span>
            </button>
          </div>
        ))}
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
