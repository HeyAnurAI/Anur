/**
 * Open a space's map (mock: AnurObsidian `engineering/mocks/Mock - Open a Space First
 * Screen.html`, direction B). It plays the line beside it once, in the map's own pills:
 * a plan drawn, an agent's ideas kept, a task executed; then it rests on its last frame.
 * While a space is hovered it draws that space instead, from its files (spaces:peek).
 * A picture only: it takes no keys and no clicks, so ⌘N and ⌘O stay the screen's.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { SectionStatus } from "@anur/core";
import type { Response } from "../../../shared/ipc-contract.ts";
import { tintStyle } from "../layout/box-tint.ts";
import { sideways } from "../layout/map-lines.ts";
import { StatusIcon } from "../layout/marks.tsx";
import { ServiceIcon, taskService } from "../icons/services/index.tsx";

type Tint = "blue" | "green" | "yellow" | "purple" | "orange";
type Picked = "keep" | "keep-on" | "execute" | "execute-on";

type Box = {
  key: string;
  /** Its left edge and middle on the 680 × 540 stage; its size is its words', as on the map. */
  x: number;
  y: number;
  c?: Tint | undefined;
  name: string;
  /** Its parent's key, where its line starts; none for the title. */
  parent?: string;
  title?: boolean;
  idea?: boolean;
  status?: SectionStatus | undefined;
  running?: boolean;
  /** Counts beside a doc's name, in a space's preview. */
  note?: string;
  picked?: Picked | undefined;
};

/** The story's frames: what each box is once `step` has come. */
const STEPS_MS = [150, 900, 1050, 1200, 1700, 1850, 2600, 3400, 4100, 4800, 5500, 6200, 6700, 8000];
const LAST = STEPS_MS.length;
/** Which of the three beats under the map a step belongs to. */
const beatOf = (step: number) => (step >= 11 ? 3 : step >= 7 ? 2 : step >= 1 ? 1 : 0);

function storyAt(step: number): Box[] {
  const out: Box[] = [];
  const add = (from: number, b: Box) => {
    if (step >= from) out.push(b);
  };
  add(1, { key: "root", x: 20, y: 270, name: "Launch the beta", title: true });
  add(2, {
    key: "users",
    parent: "root",
    x: 220,
    y: 110,
    c: "orange",
    name: "Pilot users",
  });
  add(3, { key: "chan", parent: "root", x: 220, y: 270, c: "green", name: "Channels" });
  add(4, { key: "budget", parent: "root", x: 220, y: 430, c: "purple", name: "Budget" });
  add(5, {
    key: "pick",
    parent: "users",
    ...{ x: 390, y: 80, c: "orange" },
    name: "Shortlist 5 pilot teams",
    status: "done",
  });
  add(5, {
    key: "invite",
    parent: "users",
    ...{ x: 390, y: 140, c: "orange" },
    name: "Schedule the interviews",
    status: step >= 13 ? "done" : "pending",
  });
  add(6, {
    key: "venue",
    parent: "budget",
    ...{ x: 390, y: 430, c: "purple" },
    name: "Book the venue",
    status: step >= 14 ? "in_progress" : "pending",
    running: step >= 14,
  });
  // The agent's two ideas on Channels; one is kept, then executed.
  const kept = step >= 10;
  add(8, {
    key: "email",
    parent: "chan",
    ...{ x: 390, y: 245, c: "green" },
    name: "Email the waitlist",
    idea: !kept,
    status: !kept ? undefined : step >= 14 ? "done" : step >= 12 ? "in_progress" : "pending",
    running: step >= 12 && step < 14,
    picked:
      step === 9
        ? "keep"
        : step === 10
          ? "keep-on"
          : step === 11
            ? "execute"
            : step === 12
              ? "execute-on"
              : undefined,
  });
  add(8, {
    key: "slack",
    parent: "chan",
    ...{ x: 390, y: 300, c: "green" },
    name: "Post in Slack",
    idea: true,
  });
  return out;
}

