import { PROTOCOL_VERSION } from "@anur/helper/protocol";
import { describe, expect, it } from "vitest";
import { linkOf } from "./connection.ts";

const ready = {
  type: "ready" as const,
  token: "t",
  version: PROTOCOL_VERSION,
  agent: { id: "claude-code", name: "Claude Code", state: "ready" as const } as never,
  voice: true,
};

describe("voice mode's calls a Connect answers", () => {
  // A Connect closes the connection on a call it doesn't know, and with it any chat under way.
  it("are the first ones for a Connect that doesn't say", () => {
    const link = linkOf(ready);
    expect(link).toMatchObject({ kind: "on", voice: true });
    expect(link.kind === "on" && link.voiceCalls).toContain("listen");
    expect(link.kind === "on" && link.voiceCalls).not.toContain("finished");
  });

  it("are the ones it lists", () => {
    expect(linkOf({ ...ready, voiceCalls: ["hear", "finished"] })).toMatchObject({
      voiceCalls: ["hear", "finished"],
    });
  });
});
