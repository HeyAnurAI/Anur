/**
 * The new tab's pitch in one quiet line: plan, deep dive with your agent,
 * execute in the apps the work lives in. Mac and web alike.
 */
import type { ReactNode } from "react";

/** The apps a task can run in, each in its own mark. */
const APPS: { name: string; icon: ReactNode }[] = [
  {
    name: "Gmail",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M2 8.2 12 15l10-6.8"
          fill="none"
          stroke="#EA4335"
          strokeWidth="3.6"
          strokeLinejoin="round"
        />
        <path
          d="M18.4 9.6 22 7.2V8.6"
          fill="none"
          stroke="#FBBC04"
          strokeWidth="3.6"
          strokeLinejoin="round"
        />
        <path d="M2 7.2v11.3A1.5 1.5 0 0 0 3.5 20H6V10z" fill="#4285F4" />
        <path d="M22 7.2v11.3a1.5 1.5 0 0 1-1.5 1.5H18V10z" fill="#34A853" />
        <path d="M2 7.2 6 10V5.4L4.4 4.3A1.5 1.5 0 0 0 2 5.5z" fill="#C5221F" />
      </svg>
    ),
  },
  {
    name: "Jira",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M21.6 11.4 12.6 2.4 12 1.8 2.4 11.4a.9.9 0 0 0 0 1.2l6.2 6.2L12 22.2l9.6-9.6a.9.9 0 0 0 0-1.2zM12 15.1 8.9 12 12 8.9l3.1 3.1z"
          fill="#2684FF"
        />
        <path d="M12 8.9A5.2 5.2 0 0 1 12 1.8L5.3 8.5 9 12.2z" fill="#0052CC" opacity=".85" />
      </svg>
    ),
  },
  {
    name: "Slack",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="8.6" y="2" width="3.6" height="9" rx="1.8" fill="#36C5F0" />
        <rect x="4.4" y="7.4" width="3.6" height="3.6" rx="1.8" fill="#36C5F0" />
        <rect x="13" y="8.6" width="9" height="3.6" rx="1.8" fill="#2EB67D" />
        <rect x="13" y="4.4" width="3.6" height="3.6" rx="1.8" fill="#2EB67D" />
        <rect x="11.8" y="13" width="3.6" height="9" rx="1.8" fill="#ECB22E" />
        <rect x="16" y="13" width="3.6" height="3.6" rx="1.8" fill="#ECB22E" />
        <rect x="2" y="11.8" width="9" height="3.6" rx="1.8" fill="#E01E5A" />
        <rect x="7.4" y="16" width="3.6" height="3.6" rx="1.8" fill="#E01E5A" />
      </svg>
    ),
  },
  {
    name: "Calendar",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2.5" fill="#fff" />
        <path d="M5.5 3H18.5A2.5 2.5 0 0 1 21 5.5V7H3V5.5A2.5 2.5 0 0 1 5.5 3z" fill="#4285F4" />
        <path d="M3 7v11.5A2.5 2.5 0 0 0 5.5 21H7V7z" fill="#1967D2" opacity=".9" />
        <path d="M7 19h10v2H7z" fill="#34A853" />
        <path d="M19 7h2v10h-2z" fill="#FBBC04" />
        <path d="M17 17h4l-4 4z" fill="#EA4335" />
        <text
          x="13"
          y="16.4"
          textAnchor="middle"
          fontSize="8.4"
          fontWeight="700"
          fontFamily="Arial, sans-serif"
          fill="#1A73E8"
        >
          31
        </text>
      </svg>
    ),
  },
];

export function NewTabSteps() {
  return (
    <ol className="new-tab-steps">
      <li>
        <span className="new-tab-n">1</span>Plan
      </li>
      <li aria-hidden="true" className="new-tab-then">
        →
      </li>
      <li>
        <span className="new-tab-n">2</span>Deep dive with your agent
      </li>
      <li aria-hidden="true" className="new-tab-then">
        →
      </li>
      <li>
        <span className="new-tab-n">3</span>Execute in
        <span className="new-tab-apps">
          {APPS.map((a) => (
            <span key={a.name} title={a.name} aria-label={a.name} role="img">
              {a.icon}
            </span>
          ))}
        </span>
      </li>
    </ol>
  );
}

/** A box on the faded map: place, width, branch colour (null: the title), and what it is. */
type Kind = "box" | "idea" | "task" | "done";
type Pill = [x: number, y: number, w: number, c: string | null, kind?: Kind];