/** A space as its files say, for the preview: its title, then its newest docs. */
function spaceBoxes(name: string, docs: NonNullable<Response<"spaces:peek">["docs"]>): Box[] {
  const tints: Tint[] = ["blue", "green", "yellow", "purple", "orange"];
  const gap = Math.min(86, 420 / Math.max(docs.length, 1));
  const y0 = 270 - (gap * (docs.length - 1)) / 2;
  return [
    { key: "root", x: 30, y: 270, name, title: true },
    ...docs.map((d, i): Box => {
      const counts = [
        d.headings ? `${String(d.headings)} heading${d.headings === 1 ? "" : "s"}` : "",
        d.open ? `${String(d.open)} open` : "",
        d.done ? `${String(d.done)} done` : "",
      ].filter(Boolean);
      return {
        key: `doc-${String(i)}`,
        parent: "root",
        x: 250,
        y: y0 + i * gap,
        c: tints[i % tints.length],
        name: d.name,
        note: counts.join(" · "),
      };
    }),
  ];
}

const place = (b: Box): CSSProperties => ({
  position: "absolute",
  left: b.x,
  top: b.y,
  transform: "translateY(-50%)",
});

/** Each pill's width and height as drawn, by its key. */
type Sizes = ReadonlyMap<string, readonly [number, number]>;

/** The map's own lines (`sideways`): level out of a box, parting past where its fold sits. */
function Lines({ boxes, sizes }: { boxes: Box[]; sizes: Sizes }) {
  const by = new Map(boxes.map((b) => [b.key, b]));
  const shape = (b: Box) => {
    const [w, h] = sizes.get(b.key) ?? [0, 0];
    return w ? { x: b.x + w / 2, y: b.y, w, h } : null;
  };
  return (
    <svg className="space-start-lines" viewBox="0 0 680 540" width="680" height="540">
      {boxes.map((b) => {
        const p = b.parent ? by.get(b.parent) : undefined;
        const from = p ? shape(p) : null;
        const to = shape(b);
        if (!p || !from || !to) return null;
        return (
          <path
            key={b.key}
            className={`map-edge tinted space-start-line${b.idea ? " idea" : ""}`}
            pathLength={b.idea ? undefined : 1}
            d={sideways(from, to, !p.title)}
            style={tintStyle(b.c ?? "blue") as CSSProperties}
          />
        );
      })}
    </svg>
  );
}

function Acts({ picked }: { picked: Picked }) {
  const [first, second] = picked.startsWith("keep") ? ["Keep", "Drop"] : ["Execute", "Done"];
  return (
    <div className="map-acts new-tab-backdrop-tools">
      <span className={`map-act primary${picked.endsWith("-on") ? " pressed" : ""}`}>{first}</span>
      <span className="map-act">{second}</span>
    </div>
  );
}

