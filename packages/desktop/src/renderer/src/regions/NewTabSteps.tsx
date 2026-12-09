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
