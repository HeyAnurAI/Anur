/**
 * The new tab's pitch: plan, deep dive with your agent, execute, as three
 * pictures above the box. Mac and web alike.
 */
import type { ReactNode } from "react";

const line = (c: string) => `var(--tint-${c}-line)`;

/** A curve from a parent's right edge to a child's left, as the map draws its lines. */
function Curve({
  x1,
  y1,
  x2,
  y2,
  c,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  c: string;
}) {
  const mx = (x1 + x2) / 2;
  const d = `M${String(x1)} ${String(y1)} C${String(mx)} ${String(y1)} ${String(mx)} ${String(y2)} ${String(x2)} ${String(y2)}`;
  return <path d={d} fill="none" stroke={line(c)} strokeWidth="2" />;
}

// Colours only: the shapes say it, as the map's own boxes and lines.
function PlanPicture() {
  const kids: [number, string, number][] = [
    [20, "blue", 64],
    [46, "green", 52],
    [72, "purple", 58],
  ];
  return (
    <svg viewBox="0 0 200 92" aria-hidden="true">
      {kids.map(([y, c]) => (
        <Curve key={c} x1={78} y1={46} x2={118} y2={y} c={c} />
      ))}
      <rect x="14" y="34" width="64" height="24" rx="12" className="new-tab-root" />
      {kids.map(([y, c, w]) => (
        <rect key={c} x="118" y={y - 9} width={w} height="18" rx="9" fill={line(c)} />
      ))}
    </svg>
  );
}

function DeepPicture() {
  return (
    <svg viewBox="0 0 200 92" aria-hidden="true">
      <Curve x1={52} y1={46} x2={74} y2={46} c="green" />
      <rect x="10" y="36" width="42" height="20" rx="10" className="new-tab-root" />
      <rect
        x="74"
        y="36"
        width="48"
        height="20"
        rx="10"
        fill={line("green")}
        className="new-tab-picked"
      />
      <rect x="132" y="12" width="60" height="68" rx="8" className="new-tab-chat" />
      <rect x="140" y="22" width="40" height="7" rx="3.5" className="new-tab-said" />
      <rect x="146" y="35" width="38" height="7" rx="3.5" fill={line("green")} opacity=".4" />
      <rect x="140" y="48" width="44" height="7" rx="3.5" className="new-tab-said" />
      <rect x="140" y="64" width="44" height="9" rx="4.5" className="new-tab-input" />
    </svg>
  );
}

function ExecutePicture() {
  return (
    <svg viewBox="0 0 200 92" aria-hidden="true">
      <rect
        x="22"
        y="20"
        width="96"
        height="24"
        rx="12"
        className="new-tab-task"
        stroke={line("blue")}
      />
      <rect x="22" y="52" width="96" height="24" rx="12" className="new-tab-task done" />
      <rect x="34" y="29" width="60" height="6" rx="3" className="new-tab-said" />
      <rect x="34" y="61" width="52" height="6" rx="3" className="new-tab-said" />
      <path d="M100 64l3 3 6-6" fill="none" className="new-tab-check" strokeWidth="2" />
      <rect x="128" y="22" width="56" height="20" rx="6" className="new-tab-root" />
      <rect x="140" y="29.5" width="32" height="5" rx="2.5" className="new-tab-on-root" />
    </svg>
  );
}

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

const STEPS: { title: string; text: string; picture: ReactNode; apps?: boolean }[] = [
  { title: "Plan", text: "Say what's on your mind. Your agent maps it.", picture: <PlanPicture /> },
  {
    title: "Deep dive with your agent",
    text: "Every box is its own chat, with the whole map behind it.",
    picture: <DeepPicture />,
  },
  {
    title: "Execute",
    text: "Tasks run where the work lives.",
    picture: <ExecutePicture />,
    apps: true,
  },
];

export function NewTabSteps() {
  return (
    <ol className="new-tab-steps">
      {STEPS.map((s, i) => (
        <li key={s.title} className="new-tab-step">
          <div className="new-tab-picture">{s.picture}</div>
          <h2>
            <span className="new-tab-n">{i + 1}</span>
            {s.title}
          </h2>
          <p>{s.text}</p>
          {s.apps ? (
            <ul className="new-tab-apps" aria-label="Apps">
              {APPS.map((a) => (
                <li key={a.name}>
                  {a.icon}
                  {a.name}
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
