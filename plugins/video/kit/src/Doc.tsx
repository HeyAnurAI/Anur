import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { PictureLayer, planPicture, ScreenLayer, type PictureNode } from "./Picture";

/**
 * The video: one scene per beat, each changing on its beat's spoken chunks
 * (Mock - Video Scene Kinds). Scenes are laid out on a 1280 by 720 stage and
 * scaled to the frame. The look is the December reels': heavy type, pills,
 * soft gradients.
 */

type Span = { start: number; end: number };
type Beat = Span & { id: string; chunks: (Span & { text: string })[] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a scene's fields belong to its kind; the plugin checked them
type Scene = { kind: string } & Record<string, any>;
export type DocProps = {
  script: {
    title: string;
    scenes: Record<string, Scene>;
    /** The document's parts; those with a place are the picture, drawn once and kept. */
    understanding?: { parts?: Partial<PictureNode>[] };
  };
  timeline: { beats: Beat[]; total: number };
  /** The narration's address, or null for a silent video. */
  audio: string | null;
};

const INK = "#1c1c1a";
const OK = "#2e9b5f";
const NO = "#e03131";
const FILL = ["#abd9fd", "#b5f1be", "#fee691", "#cfbefe", "#ffd6a9", "#ffcaca"];
const LINE = ["#4dabf7", "#69db7c", "#fcc419", "#9775fa", "#ffa94d", "#ff8787"];
const FONT = '"Avenir Next", Avenir, "Helvetica Neue", Arial, sans-serif';
const HAND = '"Bradley Hand", "Marker Felt", "Chalkboard SE", cursive';
const BG: Record<string, string> = {
  night: "radial-gradient(circle at 50% 35%, #26345a 0%, #0f1729 72%)",
  sun: "#ffd6a9",
  lav: "linear-gradient(135deg, #cfbefe 0%, #ffd6a9 100%)",
  sky: "linear-gradient(135deg, #cfbefe 0%, #abd9fd 100%)",
  mint: "linear-gradient(135deg, #b5f1be 0%, #abd9fd 100%)",
  glow: "radial-gradient(circle at 28% 38%, #abd9fd 0%, transparent 45%), radial-gradient(circle at 74% 62%, #cfbefe 0%, transparent 50%), radial-gradient(circle at 50% 112%, #fee691 0%, transparent 45%), #faf9f6",
  paper: "radial-gradient(#dad9d6 1.5px, transparent 1.5px) 0 0 / 32px 32px, #fdfcf8",
};
const KIND_BG: Record<string, string> = {
  define: "night",
  parts: "glow",
  flow: "sky",
  chain: "night",
  versus: "lav",
  change: "sun",
  number: "mint",
  analogy: "sky",
  myth: "night",
  case: "glow",
};

/** Seconds since this scene began. */
const useT = () => useCurrentFrame() / useVideoConfig().fps;
/** 0 to 1 from `at`, over `d` seconds, slowing in. */
const ease = (t: number, at: number, d = 0.4) =>
  // A time that never comes (a step that never lights) stays at 0.
  !Number.isFinite(at)
    ? 0
    : interpolate(t, [at, at + d], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.out(Easing.cubic),
      });
/** 0 to 1 from `at` with a little bounce. */
const bounce = (t: number, at: number, fps: number) =>
  spring({
    frame: Math.max(0, (t - at) * fps),
    fps,
    config: { damping: 13, mass: 0.7, stiffness: 150 },
  });
/** A font size that keeps `text` inside `room` pixels, `base` at most. */
const fit = (text: string, base: number, room: number) =>
  Math.max(16, Math.min(base, Math.floor(room / (Math.max(1, text.length) * 0.62))));

