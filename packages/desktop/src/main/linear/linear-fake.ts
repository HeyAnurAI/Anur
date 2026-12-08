/**
 * A Linear that answers from memory, for check runs only (`ANUR_LINEAR_FAKE=1`
 * with `ANUR_SCREENSHOT`): the map's Linear parts can be seen without a real
 * workspace. Never used in a normal launch.
 */
import type { SectionStatus } from "@anur/core";
import type { Linear, LinearState } from "./linear.ts";
import type { LinearIssue } from "./linear-api.ts";

export type LinearLike = Pick<
  Linear,
  "state" | "connect" | "disconnect" | "create" | "issues" | "setStatus"
>;

const STATE: Record<SectionStatus, string> = {
  pending: "Todo",
  quarter: "In Progress",
  in_progress: "In Progress",
  three_quarters: "In Progress",
  done: "Done",
  blocked: "Blocked",
  cancelled: "Canceled",
};

export function fakeLinear(): LinearLike {
  let next = 128;
  const issues = new Map<string, LinearIssue>();
  const state: LinearState = {
    ready: true,
    connected: true,
    teams: [{ id: "team-check", key: "CHK", name: "Check" }],
  };
  return {
    state: () => Promise.resolve(state),
    connect: () => Promise.resolve(state),
    disconnect: () => Promise.resolve(),
    create: (title: string) => {
      const id = `CHK-${String(next++)}`;
      const url = `https://linear.app/check/issue/${id}/check`;
      issues.set(id, {
        id,
        url,
        title,
        state: "Todo",
        status: "pending",
        assignee: null,
        updatedAt: new Date().toISOString(),
      });
      return Promise.resolve(url);
    },
    issues: (ids: readonly string[]) =>
      Promise.resolve(
        new Map(
          ids.flatMap((id) => {
            const x = issues.get(id);
            return x ? [[id, x] as const] : [];
          }),
        ),
      ),
    setStatus: (id: string, status: SectionStatus) => {
      const was = issues.get(id);
      if (was) issues.set(id, { ...was, status, state: STATE[status] });
      return Promise.resolve(Boolean(was));
    },
  };
}
