import type { Response } from "../../../shared/ipc-contract.ts";

export type DevVersion = NonNullable<Response<"app:dev-version">>;

/** Longer than this, the branch's name is cut short in the status bar. */
const MAX = 40;

/** What the branch is for, in words: task/dev-version → "dev version". */
export function workOf(branch: string): string {
  if (branch === "HEAD") return "no branch";
  const words = (branch.split("/").pop() ?? branch).replace(/[-_]+/g, " ").trim();
  return words.length > MAX ? `${words.slice(0, MAX - 1)}…` : words;
}

/** Anur Dev's label: how many commits it holds, then what its branch is working on. */
export function devLabel(dev: DevVersion): { text: string; detail: string[] } {
  return {
    text: `Dev #${String(dev.count)} · ${workOf(dev.branch)}`,
    detail: [
      `Commit ${String(dev.count)} on ${dev.branch} (${dev.commit})`,
      `Newest change: ${dev.subject}`,
    ],
  };
}