/** One thing on the stage: where it sits, how and when it comes, and what happens to it after. */
const El: React.FC<{
  x: number;
  y: number;
  w: number;
  at: number;
  how?: "pop" | "rise" | "left" | "right";
  /** Falls away. */
  off?: number;
  /** Fades out. */
  out?: number;
  dim?: number;
  /** How much of it is left once dimmed; a third unless said. */
  dimTo?: number;
  /** Swells from the first time, and settles at the second if given. */
  hot?: [number, number?];
  align?: "left" | "center" | "right";
  children: React.ReactNode;
}> = ({
  x,
  y,
  w,
  at,
  how = "pop",
  off,
  out,
  dim,
  dimTo = 0.3,
  hot,
  align = "center",
  children,
}) => {
  const t = useT();
  const { fps } = useVideoConfig();
  const k = bounce(t, at, fps);
  let opacity = ease(t, at, 0.3);
  let tx = how === "left" ? -(1 - k) * 90 : how === "right" ? (1 - k) * 90 : 0;
  let ty = how === "rise" ? (1 - k) * 46 : 0;
  let scale = how === "pop" ? 0.55 + 0.45 * k : 1;
  let rotate = 0;
  if (off !== undefined) {
    const f = ease(t, off, 0.5);
    opacity *= 1 - f;
    ty += 150 * f;
    rotate = 11 * f;
  }
  if (out !== undefined) opacity *= 1 - ease(t, out, 0.3);
  if (dim !== undefined) opacity *= 1 - (1 - dimTo) * ease(t, dim, 0.4);
  if (hot)
    scale *=
      1 + 0.12 * (bounce(t, hot[0], fps) - (hot[1] === undefined ? 0 : ease(t, hot[1], 0.3)));
  tx = Math.round(tx * 10) / 10;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        textAlign: align,
        opacity,
        transform: `translate(${tx}px, ${ty}px) scale(${scale}) rotate(${rotate}deg)`,
      }}
    >
      {children}
    </div>
  );
};

/** Lines over the stage, each drawn from its time. */
const Lines: React.FC<{
  lines: { d: string; at: number; color: string; width?: number; d2?: number }[];
}> = ({ lines }) => {
  const t = useT();
  return (
    <svg
      viewBox="0 0 1280 720"
      style={{ position: "absolute", inset: 0, width: 1280, height: 720 }}
    >
      {lines.map((l, i) => (
        <path
          key={i}
          d={l.d}
          pathLength={1}
          fill="none"
          stroke={l.color}
          strokeWidth={l.width ?? 6}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={1}
          strokeDashoffset={1 - ease(t, l.at, l.d2 ?? 0.6)}
          // Until its time a round-ended line would still show as a dot.
          opacity={t >= l.at ? 1 : 0}
        />
      ))}
    </svg>
  );
};

const Pill: React.FC<{
  bg?: string;
  color?: string;
  size?: number;
  block?: boolean;
  pad?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ bg = "#fff", color = INK, size = 32, block, pad, style, children }) => (
  <span
    style={{
      display: block ? "block" : "inline-block",
      borderRadius: 999,
      padding: pad ?? `${Math.round(size * 0.47)}px ${Math.round(size * 0.94)}px`,
      fontSize: size,
      lineHeight: 1.1,
      background: bg,
      color,
      boxShadow: "0 10px 28px rgb(0 0 0 / .16)",
      whiteSpace: "nowrap",
      position: "relative",
      ...style,
    }}
  >
    {children}
  </span>
);

const Tag: React.FC<{
  bg?: string;
  color?: string;
  size?: number;
  tilt?: number;
  children: React.ReactNode;
}> = ({ bg = INK, color = "#fff", size = 21, tilt = -3, children }) => (
  <span
    style={{
      display: "inline-block",
      fontSize: size,
      padding: "7px 16px",
      borderRadius: 10,
      background: bg,
      color,
      transform: `rotate(${tilt}deg)`,
      boxShadow: "0 8px 20px rgb(0 0 0 / .2)",
      whiteSpace: "nowrap",
    }}
  >
    {children}
  </span>
);

const card: React.CSSProperties = {
  background: "#fff",
  color: INK,
  borderRadius: 26,
  boxShadow: "0 24px 60px rgb(0 0 0 / .22)",
  padding: "26px 30px",
  textAlign: "left",
};
const cardHead: React.CSSProperties = {
  margin: "0 0 14px",
  fontSize: 22,
  color: "#5e5e5a",
  fontWeight: 700,
};
const rowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  fontSize: 30,
  padding: "10px 0",
};
const mark: React.CSSProperties = { background: FILL[2], borderRadius: 10, padding: "0 10px" };