function Pill({ b, measure }: { b: Box; measure: (el: HTMLDivElement | null) => void }) {
  if (b.title)
    return (
      <div ref={measure} className="map-box title pill space-start-in" style={place(b)}>
        <div className="map-box-head">
          <span className="map-box-name">{b.name}</span>
        </div>
      </div>
    );
  const tint = tintStyle(b.c ?? "blue") as CSSProperties;
  if (b.idea)
    return (
      <div
        ref={measure}
        className={`map-option pill space-start-in${b.picked ? " selected" : ""}`}
        style={{ ...place(b), ...tint }}
      >
        {b.picked ? <Acts picked={b.picked} /> : null}
        <div className="map-box-head">
          <span className="map-box-name">{b.name}</span>
        </div>
      </div>
    );
  const tool = b.status ? taskService(b.name) : null;
  return (
    <div
      ref={measure}
      className={`map-box pill has-branch tinted space-start-in${b.status ? ` status-${b.status}` : ""}${b.status === "done" ? " is-done" : ""}`}
      style={{ ...place(b), ...tint }}
    >
      {b.picked ? <Acts picked={b.picked} /> : null}
      <div className="map-box-head">
        {b.status ? (
          <span className="map-mark status">
            <StatusIcon status={b.status} />
          </span>
        ) : null}
        <span className="map-box-name">{b.name}</span>
        {b.note ? <span className="space-start-note">{b.note}</span> : null}
        {b.running ? <span className="map-option-spin" role="status" /> : null}
        {tool ? (
          <span className="map-task-tool">
            <ServiceIcon service={tool} />
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Whether the Mac asks for less motion; drawn without a window (as in tests), it doesn't. */
const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The story's step: it counts up once, or starts at its end where motion is reduced. */
function useStory(): number {
  const [step, setStep] = useState(() => (reducedMotion() ? LAST : 0));
  useEffect(() => {
    if (step === LAST) return;
    const timers = STEPS_MS.map((ms, i) =>
      window.setTimeout(() => {
        setStep(i + 1);
      }, ms),
    );
    return () => {
      timers.forEach((t) => {
        window.clearTimeout(t);
      });
    };
    // Plays once per mount: `step` only says whether it starts at its end.
  }, []);
  return step;
}

/** Scales the 680 × 540 stage to fit the side it's drawn on. */
function useFit(): [React.RefObject<HTMLDivElement | null>, number] {
  const host = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const fit = () => {
      setK(Math.min(el.clientWidth / 720, (el.clientHeight - 80) / 560, 1.15));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);
  return [host, k];
}

/** One picture: its pills, measured once drawn, then the lines between them. */
function Stage({ boxes, on, k }: { boxes: Box[]; on: boolean; k: number }) {
  const els = useRef(new Map<string, HTMLDivElement>());
  const [sizes, setSizes] = useState<Sizes>(() => new Map());
  // After each frame: a pill new or changed (a status, a spinner) has a new size.
  useLayoutEffect(() => {
    let changed = false;
    const next = new Map<string, readonly [number, number]>();
    for (const [key, el] of els.current) {
      const s = [el.offsetWidth, el.offsetHeight] as const;
      const was = sizes.get(key);
      if (!was || was[0] !== s[0] || was[1] !== s[1]) changed = true;
      next.set(key, s);
    }
    if (changed) setSizes(next);
  });
  return (
    <div
      className={`space-start-stage${on ? "" : " off"}`}
      style={{ transform: `translate(-50%, -50%) scale(${String(k)})` }}
    >
      <Lines boxes={boxes} sizes={sizes} />
      {boxes.map((b) => (
        <Pill
          key={b.key}
          b={b}
          measure={(el) => {
            if (el) els.current.set(b.key, el);
            else els.current.delete(b.key);
          }}
        />
      ))}
    </div>
  );
}

export type SpacePeek = { name: string; docs: NonNullable<Response<"spaces:peek">["docs"]> };

export function SpaceStartMap({ peek }: { peek: SpacePeek | null }) {
  const step = useStory();
  const [host, k] = useFit();
  const beat = beatOf(step);
  const story = storyAt(step);
  const space = peek ? spaceBoxes(peek.name, peek.docs) : null;
  return (
    <div ref={host} className="map space-start-map" data-shape="pills" aria-hidden="true" inert>
      {peek ? (
        <p className="space-start-peek">
          <b>{peek.name}</b>
          {peek.docs.length ? " · its newest docs" : " · no docs yet"}
        </p>
      ) : null}
      <Stage boxes={story} on={!space} k={k} />
      {space ? <Stage key={peek?.name} boxes={space} on k={k} /> : null}
      <div className={`space-start-beats${space ? " off" : ""}`}>
        {["Plan on a map", "Deep dive with your agent", "It gets done"].map((t, i) => (
          <span key={t} className={beat === i + 1 ? "on" : beat > i + 1 ? "past" : undefined}>
            <i>{i + 1}</i>
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}
