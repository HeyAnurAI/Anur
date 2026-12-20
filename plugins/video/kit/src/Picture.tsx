import React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { icons } from "lucide-react";

/**
 * Two scenes that stay while the narrator talks, instead of a new card per beat.
 * The picture is the document's subject drawn once: its parts with icons, and
 * what passes between them, shown as it is said. The screen is a phone chat
 * playing a real example.
 */

type Span = { start: number; end: number };
type Beat = Span & { id: string; chunks: (Span & { text: string })[] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a scene's fields belong to its kind; the plugin checked them
type Scene = { kind: string } & Record<string, any>;

export type PictureNode = { id: string; name: string; icon?: string; col: number; row: number };
type Send = {
  from: string;
  to: string;
  what?: string;
  /** Arrives and is refused. */
  bad?: boolean;
  /** Never arrives. */
  lost?: boolean;
  /** A stream, not one message. */
  many?: boolean;
};
type Mark = { on: string; as: "ok" | "bad" | "ask"; text?: string };
type Note = { on: string; text: string };
/** What happens on the picture while one chunk is spoken. */
type Step = {
  show?: string[];
  link?: [string, string][];
  cut?: [string, string][];
  send?: Send[];
  mark?: Mark[];
  note?: Note[];
  look?: string[] | "all";
};

type Timed = { at: number; until: number };
type Plan = {
  shows: Map<string, number>;
  links: { a: string; b: string; at: number; cut?: number }[];
  sends: (Send & Timed & { dur: number; lane: number })[];
  marks: (Mark & Timed)[];
  notes: (Note & Timed)[];
  lits: (Timed & { ids: string[] })[];
  /** `under` is how many lines are noted beneath a part while the camera rests here. */
  cams: { at: number; ids: string[] | "all"; under: number }[];
};

const INK = "#1c1c1a";
const OK = "#2e9b5f";
const NO = "#e03131";
const ASK = "#f08c00";
const FILL = ["#abd9fd", "#b5f1be", "#fee691", "#cfbefe", "#ffd6a9", "#ffcaca"];
const COL = 350;
const ROW = 240;
/** How far from a part's middle its lines begin. */
const EDGE = 90;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = (t: number, at: number, d = 0.4) =>
  interpolate(t, [at, at + d], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
const glide = (t: number, at: number, d: number) =>
  interpolate(t, [at, at + d], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
const pop = (t: number, at: number) =>
  interpolate(t, [at, at + 0.4], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.8)) });
/** Shown from `at` until `until`. */
const during = (t: number, x: Timed) => ease(t, x.at, 0.25) * (1 - ease(t, x.until, 0.25));

