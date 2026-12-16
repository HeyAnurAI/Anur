import type { FolderState } from "../../../shared/ipc-contract.ts";

/**
 * What Anur says about a folder that a sync service manages: the words behind
 * the status bar's quiet "iCloud Drive" item. No banner above the page.
 */
export const PROVIDERS: Record<NonNullable<FolderState["cloud"]>, string> = {
  icloud: "iCloud Drive",
  dropbox: "Dropbox",
  onedrive: "OneDrive",
  "google-drive": "Google Drive",
  cloud: "a cloud folder",
};

type CloudFolder = Pick<FolderState, "cloud" | "offloaded" | "gitInCloud">;

/** The status item's sentences, or null for a folder no sync service manages. */
export function cloudSummary(folder: CloudFolder): string[] | null {
  if (!folder.cloud) return null;
  const where = PROVIDERS[folder.cloud];
  // In plain words (feedback 2026-11-20 #10): what's true, and what to do about it.
  const lines = [
    folder.gitInCloud
      ? `This folder is in ${where} and in git. ${where} can break git's sync, so keep repos outside ${where} when you can.`
      : `This folder syncs through ${where}. Anur works here as usual.`,
  ];
  const n = folder.offloaded.length;
  if (n > 0) {
    lines.push(
      `${String(n)} ${n === 1 ? "doc is" : "docs are"} still in iCloud. Anur downloads each one when you open it.`,
    );
  }
  return lines;
}
