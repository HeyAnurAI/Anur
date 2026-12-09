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
    const labels = [...html.matchAll(/<\/svg>([^<]+)<\/span><\/button>/g)].map((m) => m[1]);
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
    expect(html).toMatch(
      /aria-pressed="true"[^>]*>(?:(?!<\/button>)[^])*<\/svg>Launch plan<\/span>/,
    );
    // Each card draws its first boxes in colour only; their names show on hover.
    expect(html).toContain('<span class="mini-map bare"');
    expect(html).not.toContain("Goal and the number");
  });

  it("leads with Blank where the box offers it, pressed while no template is picked", () => {
    const row = (chosen: string | null) =>
      renderToStaticMarkup(
        <TemplateChips
          builtIn={ALL_TEMPLATES}
          team={[]}
          chosen={chosen}
          disabled={false}
          onChoose={() => undefined}
          onBlank={() => undefined}
        />,
      );
    expect(row(null)).toMatch(
      /^<div class="first-question-starters"><div class="template-row"><button[^>]*class="template-tile blank"[^>]*aria-pressed="true"/,
    );
    expect(row("launch")).toMatch(/class="template-tile blank"[^>]*aria-pressed="false"/);
    expect(row(null).match(/aria-pressed="true"/g)).toHaveLength(1);
  });
});