/** Everything that happens on the picture, with its time, read from the picture beats' steps. */
export function planPicture(
  nodes: PictureNode[],
  beats: Beat[],
  scenes: Record<string, Scene>,
): Plan {
  const plan: Plan = {
    shows: new Map(),
    links: [],
    sends: [],
    marks: [],
    notes: [],
    lits: [],
    cams: [],
  };
  const known = new Set(nodes.map((n) => n.id));
  const live = (a: string, b: string) =>
    plan.links.find(
      (l) => l.cut === undefined && ((l.a === a && l.b === b) || (l.a === b && l.b === a)),
    );
  for (const beat of beats) {
    const scene = scenes[beat.id];
    if (scene?.kind !== "picture") continue;
    const steps = (scene.steps ?? []) as Step[];
    const inBeat = new Set<string>();
    const under = new Map<string, number>();
    const first = plan.cams.length;
    let looked = false;
    beat.chunks.forEach((c, i) => {
      const step = steps[i] ?? {};
      const t = c.start + 0.05;
      const here = new Set<string>();
      const see = (id: string, at: number) => {
        if (!known.has(id)) return false;
        here.add(id);
        if (!plan.shows.has(id)) plan.shows.set(id, at);
        return true;
      };
      (step.show ?? []).forEach((id, j) => see(id, t + j * 0.12));
      for (const [a, b] of step.link ?? [])
        if (see(a, t) && see(b, t) && !live(a, b)) plan.links.push({ a, b, at: t + 0.15 });
      for (const [a, b] of step.cut ?? []) {
        const l = live(a, b);
        if (l) l.cut = t;
        see(a, t);
        see(b, t);
      }
      const list = step.send ?? [];
      const slot = (c.end - c.start) / Math.max(1, list.length);
      list.forEach((s, j) => {
        const at = t + j * slot;
        if (!see(s.from, at) || !see(s.to, at)) return;
        if (!live(s.from, s.to)) plan.links.push({ a: s.from, b: s.to, at });
        const dur = Math.min(1.3, Math.max(0.7, slot * 0.85));
        const stays = s.bad === true || s.lost === true || s.many === true;
        // What went wrong stays in view for the rest of the thought; each on its own line.
        const lane = stays
          ? plan.sends.filter(
              (o) =>
                o.until === beat.end &&
                ((o.from === s.from && o.to === s.to) || (o.from === s.to && o.to === s.from)),
            ).length
          : 0;
        plan.sends.push({
          ...s,
          at: at + 0.1,
          dur,
          until: stays ? beat.end : at + 0.1 + dur,
          lane,
        });
      });
      for (const m of step.mark ?? [])
        if (see(m.on, t)) {
          plan.marks.push({ ...m, at: t, until: beat.end });
          if (m.text) under.set(m.on, (under.get(m.on) ?? 0) + 1);
        }
      for (const n of step.note ?? [])
        if (see(n.on, t)) {
          plan.notes.push({ ...n, at: t, until: beat.end });
          under.set(n.on, (under.get(n.on) ?? 0) + 1);
        }
      if (step.look) {
        plan.cams.push({ at: t - 0.2, ids: step.look, under: 0 });
        looked = true;
      }
      plan.lits.push({ at: t, until: c.end + 0.2, ids: [...here] });
      here.forEach((id) => inBeat.add(id));
    });
    // One framing per thought, on whatever it touches, unless a step says where to look.
    if (!looked && inBeat.size > 0)
      plan.cams.push({ at: beat.start - 0.3, ids: [...inBeat], under: 0 });
    const most = Math.max(0, ...under.values());
    for (const c of plan.cams.slice(first)) c.under = most;
  }
  plan.cams.sort((a, b) => a.at - b.at);
  return plan;
}

type At = { x: number; y: number };
const place = (n: PictureNode): At => ({ x: n.col * COL, y: n.row * ROW });

/** Where the camera rests to hold these parts: its middle and how close. */
function frameOf(ids: string[], where: Map<string, At>, under: number) {
  const ps = ids.map((id) => where.get(id)).filter((p): p is At => p !== undefined);
  if (ps.length === 0) return { cx: 0, cy: 0, s: 1 };
  const xs = ps.map((p) => p.x);
  const ys = ps.map((p) => p.y);
  const x0 = Math.min(...xs) - 210;
  const x1 = Math.max(...xs) + 210;
  const y0 = Math.min(...ys) - 130;
  // Room under the lowest part for its name and what is noted on it.
  const y1 = Math.max(...ys) + 140 + under * 52;
  const s = Math.max(0.6, Math.min(1.3, 1200 / (x1 - x0), 560 / (y1 - y0)));
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s };
}

