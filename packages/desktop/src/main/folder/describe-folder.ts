import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { cloudProviderOf, findConflictCopies } from "@anur/core";
import type { FolderState } from "../../shared/ipc-contract.ts";
import { listOffloaded } from "../../vault/icloud.ts";
import { inICloud } from "./icloud.ts";
import { docTimes, listDocs } from "./list-docs.ts";

/**
 * What the sidebar and banners need to know about a folder, read fresh from
 * disk: also how the `/anur` tools see a repo while Anur is closed.
 */
export async function describeFolder(
  folder: string,
  readOnlyReason: string | null,
  home: string = homedir(),
): Promise<FolderState> {
  const { docs, truncated, folders, files } = await listDocs(folder);
  const cloud = cloudProviderOf(folder, home) ?? ((await inICloud(folder, home)) ? "icloud" : null);
  const gitInCloud =
    cloud !== null &&
    (await stat(path.join(folder, ".git")).then(
      () => true,
      () => false,
    ));
  return {
    name: path.basename(folder),
    path: folder,
    mode: readOnlyReason ? "read-only" : "writable",
    reason: readOnlyReason,
    docs,
    folders,
    files,
    times: await docTimes(folder, [...docs, ...files]),
    truncated,
    cloud,
    gitInCloud,
    offloaded: cloud === "icloud" ? await listOffloaded(folder) : [],
    conflicts: findConflictCopies(docs, cloud),
  };
}