/** Text with what follows its last arrow or equals sign marked, as the value that changed. */
const Marked: React.FC<{ text: string }> = ({ text }) => {
  const m = /^(.*(?:→|->|=)\s*)(.+)$/.exec(text);
  return m ? (
    <>
      {m[1]?.replace("->", "→")}
      <span style={mark}>{m[2]}</span>
    </>
  ) : (
    <>{text}</>
  );
};

type P = { s: Scene; p: [number, number, number] };

const Define: React.FC<P> = ({ s, p }) => {
  // One size for all three, so none reads as the lesser answer before it falls.
  const size = Math.min(fit(s.is, 30, 330), fit(s.isnt[0], 30, 290), fit(s.isnt[1], 30, 290));
  return (
    <>
      <El x={140} y={150} w={1000} at={p[0]}>
        <Pill bg={FILL[0]} size={fit(s.term, 54, 820)} pad="22px 44px">
          {s.term}
        </Pill>
      </El>
      <Lines lines={[{ d: "M640 262 L640 388", at: p[2], color: FILL[0] ?? "#fff" }]} />
      <El x={40} y={400} w={360} at={p[1]} how="rise" off={p[2]}>
        <Pill size={size}>{s.isnt[0]}</Pill>
      </El>
      <El x={410} y={400} w={460} at={p[1] + 0.12} how="rise" hot={[p[2]]}>
        <Pill size={size}>{s.is}</Pill>
      </El>
      <El x={880} y={400} w={360} at={p[1] + 0.24} how="rise" off={p[2]}>
        <Pill size={size}>{s.isnt[1]}</Pill>
      </El>
    </>
  );
};

const Parts: React.FC<P> = ({ s, p }) => {
  const parts: string[] = s.parts;
  const gap = parts.length > 3 ? 104 : 132;
  const ys = parts.map((_, i) => 322 + (i - (parts.length - 1) / 2) * gap);
  // All but the last come on the second chunk; the last lands on the third.
  const at = (i: number) => (i === parts.length - 1 ? p[2] : p[1] + i * 0.25);
  return (
    <>
      <Lines
        lines={ys.map((y, i) => ({
          d: `M470 322 C580 322 580 ${y} 690 ${y}`,
          at: at(i),
          color: LINE[i % LINE.length] ?? INK,
        }))}
      />
      <El x={60} y={285} w={400} at={p[0]} align="right">
        <Pill bg={INK} color="#fff" size={fit(s.whole, 34, 300)}>
          {s.whole}
        </Pill>
      </El>
      {parts.map((name, i) => (
        <El
          key={i}
          x={700}
          y={(ys[i] ?? 322) - 37}
          w={520}
          at={at(i) + 0.3}
          how="left"
          align="left"
        >
          <Pill bg={FILL[i % FILL.length]} size={fit(name, 32, 420)}>
            {name}
          </Pill>
        </El>
      ))}
    </>
  );
};

const Flow: React.FC<P> = ({ s, p }) => {
  const t = useT();
  const steps: string[] = s.steps;
  const key: number = s.key;
  const W = 1160 / steps.length;
  // Steps up to the one that matters light in turn; it holds from the third chunk.
  const lit = (i: number) =>
    i > key ? Infinity : p[0] + (p[2] - p[0]) * (key === 0 ? 0 : i / key);
  return (
    <>
      <Lines
        lines={steps.slice(1).map((_, i) => ({
          d: `M${60 + (i + 1) * W - 18} 322 L${60 + (i + 1) * W + 18} 322`,
          at: Math.min(lit(i + 1), p[2]),
          color: INK,
          d2: 0.3,
        }))}
      />
      {steps.map((name, i) => {
        const on = ease(t, lit(i), 0.3) > 0.5;
        const hot = i === key && ease(t, p[2], 0.3) > 0.5;
        return (
          <El
            key={i}
            x={60 + i * W}
            y={285}
            w={W}
            at={p[0] + i * 0.1}
            dim={i === key ? undefined : p[2]}
            hot={i === key ? [p[2]] : undefined}
          >
            <Pill
              size={fit(name, 30, W - 84)}
              pad="13px 22px"
              bg={hot ? INK : on ? "#fff" : "transparent"}
              color={hot ? "#fff" : on ? INK : "rgb(28 28 26 / .55)"}
              style={on ? {} : { boxShadow: "inset 0 0 0 3px rgb(28 28 26 / .35)" }}
            >
              {name}
            </Pill>
          </El>
        );
      })}
      {s.note ? (
        <El x={60 + key * W - 60} y={196} w={W + 120} at={p[2] + 0.35}>
          <Tag>{s.note}</Tag>
        </El>
      ) : null}
    </>
  );
};

