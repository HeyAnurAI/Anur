import type { SectionTree } from "@anur/core";
import type { MenuEntry } from "../../../shared/ipc-contract.ts";
import { buildTree, type TreeNode } from "./file-tree.ts";

/**
 * The path row above the page: a breadcrumb whose folders open a menu of
 * what's inside them, a button that copies a link to the section at the
 * cursor, and a menu of doc actions.
 */

/** Menu ids for docs carry this prefix; the rest is the doc's path. */
export const DOC_ITEM = "doc:";

function entries(nodes: TreeNode[], current: string | null): MenuEntry[] {
  return nodes.map((n) =>
    n.kind === "folder"
      ? { label: n.name, submenu: entries(n.children, current) }
      : {
          id: `${DOC_ITEM}${n.path}`,
          // A file keeps its ending, so a picture is told from the doc of the same name.
          label: n.kind === "file" && n.ext ? `${n.name}.${n.ext}` : n.name,
          checked: n.path === current,
        },
  );
}

/**
 * What is directly inside `folder` ("" for the top): its folders as submenus, then its docs
 * and its other files together by name, as the files panel lists them.
 */
export function folderMenu(
  docs: readonly string[],
  folder: string,
  current: string | null,
  files: readonly string[] = [],
): MenuEntry[] {
  let nodes = buildTree(docs, [], "name", {}, files);
  for (const part of folder ? folder.split("/") : []) {
    const next = nodes.find((n) => n.kind === "folder" && n.name === part);
    if (!next || next.kind !== "folder") return [];
    nodes = next.children;
  }
  return entries(nodes, current);
}

/** The breadcrumb's segments: each folder on the way, then the doc, with the folder each one lists. */
export function crumbs(docPath: string): { label: string; lists: string }[] {
  const parts = docPath.replace(/(\.excalidraw)?(\.md)?$/i, "").split("/");
  return parts.map((label, i) => ({
    label,
    // A folder lists what's inside it; the doc lists what's beside it.
    lists: parts.slice(0, i === parts.length - 1 ? i : i + 1).join("/"),
  }));
}

/** The section the cursor at `pos` is in: the last one starting at or before it. */
export function sectionAt(tree: SectionTree, pos: number) {
  let found = tree.sections[0] ?? null;
  for (const s of tree.sections) if (s.ownRange.from <= pos) found = s;
  return found;
}
