/**
 * `anur_run_action`, the agent's way to do what the app does (layout/actions.ts): one
 * name, description and input for the Mac app's agent (agent/tool-list.ts) and the web
 * map's (helper's protocol.ts), so voice mode's ask (shared/voice-ask.ts) holds on both.
 */
import { z } from "zod";
import { ACTIONS } from "../renderer/src/layout/actions.ts";

export const RUN_ACTION = "anur_run_action";

export const RUN_ACTION_DESCRIPTION = `Do something in the app itself, as the person's own click or key would: change how the map looks, go to a box, fold it, mark it, color it, add or rename a box, start a plan or a deeper look. Use it whenever the person asks for one of these, instead of describing how; then say what was done in a few words. Actions (those "on boxes" take \`boxes\`, the headings they act on; with none given, the boxes the person has picked):\n${ACTIONS.map(
  (a) =>
    `${a.id}${a.target === "boxes" ? " (on boxes)" : a.names ? " (boxes: optional)" : ""}${a.values ? ` [${a.values.map((v) => v.value).join(", ")}]` : ""}${a.text ? " (takes text)" : a.adds ? " (text: what the person adds about how, if anything)" : ""}: ${a.does}`,
).join("\n")}`;

export const RunActionInput = z
  .object({
    action: z.string().describe("The action's ID, from the list."),
    value: z.string().describe("One of the action's listed values, when it takes one.").optional(),
    text: z
      .string()
      .describe(
        "The name the person gave, for an action that takes text; or, for a run (execute, plan, go deeper, fact-check), what the person added about how to do it, in their words.",
      )
      .optional(),
    boxes: z
      .array(z.string())
      .describe("The headings of the boxes it acts on, as on the map.")
      .optional(),
  })
  .strict();
export type RunActionInput = z.infer<typeof RunActionInput>;

/** What the agent is told once the action ran, or why it didn't: the same on both. */
export const runActionAnswer = (done: { ok: boolean; says: string }) =>
  done.ok ? `Done: ${done.says}. Say so in a few words.` : done.says;
