import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TemplateChips } from "../../desktop/src/renderer/src/regions/TemplateChips.tsx";
import { teamTemplate } from "../../desktop/src/renderer/src/layout/first-question.ts";
import { ALL_TEMPLATES } from "../../desktop/src/renderer/src/layout/template-catalog.ts";

describe("templates on the first question (35.1), as the Mac app and the web map draw them", () => {
  it("shows six: a team's first, then the built-ins, the picked one pressed, then All templates", () => {
    const team = teamTemplate("templates/Board Update.md", "# Board Update\n\n## Numbers\n");
    const html = renderToStaticMarkup(
      <TemplateChips
        builtIn={ALL_TEMPLATES}
        team={team ? [team] : []}
        chosen="launch"
        disabled={false}
        onChoose={() => undefined}
      />,
    );
    const labels = [...html.matchAll(/<\/svg>([^<]+)<\/button>/g)].map((m) => m[1]);
    expect(labels).toEqual([
      "Board Update",
      "Launch plan",
      "Product spec",
      "Campaign brief",
      "Decision",
      "Competitor teardown",
    ]);
    expect(html).toContain(`All templates · ${String(ALL_TEMPLATES.length + 1)}`);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*><svg[^]*?<\/svg>Launch plan/);
  });
});
