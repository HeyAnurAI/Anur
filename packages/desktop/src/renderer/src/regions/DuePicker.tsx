/**
 * A box's due date, picked (35.4): a few days people most often pick, a month
 * to click a day in, and Remove. It opens from the date on a box, in the same
 * menu the box's other marks open in.
 */
import { useState } from "react";
import { dayOf, quickDays } from "../layout/marks.tsx";
import { TrashIcon } from "./Icons.tsx";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** The days of a month as a calendar shows them, Monday first, with blanks before the 1st. */
export function monthGrid(year: number, month: number): (string | null)[] {
  const first = new Date(year, month, 1);
  const blanks = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  return [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length: days }, (_, i) => dayOf(new Date(year, month, i + 1))),
  ];
}

export function DuePicker({
  due,
  onPick,
}: {
  due: string | null;
  /** A day, or null to take the date off. */
  onPick: (day: string | null) => void;
}) {
  const today = new Date();
  const start = due ? new Date(`${due}T00:00`) : today;
  const [shown, setShown] = useState({ y: start.getFullYear(), m: start.getMonth() });
  const now = dayOf(today);
  const step = (by: number) => {
    setShown(({ y, m }) => {
      const d = new Date(y, m + by, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };
  return (
    <div className="due-pick">
      <div className="due-quick">
        {quickDays(today).map((q) => (
          <button
            key={q.label}
            type="button"
            className={q.day === due ? "on" : ""}
            onClick={(e) => {
              e.stopPropagation();
              onPick(q.day);
            }}
          >
            {q.label}
          </button>
        ))}
      </div>
      <div className="due-month">
        <button
          type="button"
          aria-label="Previous month"
          onClick={(e) => {
            e.stopPropagation();
            step(-1);
          }}
        >
          ‹
        </button>
        <span>
          {MONTHS[shown.m]} {shown.y}
        </span>
        <button
          type="button"
          aria-label="Next month"
          onClick={(e) => {
            e.stopPropagation();
            step(1);
          }}
        >
          ›
        </button>
      </div>
      <div className="due-grid" role="grid" aria-label="Pick a day">
        {WEEKDAYS.map((w, i) => (
          <span key={`w${String(i)}`} className="due-weekday" aria-hidden="true">
            {w}
          </span>
        ))}
        {monthGrid(shown.y, shown.m).map((day, i) =>
          day ? (
            <button
              key={day}
              type="button"
              role="gridcell"
              aria-selected={day === due}
              className={`${day === due ? "on" : ""}${day === now ? " today" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                onPick(day);
              }}
            >
              {Number(day.slice(8))}
            </button>
          ) : (
            <span key={`b${String(i)}`} />
          ),
        )}
      </div>
      {due ? (
        <>
          <hr className="map-mark-line" />
          <button
            type="button"
            role="menuitem"
            className="map-mark-remove"
            onClick={(e) => {
              e.stopPropagation();
              onPick(null);
            }}
          >
            <TrashIcon />
            Remove
          </button>
        </>
      ) : null}
    </div>
  );
}
