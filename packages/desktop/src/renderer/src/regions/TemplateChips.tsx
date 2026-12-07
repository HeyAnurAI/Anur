/**
 * The templates under the first question (35.1): one chip each, its mark
 * beside its name, and on hover the boxes the new map starts with.
 */
import { useState } from "react";
import type { MapTemplate, TemplateIcon } from "../layout/first-question.ts";

const PATHS: Record<TemplateIcon, string> = {
  launch: "M3 13c2-5 5-8 10-10-2 5-5 8-10 10zM6 10l-2 2",
  spec: "M4.5 2.5h7a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM6 6h4M6 8.5h4M6 11h2.5",
  campaign: "M2.5 6.5v3l8 3v-9zM10.5 5.5h1a2.5 2.5 0 0 1 0 5h-1",
  decision: "M8 2v12M3 5h10M3 5 1.5 9h3zM13 5l-1.5 4h3z",
  teardown: "M8.5 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM13.5 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  retro: "M13 8a5 5 0 1 1-1.5-3.5M13 2.5V5h-2.5",
  doc: "M4.5 1.5h5l3 3v9a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM9.5 1.5v3h3",
};

function Mark({ icon }: { icon: TemplateIcon }) {
  return (
    <svg className="template-mark" viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[icon]} />
    </svg>
  );
}

/** The boxes a template starts with, as the map would draw them. */
function Preview({ t }: { t: MapTemplate }) {
  return (
    <div className="template-preview" role="tooltip">
      <div className="template-preview-name">{t.label}</div>
      <div className="template-preview-why">
        Starts with {t.boxes.length} boxes; the agent fills them from what you write.
      </div>
      <div className="template-preview-map">
        <span className="template-preview-root">{t.label}</span>
        <span className="template-preview-boxes">
          {t.boxes.map((b) => (
            <span key={b}>{b}</span>
          ))}
        </span>
      </div>
    </div>
  );
}

export function TemplateChips({
  templates,
  chosen,
  disabled,
  onChoose,
}: {
  templates: readonly MapTemplate[];
  chosen: string | null;
  disabled: boolean;
  onChoose: (t: MapTemplate) => void;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const showing = templates.find((t) => t.id === shown) ?? null;
  return (
    <div className="first-question-starters">
      {templates.map((t) => (
        <button
          key={t.id}
          type="button"
          disabled={disabled}
          aria-pressed={chosen === t.id}
          onMouseEnter={() => {
            setShown(t.id);
          }}
          onMouseLeave={() => {
            setShown((s) => (s === t.id ? null : s));
          }}
          onFocus={() => {
            setShown(t.id);
          }}
          onBlur={() => {
            setShown((s) => (s === t.id ? null : s));
          }}
          onClick={() => {
            onChoose(t);
          }}
        >
          <Mark icon={t.icon} />
          {t.label}
        </button>
      ))}
      {showing ? <Preview t={showing} /> : null}
    </div>
  );
}
