import path from "node:path";
import { withCreatedProperties, type CreatedProperties } from "@anur/core";
import type { FolderState } from "../../shared/ipc-contract.ts";
import { writeFileAtomic } from "../../vault/anur-folder.ts";
import { createDoc } from "../folder/search.ts";
import type { Threads } from "../threads/threads.ts";
import type { TerminalDeps } from "./terminal.ts";

/** The folder the terminal's tools work on, and its threads. */
export type ToolsAt = { folder: FolderState; threads: Threads };

/**
 * What the `/anur` tools read and write, answered by the folder's threads:
 * one set for both ways in, Anur open (the front window's folder) and Anur
 * closed (the session's repo, read from disk), so an agent gets the same
 * answer either way (P0.5, "never worse than the agent alone").
 */
export function threadsTools(
  at: () => ToolsAt | null,
  on: {
    /** A new doc's owner and day. */
    createdBy: (folder: string) => Promise<CreatedProperties>;
    /** Marks changed on a doc; `owners` when one named a person. */
    marked?: (rel: string, owners: boolean) => void;
    /** A doc was made: the folder's list is read again. */
    created?: (folder: FolderState) => Promise<void>;
    /** Show a doc; false when nothing can, as with Anur closed. */
    open: (rel: string, section: string | null, view?: "map") => boolean;
  },
): Omit<TerminalDeps, "front" | "committed" | "me" | "about" | "transcript"> {
  const none = { error: "Anur has no folder open." } as const;
  return {
    outline: async (_f, rel, text) => (await at()?.threads.outlineOf(rel, text)) ?? null,
    mark: async (_f, rel, text, marks) => {
      const paths = (await at()?.threads.marksOf(rel, text, marks)) ?? null;
      if (paths?.some(Boolean))
        on.marked?.(
          rel,
          marks.some((m) => m.owner),
        );
      return paths ?? marks.map(() => null);
    },
    bundle: async (_f, rel, text, section) =>
      (await at()?.threads.bundleOf(rel, text, section)) ?? null,
    threads: async (_f, rel, text) => (await at()?.threads.threadsOf(rel, text)) ?? null,
    search: async (words, whole) => at()?.threads.searchSectionsReport(words, whole) ?? none,
    links: async (_f, rel, text, section) => at()?.threads.linksReport(rel, text, section) ?? none,
    propose: async (_f, rel, text, section, body, summary) =>
      (await at()?.threads.proposeFromTerminal(rel, text, section, body, summary)) ?? null,
    keepChat: async (_f, rel, text, chat) =>
      (await at()?.threads.keepChat(rel, text, chat)) ?? null,
    sectionPath: async (_f, rel, text, section) =>
      (await at()?.threads.sectionPathOf(rel, text, section)) ?? null,
    create: async (_window, name, markdown) => {
      const here = at();
      if (!here) return none;
      const made = await createDoc(here.folder, name);
      if (made.kind === "failed") return { error: made.reason };
      const text = withCreatedProperties(markdown, await on.createdBy(here.folder.path));
      await writeFileAtomic(path.join(here.folder.path, made.path), text);
      here.threads.ownWrite(made.path, text);
      await on.created?.(here.folder);
      return { path: made.path };
    },
    open: (_window, rel, section, view) => on.open(rel, section, view),
  };
}