// One map spread to both sides of the tab, as a real one grows: the title in the
// middle, five branches, their boxes, ideas proposed and not yet kept (dashed),
// tasks (outlined, one done), and the bars of actions that float over a box.
const BACKDROP: { from: [number, number]; to: Pill }[] = [
  { from: [600, 350], to: [800, 170, 120, "blue"] },
  { from: [600, 350], to: [830, 330, 140, "green"] },
  { from: [600, 350], to: [800, 520, 130, "yellow"] },
  { from: [600, 350], to: [290, 220, 130, "purple"] },
  { from: [600, 350], to: [270, 470, 140, "orange"] },
  { from: [920, 170], to: [990, 110, 110, "blue"] },
  { from: [920, 170], to: [990, 170, 140, "blue", "idea"] },
  { from: [920, 170], to: [990, 230, 110, "blue", "idea"] },
  { from: [970, 330], to: [1040, 300, 120, "green", "task"] },
  { from: [970, 330], to: [1040, 360, 130, "green", "done"] },
  { from: [930, 520], to: [1000, 490, 130, "yellow", "task"] },
  { from: [930, 520], to: [1000, 550, 110, "yellow", "task"] },
  { from: [930, 520], to: [1000, 610, 120, "yellow", "done"] },
  { from: [290, 220], to: [130, 160, 110, "purple"] },
  { from: [290, 220], to: [110, 225, 130, "purple", "idea"] },
  { from: [270, 470], to: [100, 430, 120, "orange"] },
  { from: [270, 470], to: [120, 495, 100, "orange", "idea"] },
  { from: [270, 470], to: [90, 560, 130, "orange", "task"] },
];

/** The bar of actions over a box, as the map floats it: one button lit, one plain. */
function Bar({ x, y, w }: { x: number; y: number; w: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height="26" rx="8" className="new-tab-backdrop-bar" />
      <rect
        x={x + 6}
        y={y + 6}
        width={w / 2 - 9}
        height="14"
        rx="5"
        className="new-tab-backdrop-go"
      />
      <rect
        x={x + w / 2 + 3}
        y={y + 6}
        width={w / 2 - 9}
        height="14"
        rx="5"
        className="new-tab-backdrop-plain"
      />
    </g>
  );
}

/** The new tab's backdrop: a mind map at work, faded nearly away, so the tab reads as the start of one. */
export function NewTabBackdrop() {
  const h = 26;
  return (
    <svg
      className="new-tab-backdrop"
      viewBox="0 0 1200 700"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="new-tab-fade" cx="50%" cy="45%" r="60%">
          <stop offset="0.25" stopColor="#000" />
          <stop offset="1" stopColor="#fff" />
        </radialGradient>
        <mask id="new-tab-mask">
          <rect width="1200" height="700" fill="url(#new-tab-fade)" />
        </mask>
      </defs>
      <g mask="url(#new-tab-mask)">
        {BACKDROP.map(({ from: [x1, y1], to: [x, y, w, c, kind = "box"] }) => {
          const left = x < x1;
          const x2 = left ? x + w : x;
          const mx = (x1 + x2) / 2;
          const line = `var(--tint-${c ?? "gray"}-line)`;
          return (
            <g key={`${String(x)}-${String(y)}`}>
              <path
                d={`M${String(x1)} ${String(y1)} C${String(mx)} ${String(y1)} ${String(mx)} ${String(y)} ${String(x2)} ${String(y)}`}
                fill="none"
                stroke={line}
                strokeWidth="2"
                strokeDasharray={kind === "idea" ? "5 5" : undefined}
              />
              <rect
                x={x}
                y={y - h / 2}
                width={w}
                height={h}
                rx={h / 2}
                fill={kind === "box" ? line : "var(--sheet)"}
                stroke={kind === "done" ? "var(--mark-done)" : line}
                strokeWidth={kind === "box" ? 0 : 2}
                strokeDasharray={kind === "idea" ? "6 4" : undefined}
              />
              {kind === "done" ? (
                <path
                  d={`M${String(x + w - 24)} ${String(y)}l4 4 8-8`}
                  fill="none"
                  stroke="var(--mark-done)"
                  strokeWidth="2.2"
                />
              ) : null}
            </g>
          );
        })}
        <rect x="520" y="333" width="160" height="34" rx="17" className="new-tab-backdrop-title" />
        {/* Keep · Drop over a proposed idea; Execute · Done over a task. */}
        <Bar x={995} y={128} w={110} />
        <Bar x={1005} y={448} w={110} />
        <Bar x={105} y={182} w={110} />
      </g>
    </svg>
  );
}
