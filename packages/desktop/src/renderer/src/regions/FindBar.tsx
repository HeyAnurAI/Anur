import { useEffect, useRef } from "react";
import { keyLabel } from "../keys.ts";

/**
 * ⌘F's bar (find mock), at the top right of the page or the map: the word,
 * "2 of 5", ↑ ↓ and ✕. ↵ next, ⇧↵ previous, Esc closes.
 */
export function FindBar({
  query,
  count,
  at,
  asked,
  onQuery,
  onStep,
  onClose,
}: {
  query: string;
  count: number;
  at: number;
  /** Bumped by each ⌘F: the box takes the keys again, its word selected. */
  asked: number;
  onQuery: (q: string) => void;
  onStep: (dir: 1 | -1) => void;
  onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [asked]);
  const none = query !== "" && count === 0;
  return (
    <div className="find-bar" role="search">
      <input
        autoComplete="off"
        ref={input}
        value={query}
        aria-label="Find in this doc"
        placeholder="Find in this doc"
        spellCheck={false}
        onChange={(e) => {
          onQuery(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onStep(e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      />
      <span className={`find-count${none ? " none" : ""}`} aria-live="polite">
        {query === "" ? "" : none ? "No match" : `${String(at + 1)} of ${String(count)}`}
      </span>
      <span className="find-sep" />
      <button
        type="button"
        title={keyLabel("Previous (⇧↵)")}
        aria-label="Previous match"
        disabled={count === 0}
        onClick={() => {
          onStep(-1);
        }}
      >
        ↑
      </button>
      <button
        type="button"
        title="Next (↵)"
        aria-label="Next match"
        disabled={count === 0}
        onClick={() => {
          onStep(1);
        }}
      >
        ↓
      </button>
      <button type="button" title="Close (Esc)" aria-label="Close find" onClick={onClose}>
        ✕
      </button>
    </div>
  );
}
