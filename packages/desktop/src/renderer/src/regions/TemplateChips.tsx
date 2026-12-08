/**
 * The templates under the first question (35.1, 36.6): six chips, the team's
 * own first, then the most picked here; on hover the boxes the new map starts
 * with. All templates opens the rest, by job, with search.
 */
import { useState } from "react";
import type { MapTemplate } from "../layout/first-question.ts";
import { countUse, readUses, rowOf } from "../layout/template-row.ts";
import { TemplateGallery } from "./TemplateGallery.tsx";
import { Mark } from "./TemplateMark.tsx";

/** The boxes a template starts with, as the map would draw them. */
function Preview({ t, moves }: { t: MapTemplate; moves: boolean }) {
  return (
    <div className="template-preview" role="tooltip">
      <div className="template-preview-name">{t.label}</div>
      <div className="template-preview-why">
        Starts with {t.boxes.length} boxes; the agent fills them from what you write.
      </div>
      {moves && t.first ? <div className="template-first">First: {t.first.shown}</div> : null}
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
  onExample,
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
  /** Fills the box with a whole request to send as it is; shown until a first map is made. */
  onExample?: (() => void) | undefined;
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
      {onExample ? (
        <button type="button" className="template-try" disabled={disabled} onClick={onExample}>
          Try an example
        </button>
      ) : null}
      {row.map((t) => (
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
            choose(t);
          }}
        >
          <Mark icon={t.icon} />
          {t.label}
        </button>
      ))}
      <button
        type="button"
        className={`template-all${all ? " open" : ""}`}
        disabled={disabled}
        aria-expanded={all}
        aria-haspopup="dialog"
        onClick={() => {
          setAll((a) => !a);
        }}
      >
        All templates · {builtIn.length + team.length}
      </button>
      {showing ? <Preview t={showing} moves={moves} /> : null}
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
