/**
 * All templates (36.6): under the first question's box, the jobs on the left
 * (the team's own first), a card per template with what it's for and the boxes
 * it starts with, and a search across them all. A pick closes it; so do Escape
 * and a click outside.
 */
import { useEffect, useRef, useState } from "react";
import { type MapTemplate, TEMPLATE_GROUPS } from "../layout/first-question.ts";
import { findTemplates } from "../layout/template-row.ts";
import { Mark } from "./TemplateMark.tsx";

const TEAM = "Your team's";
/** Boxes a card shows before "+N". */
const CARD_BOXES = 4;

export function TemplateGallery({
  builtIn,
  team,
  chosen,
  onChoose,
  moves,
  onClose,
}: {
  builtIn: readonly MapTemplate[];
  team: readonly MapTemplate[];
  chosen: string | null;
  onChoose: (t: MapTemplate) => void;
  onClose: () => void;
  /** Whether cards say a template's first move: not where no agent will make it. */
  moves: boolean;
}) {
  const groups = [
    ...(team.length ? [TEAM] : []),
    ...TEMPLATE_GROUPS.filter((g) => builtIn.some((t) => t.group === g)),
  ];
  const [group, setGroup] = useState(groups[0] ?? "");
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    search.current?.focus({ preventScroll: true });
    // Below the box, it may open past the window's foot: the page scrolls to show it whole.
    root.current?.scrollIntoView({ block: "nearest" });
    const away = (e: PointerEvent) => {
      const at = e.target as HTMLElement;
      // Its own chip toggles it; anywhere else outside closes it.
      if (!root.current?.contains(at) && !at.closest(".template-all")) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [onClose]);
  const all = [...team, ...builtIn];
  const cards = query.trim()
    ? findTemplates(all, query)
    : group === TEAM
      ? [...team]
      : builtIn.filter((t) => t.group === group);
  const count = (g: string) =>
    g === TEAM ? team.length : builtIn.filter((t) => t.group === g).length;
  return (
    <div ref={root} className="template-gallery" role="dialog" aria-label="All templates">
      <div className="template-gallery-side">
        <input
          ref={search}
          className="template-gallery-search"
          type="search"
          placeholder="Search templates"
          aria-label="Search templates"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
          onKeyDown={(e) => {
            // Enter picks the first found, as a search box's first answer.
            if (e.key === "Enter" && query.trim() && cards[0]) {
              e.preventDefault();
              onChoose(cards[0]);
            }
          }}
        />
        {groups.map((g) => (
          <button
            key={g}
            type="button"
            className={`template-gallery-group${g === group && !query.trim() ? " on" : ""}${g === TEAM ? " team" : ""}`}
            onClick={() => {
              setGroup(g);
              setQuery("");
            }}
          >
            <span>{g}</span>
            <span className="template-gallery-count">{count(g)}</span>
          </button>
        ))}
      </div>
      <div className="template-gallery-cards">
        {cards.length === 0 ? (
          <p className="template-gallery-none">No template matches “{query.trim()}”.</p>
        ) : (
          cards.map((t) => (
            <button
              key={t.id}
              type="button"
              className="template-card"
              aria-pressed={chosen === t.id}
              onClick={() => {
                onChoose(t);
              }}
            >
              <span className="template-card-name">
                <Mark icon={t.icon} />
                {t.label}
              </span>
              <span className="template-card-use">{t.use ?? "Your team's template"}</span>
              {moves && t.first ? (
                <span className="template-first">First: {t.first.shown}</span>
              ) : null}
              <span className="template-card-map">
                <span className="template-preview-boxes">
                  {t.boxes.slice(0, CARD_BOXES).map((b) => (
                    <span key={b}>{b}</span>
                  ))}
                  {t.boxes.length > CARD_BOXES ? (
                    <span className="template-card-more">+{t.boxes.length - CARD_BOXES}</span>
                  ) : null}
                </span>
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