const Chain: React.FC<P> = ({ s, p }) => {
  const links: { name: string; change: string }[] = s.links;
  const cw = links.length === 2 ? 400 : 300;
  const gap = 110;
  // A card swells when its turn comes: the arrow keeps clear of where its edge gets to.
  const clear = Math.ceil(cw * 0.06) + 8;
  const x0 = (1280 - (links.length * cw + (links.length - 1) * gap)) / 2;
  return (
    <>
      <Lines
        lines={links.slice(1).map((_, i) => {
          const from = x0 + (i + 1) * (cw + gap) - gap + clear;
          const to = from + gap - 2 * clear;
          return {
            d: `M${from} 320 L${to} 320 M${to - 16} 304 L${to} 320 L${to - 16} 336`,
            at: p[i + 1] ?? p[2],
            color: FILL[2] ?? "#fff",
          };
        })}
      />
      {links.map((l, i) => (
        <El
          key={i}
          x={x0 + i * (cw + gap)}
          y={230}
          w={cw}
          at={(p[i] ?? p[2]) + (i ? 0.35 : 0)}
          hot={[(p[i] ?? p[2]) + (i ? 0.35 : 0), p[i + 1]]}
        >
          <div style={{ ...card, textAlign: "center" }}>
            <div style={cardHead}>{l.name}</div>
            <div style={{ fontSize: fit(l.change, 38, cw - 70), whiteSpace: "nowrap" }}>
              <Marked text={l.change} />
            </div>
          </div>
        </El>
      ))}
    </>
  );
};

