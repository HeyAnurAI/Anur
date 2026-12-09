/**
 * The templates under the first question (35.1, 36.6): a row of cards that
 * scrolls sideways, Blank first, then six: the team's own, then the most
 * picked here, each its first boxes in colour; on hover what it's for and those boxes named. All templates
 * opens the rest, by job, with search.
 */
import { useState } from "react";
import type { MapTemplate } from "../layout/first-question.ts";
import { countUse, readUses, rowOf } from "../layout/template-row.ts";
import { TemplateGallery } from "./TemplateGallery.tsx";
import { Mark } from "./TemplateMark.tsx";
import { TemplateMiniMap } from "./TemplateMiniMap.tsx";

/** On hover, its name, what it's for, and the boxes the new map starts with, named. */
function Preview({ t }: { t: MapTemplate }) {
  return (
    <div className="template-preview" role="tooltip">
      <div className="template-preview-name">{t.label}</div>
      <div className="template-preview-why">{t.use ?? "Your team's template"}</div>
      <TemplateMiniMap title={t.label} boxes={t.boxes} most={6} />
    </div>
  );
}

/** This computer's storage, where there is one (not in a test's render). */
const store = () => typeof localStorage !== "undefined";

export function TemplateChips({
  builtIn,
  team,
  chosen,
  typed = "",
  disabled,
  onChoose,
  moves = true,
  onBlank,
}: {
  builtIn: readonly MapTemplate[];
  team: readonly MapTemplate[];
  chosen: string | null;
  /** What's typed in the box: the row leads with the templates it fits, picked or not. */
  typed?: string;
  disabled: boolean;
  onChoose: (t: MapTemplate) => void;
  /** Whether templates say their first move: not where no agent will make it (Map it myself). */
  moves?: boolean;
  /** Blank leads the row where it is given: no template, the box as it was. */
  onBlank?: (() => void) | undefined;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // Read once: the row doesn't reorder under the pointer while it's in use.
  const [uses] = useState(() => (store() ? readUses(localStorage) : {}));
  const row = rowOf(builtIn, team, uses, chosen, typed);
  const showing = all ? null : (row.find((t) => t.id === shown) ?? null);
  const choose = (t: MapTemplate) => {
    if (store()) countUse(localStorage, t.id);
    setAll(false);
    setShown(null);
    onChoose(t);
  };
  return (
    <div className="first-question-starters">
      <div className="template-row">
        {onBlank ? (
          <button
            type="button"
            className="template-tile blank"
            disabled={disabled}
            aria-pressed={chosen === null}
            onClick={onBlank}
          >
            <span className="mini-map blank" aria-hidden="true" />
            <span className="template-tile-name">Blank</span>
          </button>
        ) : null}
        {row.map((t) => (
          <button
            key={t.id}
            type="button"
            className="template-tile"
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
              choose(t);
            }}
          >
            <TemplateMiniMap title={t.label} boxes={t.boxes} most={3} bare />
            <span className="template-tile-name">
              <Mark icon={t.icon} />
              {t.label}
            </span>
          </button>
        ))}
        <button
          type="button"
          className={`template-tile template-all${all ? " open" : ""}`}
          disabled={disabled}
          aria-expanded={all}
          aria-haspopup="dialog"
          onClick={() => {
            setAll((a) => !a);
          }}
        >
          All templates · {builtIn.length + team.length}
        </button>
      </div>
      {showing ? <Preview t={showing} /> : null}
      {all ? (
        <TemplateGallery
          moves={moves}
          builtIn={builtIn}
          team={team}
          chosen={chosen}
          onChoose={choose}
          onClose={() => {
            setAll(false);
          }}
        />
      ) : null}
    </div>
  );
}