const Icon: React.FC<{ name: string | undefined; fallback: string }> = ({ name, fallback }) => {
  const key = (name ?? "")
    .split(/[-_ ]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("") as keyof typeof icons;
  const Drawn = icons[key];
  return Drawn ? (
    <Drawn size={72} color={INK} strokeWidth={2.1} />
  ) : (
    <span style={{ fontSize: 60, fontWeight: 900 }}>{fallback.charAt(0).toUpperCase()}</span>
  );
};

const GLYPH = { ok: "✓", bad: "✕", ask: "?" } as const;
const TONE = { ok: OK, bad: NO, ask: ASK } as const;

/** The picture at this moment. `offset` is when its sequence began, in the video's seconds. */
export const PictureLayer: React.FC<{ plan: Plan; nodes: PictureNode[]; offset: number }> = ({
  plan,
  nodes,
  offset,
}) => {
  const T = useCurrentFrame() / useVideoConfig().fps + offset;
  const where = new Map(nodes.map((n) => [n.id, place(n)]));
  const shownBy = (at: number) =>
    nodes.filter((n) => (plan.shows.get(n.id) ?? Infinity) <= at + 0.6).map((n) => n.id);
  const frame = (c: Plan["cams"][number] | undefined) =>
    frameOf(c ? (c.ids === "all" ? shownBy(c.at) : c.ids) : shownBy(T), where, c?.under ?? 0);
  let ci = 0;
  plan.cams.forEach((c, i) => {
    if (c.at <= T) ci = i;
  });
  const cur = plan.cams[ci];
  const a = frame(ci > 0 ? plan.cams[ci - 1] : cur);
  const b = frame(cur);
  const k = cur ? glide(T, cur.at, 0.9) : 1;
  const cx = a.cx + (b.cx - a.cx) * k;
  const cy = a.cy + (b.cy - a.cy) * k;
  const s = a.s + (b.s - a.s) * k;

  /** A line's two ends, kept clear of the parts it joins. */
  const ends = (from: string, to: string) => {
    const p = where.get(from);
    const q = where.get(to);
    if (!p || !q) return null;
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const ux = (q.x - p.x) / len;
    const uy = (q.y - p.y) / len;
    // The side of the line that is up on screen, for what rides beside it.
    const up = ux >= 0 ? { x: uy, y: -ux } : { x: -uy, y: ux };
    return {
      p: { x: p.x + ux * EDGE, y: p.y + uy * EDGE },
      q: { x: q.x - ux * EDGE, y: q.y - uy * EDGE },
      up,
    };
  };

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transformOrigin: "0 0",
        transform: `translate(${640 - cx * s}px, ${300 - cy * s}px) scale(${s})`,
      }}
    >
      <svg
        style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}
        width={1}
        height={1}
      >
        {plan.links.map((l, i) => {
          const e = ends(l.a, l.b);
          if (!e || T < l.at) return null;
          const cut = l.cut === undefined ? 0 : ease(T, l.cut, 0.2);
          const gone = l.cut === undefined ? 0 : ease(T, l.cut + 0.7, 0.4);
          const mx = (e.p.x + e.q.x) / 2;
          const my = (e.p.y + e.q.y) / 2;
          return (
            <g key={i} opacity={1 - gone}>
              <path
                d={`M${e.p.x} ${e.p.y} L${e.q.x} ${e.q.y}`}
                pathLength={1}
                fill="none"
                stroke={cut > 0 ? NO : INK}
                strokeOpacity={cut > 0 ? 0.9 : 0.3}
                strokeWidth={6}
                strokeLinecap="round"
                strokeDasharray={1}
                strokeDashoffset={1 - ease(T, l.at, 0.4)}
              />
              {cut > 0 ? (
                <g transform={`translate(${mx} ${my}) scale(${cut})`}>
                  <circle r={22} fill={NO} />
                  <path
                    d="M-8 -8 L8 8 M8 -8 L-8 8"
                    stroke="#fff"
                    strokeWidth={5}
                    strokeLinecap="round"
                  />
                </g>
              ) : null}
            </g>
          );
        })}
        {plan.sends.map((m, i) => {
          const e = ends(m.from, m.to);
          if (!e || !m.many || T < m.at || T > m.until + 0.3) return null;
          const seen = during(T, m);
          return Array.from({ length: 7 }, (_, j) => {
            const f = ((((T - m.at) / 1.1 + j / 7) % 1) + 1) % 1;
            return (
              <circle
                key={`${String(i)}-${String(j)}`}
                cx={e.p.x + (e.q.x - e.p.x) * f}
                cy={e.p.y + (e.q.y - e.p.y) * f}
                r={10}
                fill={m.bad ? NO : INK}
                opacity={seen * Math.sin(Math.PI * f)}
              />
            );
          });
        })}
      </svg>

      {nodes.map((n, i) => {
        const at = plan.shows.get(n.id);
        const p = where.get(n.id);
        if (at === undefined || !p || T < at) return null;
        const lit = Math.max(
          0,
          ...plan.lits.filter((l) => l.ids.includes(n.id)).map((l) => during(T, l)),
        );
        // A message taken in makes its part swell for a moment.
        const got = plan.sends
          .filter((m) => m.to === n.id && !m.bad && !m.lost && !m.many)
          .map((m) => T - (m.at + m.dur))
          .filter((d) => d > 0 && d < 0.35)
          .reduce((sum, d) => sum + Math.sin((Math.PI * d) / 0.35) * 0.1, 0);
        const marks = plan.marks.filter((m) => m.on === n.id);
        const struck = marks.find((m) => m.as === "bad" && T >= m.at && T < m.at + 0.5);
        const shake = struck
          ? Math.sin((T - struck.at) * 46) * 7 * (1 - ease(T, struck.at, 0.5))
          : 0;
        const badge = [...marks].reverse().find((m) => T >= m.at && T < m.until + 0.25);
        const under = [
          ...plan.notes.filter((x) => x.on === n.id).map((x) => ({ ...x, tone: undefined })),
          ...marks
            .filter((m) => m.text)
            .map((m) => ({ ...m, text: m.text ?? "", tone: TONE[m.as] })),
        ];
        return (
          <div key={n.id} style={{ position: "absolute", left: p.x, top: p.y }}>
            <div
              style={{
                position: "absolute",
                left: -72,
                top: -72,
                width: 144,
                height: 144,
                borderRadius: 999,
                background: FILL[i % FILL.length],
                border: "5px solid #fff",
                boxShadow: `0 14px 34px rgb(0 0 0 / .18), 0 0 0 ${String(7 * lit)}px rgb(28 28 26 / ${String(0.85 * lit)})`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxSizing: "border-box",
                transform: `translateX(${shake}px) scale(${pop(T, at) * (1 + got + 0.06 * lit)})`,
              }}
            >
              <Icon name={n.icon} fallback={n.name} />
            </div>
            {badge ? (
              <div
                style={{
                  position: "absolute",
                  left: 34,
                  top: -84,
                  width: 46,
                  height: 46,
                  borderRadius: 999,
                  background: TONE[badge.as],
                  color: "#fff",
                  border: "3px solid #fff",
                  fontSize: 28,
                  fontWeight: 900,
                  lineHeight: "46px",
                  textAlign: "center",
                  boxSizing: "content-box",
                  zIndex: 2,
                  opacity: 1 - ease(T, badge.until, 0.25),
                  transform: `scale(${pop(T, badge.at)})`,
                }}
              >
                {GLYPH[badge.as]}
              </div>
            ) : null}
            <div
              style={{
                position: "absolute",
                left: -150,
                top: 82,
                width: 300,
                zIndex: 2,
                textAlign: "center",
                opacity: ease(T, at + 0.1, 0.25),
              }}
            >
              <span
                style={{
                  display: "inline-block",
                  fontSize: 29,
                  fontWeight: 800,
                  padding: "2px 12px",
                  borderRadius: 10,
                  background: "rgb(255 255 255 / .9)",
                  whiteSpace: "nowrap",
                }}
              >
                {n.name}
              </span>
              {under.map((u, j) => {
                // Each takes the next line down among those of its own beat.
                const line = under.slice(0, j).filter((o) => o.until === u.until).length;
                const seen = during(T, u);
                return seen <= 0 ? null : (
                  <div
                    key={j}
                    style={{
                      position: "absolute",
                      left: 150,
                      top: 50 + line * 52,
                      opacity: seen,
                      transform: `translate(-50%, ${(1 - ease(T, u.at, 0.3)) * 14}px)`,
                    }}
                  >
                    <span
                      style={{
                        display: "inline-block",
                        fontSize: 25,
                        fontWeight: 800,
                        padding: "7px 16px",
                        borderRadius: 14,
                        background: u.tone ?? "#fff",
                        color: u.tone ? "#fff" : INK,
                        boxShadow: "0 8px 22px rgb(0 0 0 / .16)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {u.text}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {plan.sends.map((m, i) => {
        const e = ends(m.from, m.to);
        if (!e || T < m.at || T > m.until + 0.3) return null;
        const stays = m.bad === true || m.lost === true || m.many === true;
        // A stream's words sit beside its line; a refused message stops short; a lost one, halfway.
        const reach = m.many ? 0.5 : m.bad ? 0.74 : m.lost ? 0.5 : 1;
        const f = m.many ? 0.5 : glide(T, m.at, m.dur) * reach;
        const off = (stays ? 54 : 0) + m.lane * 54;
        const mid = { x: e.p.x + (e.q.x - e.p.x) * reach, y: e.p.y + (e.q.y - e.p.y) * reach };
        // One that stays keeps to the side of its line with more room from other parts.
        const room = (sign: number) =>
          Math.min(
            ...nodes
              .filter((n) => n.id !== m.from && n.id !== m.to && plan.shows.has(n.id))
              .map((n) => {
                const w = where.get(n.id);
                return w
                  ? Math.hypot(
                      w.x - (mid.x + e.up.x * 54 * sign),
                      (w.y - (mid.y + e.up.y * 54 * sign)) * 2,
                    )
                  : Infinity;
              }),
            Infinity,
          );
        const side = stays && room(-1) > room(1) + 40 ? -off : off;
        const x = e.p.x + (e.q.x - e.p.x) * f + e.up.x * side;
        const y = e.p.y + (e.q.y - e.p.y) * f + e.up.y * side;
        const landed = stays && !m.many ? ease(T, m.at + m.dur, 0.15) : 0;
        const tone = m.bad ? NO : m.lost ? ASK : null;
        const jolt = landed > 0 && landed < 1 ? Math.sin(landed * 18) * 6 : 0;
        const leaving = stays ? ease(T, m.until, 0.25) : ease(T, m.at + m.dur - 0.14, 0.14);
        if (!m.what) return null;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x + jolt,
              top: y,
              zIndex: 3,
              opacity: ease(T, m.at, 0.15) * (1 - leaving),
              // Kept readable when the camera is far back.
              transform: `translate(-50%, -50%) scale(${(stays ? 1 : 1 - 0.4 * leaving) * Math.min(1.4, Math.max(0.9, 1 / Math.sqrt(s)))})`,
            }}
          >
            <span
              style={{
                display: "inline-block",
                fontSize: 26,
                fontWeight: 800,
                padding: "8px 18px",
                borderRadius: 999,
                whiteSpace: "nowrap",
                background: tone && landed > 0.5 ? tone : "#fff",
                color: tone && landed > 0.5 ? "#fff" : INK,
                border: `2.5px solid ${tone && landed > 0.5 ? tone : INK}`,
                boxShadow: "0 8px 20px rgb(0 0 0 / .2)",
              }}
            >
              {m.bad && landed > 0.5 ? "✕ " : ""}
              {m.what}
              {m.lost && landed > 0.5 ? " ?" : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
};

/** One thing on the phone: a message either way, a card, a button, a tap on it, or a small tag. */
type Item =
  | { you: string }
  | { agent: string }
  | { card: { title: string; rows?: string[]; icon?: string } }
  | { button: string }
  | { tap: number }
  | { tag: string };

const lines = (text: string, perLine: number) => Math.max(1, Math.ceil(text.length / perLine));
const heightOf = (it: Item) =>
  "you" in it
    ? lines(it.you, 21) * 27 + 24
    : "agent" in it
      ? lines(it.agent, 21) * 27 + 24
      : "card" in it
        ? 62 + (it.card.rows?.length ?? 0) * 30
        : "button" in it
          ? 54
          : "tag" in it
            ? 36
            : 0;

/** A phone chat that plays as it is told. `beats` are the ones this screen stays for. */
export const ScreenLayer: React.FC<{
  beats: Beat[];
  scenes: Record<string, Scene>;
  offset: number;
}> = ({ beats, scenes, offset }) => {
  const T = useCurrentFrame() / useVideoConfig().fps + offset;
  const items: { it: Item; at: number }[] = [];
  let title = "Chat";
  for (const beat of beats) {
    const scene = scenes[beat.id];
    if (!scene) continue;
    if (typeof scene.title === "string") title = scene.title;
    beat.chunks.forEach((c, i) => {
      const step = (scene.steps?.[i] ?? []) as Item[];
      const slot = (c.end - c.start) / Math.max(1, step.length);
      step.forEach((it, j) => items.push({ it, at: c.start + 0.05 + j * slot }));
    });
  }
  const VIEW = 486;
  let y = 14;
  const laid = items.map((x) => {
    const top = y;
    const h = heightOf(x.it);
    if (h > 0) y += h + 12;
    return { ...x, top, h };
  });
  // The chat moves up as it fills, so the newest is always in view.
  const filled = laid.reduce((sum, x) => sum + (x.h > 0 ? (x.h + 12) * ease(T, x.at, 0.3) : 0), 14);
  const scroll = Math.max(0, filled - VIEW);
  const bubble: React.CSSProperties = {
    display: "inline-block",
    maxWidth: 232,
    fontSize: 19,
    fontWeight: 700,
    lineHeight: "27px",
    padding: "12px 16px",
    borderRadius: 22,
    textAlign: "left",
    boxSizing: "border-box",
  };
  return (
    <div
      style={{
        position: "absolute",
        left: 455,
        top: 14,
        width: 370,
        height: 600,
        borderRadius: 54,
        background: INK,
        boxShadow: "0 30px 80px rgb(0 0 0 / .3)",
        padding: 11,
        boxSizing: "border-box",
        transform: `translateY(${(1 - ease(T, offset, 0.5)) * 30}px)`,
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          borderRadius: 44,
          background: "#f6f5f1",
          overflow: "hidden",
          color: INK,
        }}
      >
        <div
          style={{
            height: 62,
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "0 20px",
            background: "#fff",
            fontSize: 20,
            fontWeight: 800,
            borderBottom: "1px solid #e6e5e0",
            boxSizing: "border-box",
          }}
        >
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              background: FILL[3],
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <icons.Sparkles size={20} color={INK} strokeWidth={2.4} />
          </span>
          {title}
        </div>
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 62,
            bottom: 0,
            overflow: "hidden",
          }}
        >
          <div style={{ position: "absolute", left: 0, right: 0, top: -scroll }}>
            {laid.map((x, i) => {
              const it = x.it;
              if (T < x.at || x.h === 0) return null;
              const k = pop(T, x.at);
              const mine = "you" in it;
              // A tap lands on the button last shown before it.
              const after = laid.slice(i + 1);
              const nextButton = after.findIndex((o) => "button" in o.it);
              const taps =
                "button" in it
                  ? after
                      .slice(0, nextButton < 0 ? undefined : nextButton)
                      .filter((o) => "tap" in o.it)
                  : [];
              const pressed = taps.some((o) => T >= o.at);
              return (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    left: 14,
                    right: 14,
                    top: x.top,
                    textAlign: mine ? "right" : "button" in it || "tag" in it ? "center" : "left",
                    opacity: ease(T, x.at, 0.2),
                    transform: `translateY(${(1 - k) * 16}px)`,
                  }}
                >
                  {"you" in it ? (
                    <span style={{ ...bubble, background: "#2f6fed", color: "#fff" }}>
                      {it.you}
                    </span>
                  ) : "agent" in it ? (
                    <span
                      style={{
                        ...bubble,
                        background: "#fff",
                        boxShadow: "0 2px 8px rgb(0 0 0 / .08)",
                      }}
                    >
                      {it.agent}
                    </span>
                  ) : "card" in it ? (
                    <div
                      style={{
                        background: "#fff",
                        borderRadius: 20,
                        padding: "14px 16px",
                        boxShadow: "0 6px 18px rgb(0 0 0 / .12)",
                        textAlign: "left",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          fontSize: 21,
                          fontWeight: 900,
                        }}
                      >
                        <span
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 10,
                            background: FILL[1],
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Icon1 name={it.card.icon ?? "plane"} />
                        </span>
                        {it.card.title}
                      </div>
                      {(it.card.rows ?? []).map((r, j) => (
                        <div
                          key={j}
                          style={{
                            fontSize: 18,
                            fontWeight: 700,
                            color: "#5e5e5a",
                            lineHeight: "30px",
                          }}
                        >
                          {r}
                        </div>
                      ))}
                    </div>
                  ) : "button" in it ? (
                    <span
                      style={{
                        position: "relative",
                        display: "inline-block",
                        fontSize: 20,
                        fontWeight: 900,
                        padding: "13px 30px",
                        borderRadius: 999,
                        background: pressed ? "#1f8f55" : OK,
                        color: "#fff",
                        boxShadow: "0 8px 20px rgb(46 155 95 / .4)",
                      }}
                    >
                      {it.button}
                      {taps.flatMap((o, a) =>
                        Array.from({ length: "tap" in o.it ? o.it.tap : 0 }, (_, b) => {
                          const r = ease(T, o.at + b * 0.38, 0.5);
                          return T < o.at + b * 0.38 ? null : (
                            <span
                              key={`${String(a)}-${String(b)}`}
                              style={{
                                position: "absolute",
                                left: "50%",
                                top: "50%",
                                width: 30 + r * 150,
                                height: 30 + r * 150,
                                marginLeft: -(15 + r * 75),
                                marginTop: -(15 + r * 75),
                                borderRadius: 999,
                                border: `5px solid ${INK}`,
                                opacity: 1 - r,
                                boxSizing: "border-box",
                              }}
                            />
                          );
                        }),
                      )}
                    </span>
                  ) : "tag" in it ? (
                    <span
                      style={{
                        display: "inline-block",
                        fontSize: 17,
                        fontWeight: 800,
                        padding: "6px 14px",
                        borderRadius: 10,
                        background: INK,
                        color: "#fff",
                      }}
                    >
                      {it.tag}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

const Icon1: React.FC<{ name: string }> = ({ name }) => {
  const key = name
    .split(/[-_ ]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("") as keyof typeof icons;
  const Drawn = icons[key] ?? icons.Circle;
  return <Drawn size={20} color={INK} strokeWidth={2.4} />;
};