const Versus: React.FC<P> = ({ s, p }) => {
  const t = useT();
  const side = (c: { name: string; rows: { label: string; value: string }[] }, marked: boolean) => (
    <div style={card}>
      <div style={cardHead}>{c.name}</div>
      {c.rows.map((r, i) => (
        <div
          key={i}
          style={{
            ...rowStyle,
            borderTop: i ? "2px solid #f0efec" : 0,
            ...(marked && i === c.rows.length - 1 && ease(t, p[2], 0.3) > 0.5
              ? { background: FILL[2], borderRadius: 12, padding: "10px 12px", margin: "0 -12px" }
              : {}),
          }}
        >
          <span>{r.label}</span>
          <span>{r.value}</span>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <El x={150} y={150} w={440} at={p[0]} how="left" dim={p[2]}>
        {side(s.a, false)}
      </El>
      <El x={690} y={150} w={440} at={p[1]} how="right" hot={[p[2]]}>
        {side(s.b, true)}
      </El>
      <El x={640} y={430} w={540} at={p[2] + 0.3}>
        <Tag size={24}>{s.verdict}</Tag>
      </El>
    </>
  );
};

const Change: React.FC<P> = ({ s, p }) => {
  const before: { label: string; value?: string }[] = s.before;
  const after: { label: string; value?: string }[] = s.after;
  const h = 110 + (after.length + 1) * 62 + 44;
  const top = (720 - 110 - h) / 2 + 20;
  const line = (r: { label: string; value?: string }) => (
    <div style={{ ...rowStyle, fontSize: fit(r.label + (r.value ?? ""), 30, 400) }}>
      <span>{r.label}</span>
      <span>{r.value ?? ""}</span>
    </div>
  );
  return (
    <>
      <El x={380} y={top} w={520} at={p[0]}>
        <div style={{ ...card, height: h }}>
          <div style={cardHead}>{s.thing}</div>
        </div>
      </El>
      {before.map((r, i) => (
        <El
          key={`b${i}`}
          x={410}
          y={top + 70 + i * 62}
          w={460}
          at={p[0] + 0.2}
          how="rise"
          off={p[1]}
          align="left"
        >
          {line(r)}
        </El>
      ))}
      {after.map((r, i) => (
        <El
          key={`a${i}`}
          x={410}
          y={top + 70 + i * 62}
          w={460}
          at={p[1] + 0.15 + i * 0.12}
          how="rise"
          align="left"
        >
          {line(r)}
        </El>
      ))}
      <El x={398} y={top + 82 + after.length * 62} w={484} at={p[2]}>
        <div
          style={{
            ...rowStyle,
            background: FILL[2],
            borderRadius: 12,
            padding: "10px 12px",
            fontSize: fit(s.gain.label + (s.gain.value ?? ""), 30, 400),
          }}
        >
          <span>{s.gain.label}</span>
          <span>{s.gain.value ?? ""}</span>
        </div>
      </El>
    </>
  );
};

const NumberScene: React.FC<P> = ({ s, p }) => {
  const t = useT();
  // A number in the value counts up to itself.
  const m = /^(\D*)(\d+(?:\.\d+)?)(.*)$/.exec(String(s.value));
  const k = ease(t, p[0], 0.9);
  const shown = m
    ? `${m[1] ?? ""}${m[2]?.includes(".") ? (Number(m[2]) * k).toFixed(1) : String(Math.round(Number(m[2]) * k))}${m[3] ?? ""}`
    : s.value;
  return (
    <>
      <El x={80} y={190} w={520} at={p[0]}>
        <div
          style={{
            fontSize: fit(String(s.value), 150, 480),
            fontWeight: 900,
            letterSpacing: -5,
            lineHeight: 1,
          }}
        >
          {shown}
        </div>
        <div style={{ fontSize: fit(s.unit, 38, 480), marginTop: 6 }}>{s.unit}</div>
      </El>
      <El x={600} y={250} w={80} at={p[1]}>
        <div style={{ fontSize: 90, fontWeight: 900, lineHeight: 1 }}>=</div>
      </El>
      <El x={690} y={236} w={520} at={p[1] + 0.2} align="left">
        <Pill size={fit(s.like, 54, 430)} pad="20px 36px">
          {s.like}
        </Pill>
      </El>
      {s.note ? (
        <El x={690} y={380} w={520} at={p[2]} align="left">
          <Tag size={26}>{s.note}</Tag>
        </El>
      ) : null}
    </>
  );
};

const Analogy: React.FC<P> = ({ s, p }) => {
  const t = useT();
  const ys = [178, 308, 438];
  const col: React.CSSProperties = {
    fontSize: 22,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    opacity: 0.65,
  };
  return (
    <>
      <Lines
        lines={ys.map((y, i) => ({
          d: `M486 ${y + 37} L794 ${y + 37}`,
          at: p[2] + 0.2 + i * 0.25,
          color: INK,
        }))}
      />
      <El x={200} y={110} w={280} at={p[0]} how="rise">
        <div style={col}>{s.known.name}</div>
      </El>
      {(s.known.parts as string[]).map((name, i) => (
        <El key={`k${i}`} x={200} y={ys[i] ?? 0} w={280} at={p[0] + 0.1 + i * 0.1} how="left">
          <Pill block size={fit(name, 30, 220)}>
            {name}
          </Pill>
        </El>
      ))}
      <El x={800} y={110} w={280} at={p[1]} how="rise">
        <div style={col}>{s.fresh.name}</div>
      </El>
      {(s.fresh.parts as string[]).map((name, i) => {
        const key = i === s.key && ease(t, p[2] + 0.6, 0.3) > 0.5;
        return (
          <El
            key={`f${i}`}
            x={800}
            y={ys[i] ?? 0}
            w={280}
            at={p[1] + 0.15 + i * 0.2}
            how="right"
            hot={i === s.key ? [p[2] + 0.6] : undefined}
          >
            <Pill
              block
              size={fit(name, 30, 220)}
              bg={key ? INK : FILL[i % FILL.length]}
              color={key ? "#fff" : INK}
            >
              {name}
            </Pill>
          </El>
        );
      })}
    </>
  );
};

const Myth: React.FC<P> = ({ s, p }) => {
  const t = useT();
  return (
    <>
      <El x={170} y={118} w={300} at={p[0]} how="rise" dim={p[2]} align="left">
        <Tag bg="#fff" color={INK}>
          People think
        </Tag>
      </El>
      <El x={140} y={180} w={1000} at={p[0] + 0.15} dim={p[2]} hot={[p[1], p[2]]}>
        <Pill size={fit(s.belief, 46, 840)} pad="20px 40px">
          {s.belief}
          <i
            style={{
              position: "absolute",
              left: 14,
              right: 14,
              top: "50%",
              height: 8,
              borderRadius: 4,
              background: NO,
              transform: `scaleX(${ease(t, p[1], 0.45)})`,
              transformOrigin: "0 50%",
            }}
          />
        </Pill>
      </El>
      <El x={930} y={140} w={160} at={p[1] + 0.3} out={p[2]}>
        <Tag bg={NO} size={34} tilt={-9}>
          No
        </Tag>
      </El>
      <El x={140} y={360} w={1000} at={p[2]} how="rise">
        <Pill bg={FILL[1]} size={fit(s.truth, 46, 840)} pad="20px 40px">
          {s.truth}
        </Pill>
      </El>
      <El x={930} y={326} w={160} at={p[2] + 0.3}>
        <Tag bg={OK}>True</Tag>
      </El>
    </>
  );
};

const Case: React.FC<P> = ({ s, p }) => {
  const t = useT();
  const items: { name: string; on?: boolean }[] = s.items;
  const xs = items.map((_, i) => 640 + (i - (items.length - 1) / 2) * 170);
  const sorted = ease(t, p[1], 0.3);
  if (s.drawn) {
    const figure = (x: number) =>
      `M${x - 17} 208 a17 17 0 1 1 34 1 a17 17 0 1 1 -34 -1 M${x} 226 q4 30 -1 58 M${x - 27} 254 q27 -13 54 1 M${x - 1} 284 l-19 40 M${x - 1} 284 l21 38`;
    const hand: React.CSSProperties = {
      fontFamily: HAND,
      fontSize: 50,
      fontWeight: 700,
      lineHeight: 1.1,
    };
    return (
      <>
        <Lines
          lines={[
            ...xs.map((x, i) => ({
              d: figure(x),
              at: p[0] + i * 0.18,
              color: items[i]?.on ? INK : sorted > 0.5 ? "#868e96" : INK,
              width: 5,
              d2: 0.9,
            })),
            ...xs.flatMap((x, i) =>
              items[i]?.on
                ? [
                    {
                      d: `M${x - 34} 346 q17 -12 34 0 t34 0`,
                      at: p[1] + i * 0.12,
                      color: LINE[0] ?? INK,
                      width: 7,
                      d2: 0.4,
                    },
                  ]
                : [],
            ),
            { d: "M640 396 q-12 36 8 70 m-20 -12 l20 14 l12 -22", at: p[2], color: INK, width: 5 },
          ]}
        />
        <El x={90} y={104} w={700} at={p[0]} how="rise" align="left">
          <div style={hand}>{s.name}</div>
        </El>
        {xs.map((x, i) => (
          <El key={i} x={x - 80} y={356} w={160} at={p[1] + 0.3 + i * 0.1} how="rise">
            <div style={{ ...hand, fontSize: 30, color: items[i]?.on ? "#1c7ed6" : "#868e96" }}>
              {items[i]?.on ? s.on : s.off}
            </div>
          </El>
        ))}
        <El x={140} y={488} w={1000} at={p[2] + 0.4} how="rise">
          <div style={{ ...hand, fontSize: fit(s.result, 56, 900) }}>{s.result}</div>
        </El>
      </>
    );
  }
  return (
    <>
      <El x={90} y={96} w={500} at={p[0]} align="left">
        <Tag>{s.name}</Tag>
      </El>
      {items.map((it, i) => (
        <El
          key={i}
          x={(xs[i] ?? 0) - 75}
          y={190}
          w={150}
          at={p[0] + 0.1 + i * 0.07}
          dim={it.on ? undefined : p[1]}
          dimTo={0.6}
        >
          <div
            style={{
              width: 92,
              height: 92,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              fontSize: 32,
              margin: "0 auto",
              background: it.on && sorted > 0.5 ? LINE[0] : "#fff",
              color: it.on && sorted > 0.5 ? "#fff" : INK,
              boxShadow: "0 10px 26px rgb(0 0 0 / .14)",
            }}
          >
            {it.name.slice(0, 1).toUpperCase()}
          </div>
          <div style={{ marginTop: 10, fontSize: 19, fontWeight: 700 }}>{it.name}</div>
          <div
            style={{
              fontSize: 19,
              fontWeight: 700,
              opacity: sorted,
              color: it.on ? "#1c7ed6" : INK,
            }}
          >
            {it.on ? s.on : s.off}
          </div>
        </El>
      ))}
      <El x={240} y={400} w={800} at={p[2]}>
        <div
          style={{
            ...card,
            display: "inline-block",
            textAlign: "center",
            padding: "20px 34px",
            fontSize: fit(s.result, 38, 700),
            whiteSpace: "nowrap",
          }}
        >
          <Marked text={s.result} />
        </div>
      </El>
    </>
  );
};

const SCENES: Record<string, React.FC<P>> = {
  define: Define,
  parts: Parts,
  flow: Flow,
  chain: Chain,
  versus: Versus,
  change: Change,
  number: NumberScene,
  analogy: Analogy,
  myth: Myth,
  case: Case,
};

/** The narrator's words now, at the foot: one chunk at a time. */
const Caption: React.FC<{ chunks: (Span & { text: string })[]; dark: boolean }> = ({
  chunks,
  dark,
}) => {
  const t = useT();
  const now = [...chunks].reverse().find((c) => t >= c.start - 0.05) ?? chunks[0];
  if (!now) return null;
  // It comes with the first word, never before: the scene before has just let go of its own.
  const shown = ease(t, (chunks[0]?.start ?? 0) - 0.05, 0.12);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 44,
        textAlign: "center",
        opacity: shown,
      }}
    >
      <span
        style={{
          display: "inline-block",
          fontSize: fit(now.text, 24, 1000),
          fontWeight: 800,
          letterSpacing: -0.2,
          padding: "6px 16px",
          borderRadius: 11,
          background: dark ? "rgb(255 255 255 / .12)" : "#fff",
          boxShadow: dark ? "none" : "0 4px 14px rgb(0 0 0 / .1)",
          color: dark ? "#fff" : INK,
        }}
      >
        {now.text}
      </span>
    </div>
  );
};

