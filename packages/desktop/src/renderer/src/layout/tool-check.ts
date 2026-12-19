import { servicesNamed } from "../icons/services/index.tsx";

/** An MCP server the agent has, as `agent:tools` reads it (38.26). */
export type ToolState = { name: string; state: "ready" | "sign-in" | "failed" | "starting" };

/** A plan's step whose tool the agent has, but can't use now (38.26; mock "Check before start"). */
export type ToolProblem = {
  path: string[];
  /** The tool as the task names it: "Figma". */
  tool: string;
  why: "sign-in" | "failed";
  /** Where the person signs in, when Anur knows it. */
  connect: string | null;
};

/** A server's own name, without where it's from: "claude.ai Gmail", "plugin:design:figma". */
const bare = (name: string) =>
  (name.split(":").at(-1) ?? name)
    .replace(/^claude\.ai\s+/i, "")
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .trim();

/**
 * The steps whose named tool the agent has but can't use until the person signs in: none of its
 * servers for that tool is ready or starting, and one needs sign-in. A server that failed to
 * start, none at all, or a task with no tool: nothing definite, so nothing is said before it
 * starts; a failure says it then (PRD § 5).
 */
export function toolProblems(
  steps: readonly { path: string[] }[],
  tools: readonly ToolState[],
): ToolProblem[] {
  return steps.flatMap((s) => {
    // Only a tool the task names ("in Figma"): "Email the team" could be any mail.
    const service = servicesNamed(s.path.at(-1) ?? "")[0];
    if (!service) return [];
    const want = [service.name, service.key].map((n) => n.toLowerCase().replace(/[\s_-]+/g, " "));
    // By whole words, so "Slack 2b63e330" or "Slack (Work)" is Slack too.
    const its = tools.filter((t) =>
      want.some((w) =>
        new RegExp(`(^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(
          bare(t.name).replace(/[()]/g, " "),
        ),
      ),
    );
    if (its.some((t) => t.state === "ready" || t.state === "starting")) return [];
    const signIn = its.find((t) => t.state === "sign-in");
    if (!signIn) return [];
    return [
      {
        path: s.path,
        tool: service.name,
        why: "sign-in" as const,
        connect: /^claude\.ai\s/i.test(signIn.name)
          ? "https://claude.ai/settings/connectors"
          : null,
      },
    ];
  });
}
