import { describe, expect, it } from "vitest";
import { RUN_ACTION_DESCRIPTION } from "../../../shared/run-action-tool.ts";
import { actionById, namedPath, provideBoxPath } from "./actions.ts";

describe("A plan's actions may name a box (Design - Several Plans)", () => {
  it("finds the first named box the map knows", () => {
    const off = provideBoxPath((id) => (id === "b2" ? ["Plan", "Launch"] : null));
    expect(namedPath({ id: "plan.stop", targets: ["gone", "b2"] })).toEqual(["Plan", "Launch"]);
    expect(namedPath({ id: "plan.stop" })).toBeNull();
    off();
    expect(namedPath({ id: "plan.stop", targets: ["b2"] })).toBeNull();
  });

  it("stays app-wide, so voice runs it at once, and tells the agent a box may be named", () => {
    for (const id of ["plan.stop", "step.go", "step.retry", "step.skip", "step.done"]) {
      expect(actionById(id)).toMatchObject({ target: "app", names: true });
      expect(RUN_ACTION_DESCRIPTION).toContain(`${id} (boxes: optional)`);
    }
  });
});
