/**
 * The Mac and the web give the agent the same tools for the same work. Each
 * shared tool's inputs come from core (runs/agent-tools.ts); this holds both
 * hosts to that, and holds what Anur's prompts ask for to what each host's
 * tools take, so a change on one side can't quietly break the other.
 */
import {
  OfferedOptions,
  OPTIONS_MAX,
  REPORT_RUN_DESCRIPTION,
  ReportRunInput,
  SHARED_TOOLS,
  actionPrompt,
  askPrompt,
  planPrompt,
  toolSchema,
  type RunHost,
} from "@anur/core";
import { TOOLS as WEB } from "@anur/helper/protocol";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { TOOLS as MAC } from "../../desktop/src/agent/tool-list.ts";

type Schema = { properties?: Record<string, Schema>; items?: Schema; maxItems?: number };
const mac = (name: string) => MAC.find((t) => t.name === name);
const web = (name: string) => (WEB as Record<string, { input: z.ZodType } | undefined>)[name];
const props = (s: Schema | undefined) => Object.keys(s?.properties ?? {});

describe("the agent tools the Mac and the web share", () => {
  it.each(SHARED_TOOLS)("both hosts have $mac / $web", ({ mac: m, web: w }) => {
    expect(mac(m)).toBeDefined();
    expect(web(w)).toBeDefined();
  });

  it("report the run with one set of inputs and one description", () => {
    const m = mac("anur_report_run");
    expect(m?.inputSchema).toEqual(toolSchema(ReportRunInput));
    expect(m?.description).toBe(REPORT_RUN_DESCRIPTION);
    expect(web("anur_report_run")?.input).toBe(ReportRunInput);
  });

  it("offer options of one shape, as many on each", () => {
    const m = (mac("anur_offer_options")?.inputSchema as Schema).properties?.options;
    expect(m?.items).toEqual(toolSchema(OfferedOptions).items);
    expect(m?.maxItems).toBe(OPTIONS_MAX);
    expect(WEB.offer_options.input.shape.options).toBe(OfferedOptions);
  });

  // `several: true` was asked of the Mac's offer tool, which takes no `several` (found 2026-12-04).
  it.each<[RunHost, Schema[]]>([
    ["doc", MAC.map((t) => t.inputSchema as Schema)],
    ["map", Object.values(WEB).map((t) => z.toJSONSchema(t.input) as Schema)],
  ])("the %s prompts name only arguments its tools take", (host, schemas) => {
    const takes = new Set(
      schemas.flatMap((s) => [...props(s), ...props(s.properties?.options?.items)]),
    );
    const prompts = [
      planPrompt("Launch", "", host),
      askPrompt("Who first?", host),
      actionPrompt("build", "Launch", "", host),
      actionPrompt("check", "Launch", "", host),
    ].join("\n");
    const named = [...prompts.matchAll(/`([a-z_]+)(?::[^`]*)?`/g)].map((m) => m[1] ?? "");
    expect(named.filter((n) => !takes.has(n))).toEqual([]);
  });
});
