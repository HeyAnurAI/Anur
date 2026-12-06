import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TemplateChips } from "../../desktop/src/renderer/src/regions/TemplateChips.tsx";
import { teamTemplate, TEMPLATES } from "../../desktop/src/renderer/src/layout/first-question.ts";

describe("templates on the first question (35.1), as the Mac app and the web map draw them", () => {
  it("shows the six built-in templates, then a team's, with the picked one pressed", () => {
    const team = teamTemplate("templates/Board Update.md", "# Board Update\n\n## Numbers\n");
    const html = renderToStaticMarkup(
      <TemplateChips
        templates={[...TEMPLATES, ...(team ? [team] : [])]}
        chosen="launch"
        disabled={false}
        onChoose={() => undefined}
      />,
    );
    for (const label of [
      "Launch plan",
      "Product spec",
      "Campaign brief",
      "Decision",
      "Competitor teardown",
      "Retro",
      "Board Update",
    ])
      expect(html).toContain(`</svg>${label}</button>`);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*><svg[^]*?<\/svg>Launch plan/);
  });
});