/** A scene's three changes, in seconds from its start: on its first, second and last chunk. */
function phases(chunks: Span[], lead: number): [number, number, number] {
  const at = (i: number) => (chunks[i]?.start ?? 0) + lead;
  const last = chunks[chunks.length - 1];
  if (!last) return [lead, lead + 0.8, lead + 1.6];
  if (chunks.length >= 3) return [at(0), at(1), at(chunks.length - 1)];
  const d = last.end - (chunks[0]?.start ?? 0);
  if (chunks.length === 2) return [at(0), at(1), at(1) + (last.end - last.start) * 0.5];
  return [at(0), at(0) + d * 0.35, at(0) + d * 0.7];
}

/** How long before its first word a scene's background comes in, in seconds. */
const LEAD = 0.3;

/** Scenes that stay across beats; every other kind is a card of its own beat. */
const STAYS = new Set(["picture", "screen"]);

export const Doc: React.FC<DocProps> = ({ script, timeline, audio }) => {
  const { fps, durationInFrames } = useVideoConfig();
  const beats = timeline.beats;
  const nodes = (script.understanding?.parts ?? []).filter(
    (p): p is PictureNode =>
      typeof p.id === "string" &&
      typeof p.name === "string" &&
      Number.isFinite(p.col) &&
      Number.isFinite(p.row),
  );
  const plan = planPicture(nodes, beats, script.scenes);
  // Beats next to each other on the same staying scene are one stretch of it.
  const runs: { kind: string; beats: Beat[]; first: number }[] = [];
  beats.forEach((b, i) => {
    const kind = script.scenes[b.id]?.kind ?? "";
    const last = runs[runs.length - 1];
    if (last && STAYS.has(kind) && last.kind === kind) last.beats.push(b);
    else runs.push({ kind, beats: [b], first: i });
  });
  return (
    <AbsoluteFill style={{ background: INK }}>
      {audio ? <Audio src={audio} /> : null}
      {runs.map((r) => {
        const b = r.beats[0];
        if (!b) return null;
        const lead = r.first === 0 ? 0 : LEAD;
        const from = Math.round((b.start - lead) * fps);
        const next = beats[r.first + r.beats.length];
        // Held a little under the next scene, which fades in over it.
        const until = next ? Math.round((next.start - LEAD) * fps) + 10 : durationInFrames;
        return (
          <Sequence key={b.id} from={from} durationInFrames={Math.max(1, until - from)}>
            {STAYS.has(r.kind) ? (
              <Stay
                kind={r.kind}
                beats={r.beats}
                offset={from / fps}
                fade={r.first > 0}
                last={!next}
              >
                {r.kind === "picture" ? (
                  <PictureLayer plan={plan} nodes={nodes} offset={from / fps} />
                ) : (
                  <ScreenLayer beats={r.beats} scenes={script.scenes} offset={from / fps} />
                )}
              </Stay>
            ) : (
              <Beat
                beat={b}
                scene={script.scenes[b.id]}
                lead={lead}
                fade={r.first > 0}
                last={!next}
              />
            )}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

/** A scene that stays for several beats, with the narrator's words under it. */
const Stay: React.FC<{
  kind: string;
  beats: Beat[];
  offset: number;
  fade: boolean;
  last: boolean;
  children: React.ReactNode;
}> = ({ kind, beats, offset, fade, last, children }) => {
  const t = useT();
  const end = (beats[beats.length - 1]?.end ?? 0) - offset;
  const leaving = last ? 0 : ease(t, end + 0.05, 0.2);
  // Each beat's words, from this stretch's own start; none shown in the pause between beats.
  const now = beats.find((b) => t >= b.start - offset - 0.05 && t <= b.end - offset + 0.2);
  const chunks = (now?.chunks ?? []).map((c) => ({
    ...c,
    start: c.start - offset,
    end: c.end - offset,
  }));
  return (
    <AbsoluteFill
      style={{
        background: BG[kind === "screen" ? "sky" : "glow"],
        opacity: fade ? ease(t, 0, 0.3) : 1,
      }}
    >
      <div
        style={{
          position: "relative",
          width: 1280,
          height: 720,
          transform: "scale(1.5)",
          transformOrigin: "0 0",
          fontFamily: FONT,
          fontWeight: 800,
          color: INK,
          opacity: 1 - leaving,
        }}
      >
        {children}
        {/* What the camera leaves at the foot fades out under the narrator's words. */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 190,
            background:
              "linear-gradient(to bottom, rgb(250 249 246 / 0) 0%, rgb(250 249 246 / .96) 55%)",
          }}
        />
        {now ? <Caption chunks={chunks} dark={false} /> : null}
      </div>
    </AbsoluteFill>
  );
};

const Beat: React.FC<{
  beat: Beat;
  scene: Scene | undefined;
  lead: number;
  fade: boolean;
  /** The last scene holds; any other lets go of what it shows before the next comes in. */
  last: boolean;
}> = ({ beat, scene, lead, fade, last }) => {
  const t = useT();
  const look =
    scene?.kind === "case" && scene.drawn ? "paper" : (KIND_BG[scene?.kind ?? ""] ?? "glow");
  const dark = look === "night";
  // Chunk times from this scene's own start.
  const chunks = beat.chunks.map((c) => ({
    ...c,
    start: c.start - beat.start + lead,
    end: c.end - beat.start + lead,
  }));
  const Draw = scene ? SCENES[scene.kind] : undefined;
  // Gone within a quarter second of its last word, so two scenes' words never overlap.
  const leaving = last ? 0 : ease(t, beat.end - beat.start + lead + 0.05, 0.2);
  return (
    <AbsoluteFill style={{ background: BG[look], opacity: fade ? ease(t, 0, 0.3) : 1 }}>
      <div
        style={{
          position: "relative",
          width: 1280,
          height: 720,
          transform: "scale(1.5)",
          transformOrigin: "0 0",
          fontFamily: FONT,
          fontWeight: 800,
          color: dark ? "#fff" : INK,
          opacity: 1 - leaving,
        }}
      >
        {Draw && scene ? <Draw s={scene} p={phases(chunks, 0.05)} /> : null}
        <Caption chunks={chunks} dark={dark} />
      </div>
    </AbsoluteFill>
  );
};
