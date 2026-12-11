/**
 * The part of a file's right-click menu that says where it is and how to point
 * at it, shared by the file list and search, so the two never drift apart.
 */
import type { MenuEntry } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";

/** Reveal in Finder, then its path and links; a folder has no Anur link. */
export function whereItems(kind: "doc" | "file" | "folder", root: string | null): MenuEntry[] {
  return [
    { id: "reveal", label: "Reveal in Finder" },
    { id: "copy-path", label: "Copy path" },
    { id: "copy-full-path", label: "Copy full path", enabled: !!root },
    ...(kind === "folder"
      ? []
      : [
          { id: "copy-anur-link", label: "Copy Anur link" },
          { id: "copy-anur-app-link", label: "Copy Anur app link" },
        ]),
  ];
}

export const OPEN_IN_APP: MenuEntry = { id: "open-app", label: "Open in default app" };

/** Does what a `whereItems` or `OPEN_IN_APP` entry says; false for any other id. */
export function runWhere(id: string | null, path: string, root: string | null): boolean {
  if (id === "reveal") void anur.call("doc:reveal", { path, how: "finder" });
  else if (id === "open-app") void anur.call("doc:reveal", { path, how: "default-app" });
  else if (id === "copy-path") void anur.call("clipboard:write", { text: path });
  else if (id === "copy-full-path" && root)
    void anur.call("clipboard:write", { text: `${root}/${path}` });
  else if (id === "copy-anur-link") void anur.call("link:copy", { path, heading: null });
  else if (id === "copy-anur-app-link")
    void anur.call("link:copy", { path, heading: null, form: "app" });
  else return false;
  return true;
}
