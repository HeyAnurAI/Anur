/** A template's mark beside its name: on its chip and its card in All templates. */
import type { TemplateIcon } from "../layout/first-question.ts";

const PATHS: Record<TemplateIcon, string> = {
  launch: "M3 13c2-5 5-8 10-10-2 5-5 8-10 10zM6 10l-2 2",
  spec: "M4.5 2.5h7a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM6 6h4M6 8.5h4M6 11h2.5",
  campaign: "M2.5 6.5v3l8 3v-9zM10.5 5.5h1a2.5 2.5 0 0 1 0 5h-1",
  decision: "M8 2v12M3 5h10M3 5 1.5 9h3zM13 5l-1.5 4h3z",
  teardown: "M8.5 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM13.5 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  retro: "M13 8a5 5 0 1 1-1.5-3.5M13 2.5V5h-2.5",
  doc: "M4.5 1.5h5l3 3v9a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM9.5 1.5v3h3",
  plan: "M3 3.5h10v10H3zM3 6.5h10M5.5 2v3M10.5 2v3",
  people: "M8 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 14c0-2.8 2.2-4.5 5-4.5s5 1.7 5 4.5",
  idea: "M6 12h4M6.5 14h3M8 2a4 4 0 0 0-2.4 7.2c.5.4.9 1 .9 1.8h3c0-.8.4-1.4.9-1.8A4 4 0 0 0 8 2z",
};

export function Mark({ icon }: { icon: TemplateIcon }) {
  return (
    <svg className="template-mark" viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[icon]} />
    </svg>
  );
}
