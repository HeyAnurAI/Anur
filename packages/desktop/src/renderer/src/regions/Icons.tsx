/** Line icons drawn at 16px with the current text colour. */
type IconProps = { label?: string };

function Svg({ label, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className="icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {children}
    </svg>
  );
}

export const FolderIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M1.75 4.25a1 1 0 0 1 1-1h3.1l1.4 1.5h5.99a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z" />
  </Svg>
);

export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="7" cy="7" r="4.25" />
    <path d="m10.25 10.25 3.5 3.5" />
  </Svg>
);

export const PluginsIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.25" y="2.25" width="4.5" height="4.5" rx="1" />
    <rect x="9.25" y="2.25" width="4.5" height="4.5" rx="1" />
    <rect x="2.25" y="9.25" width="4.5" height="4.5" rx="1" />
    <path d="M11.5 9.25v4.5M9.25 11.5h4.5" />
  </Svg>
);

/** Repos as boxes, one holding more: the system map (group 20). */
export const SystemIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="1.75" y="2.25" width="5" height="4" rx="1" />
    <rect x="9.25" y="2.25" width="5" height="4" rx="1" />
    <rect x="1.75" y="9.25" width="12.5" height="4.5" rx="1" />
    <path d="M4.5 11.5h2M9.5 11.5h2" />
  </Svg>
);

/** A bug, for reporting one (Lucide's, drawn on 24 and scaled to 16). */
export const BugIcon = (p: IconProps) => (
  <Svg {...p}>
    <g transform="scale(0.6667)" strokeWidth="2.1">
      <path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 1 1 6 0v1" />
      <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6M12 20v-9" />
      <path d="M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2M3 21c0-2.1 1.7-3.9 3.8-4" />
      <path d="M20.97 5c0 2.1-1.6 3.8-3.5 4M22 13h-4M17.2 17c2.1.1 3.8 1.9 3.8 4" />
    </g>
  </Svg>
);

/** A gear, as settings look everywhere (Lucide's, drawn on 24 and scaled to 16). */
export const SettingsIcon = (p: IconProps) => (
  <Svg {...p}>
    <g transform="scale(0.6667)" strokeWidth="2.1">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </g>
  </Svg>
);

export const BackIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M13 8H3.5M7 4.5 3.5 8 7 11.5" />
  </Svg>
);

export const ForwardIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 8h9.5M9 4.5 12.5 8 9 11.5" />
  </Svg>
);

/** A circling arrow, as a browser's reload (Lucide's rotate-cw, drawn on 24 and scaled to 16). */
export const ReloadIcon = (p: IconProps) => (
  <Svg {...p}>
    <g transform="scale(0.6667)" strokeWidth="2.1">
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
    </g>
  </Svg>
);

export const LinkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.75 9.25a2.5 2.5 0 0 0 3.54 0l2.12-2.12a2.5 2.5 0 0 0-3.54-3.54l-.7.7M9.25 6.75a2.5 2.5 0 0 0-3.54 0L3.59 8.87a2.5 2.5 0 0 0 3.54 3.54l.7-.7" />
  </Svg>
);

export const MoreIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="3.5" cy="8" r=".6" fill="currentColor" />
    <circle cx="8" cy="8" r=".6" fill="currentColor" />
    <circle cx="12.5" cy="8" r=".6" fill="currentColor" />
  </Svg>
);

export const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 3v10M3 8h10" />
  </Svg>
);

export const ChevronDownIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m4 6.25 4 4 4-4" />
  </Svg>
);

export const SidebarRightIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.5" />
    <path d="M10 2.75v10.5" />
  </Svg>
);

/** A close or dismiss cross, drawn so it sits in the middle of its button. */
export const CloseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.75 4.75l6.5 6.5M11.25 4.75l-6.5 6.5" />
  </Svg>
);

/** Undo: an arrow turning back. */
export const UndoIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 3.5L2.75 6.25 5.5 9M2.75 6.25h6.5a3.75 3.75 0 010 7.5H6.5" />
  </Svg>
);

/** Redo: the same arrow, turning forward. */
export const RedoIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10.5 3.5l2.75 2.75L10.5 9M13.25 6.25h-6.5a3.75 3.75 0 000 7.5H9.5" />
  </Svg>
);

/** Collapse all: two chevrons folding toward the middle. */
export const CollapseAllIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 2.75l3 3 3-3M5 13.25l3-3 3 3" />
  </Svg>
);

export const DocIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 1.75h5.25L12.5 5v9.25H4z" />
    <path d="M9 1.75V5h3.5" />
  </Svg>
);

/** A website: a web tab's mark. */
export const GlobeIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="6.25" />
    <path d="M1.75 8h12.5" />
    <path d="M8 1.75c-1.7 1.7-2.5 3.8-2.5 6.25S6.3 12.55 8 14.25c1.7-1.7 2.5-3.8 2.5-6.25S9.7 3.45 8 1.75z" />
  </Svg>
);

export const NewDocIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 1.75h5.25L12.5 5v9.25H4z" />
    <path d="M8.25 7.5v4M6.25 9.5h4" />
  </Svg>
);

export const NewFolderIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M1.75 4.25a1 1 0 0 1 1-1h3.1l1.4 1.5h5.99a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z" />
    <path d="M8 7.25v4M6 9.25h4" />
  </Svg>
);

export const SortIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 2.5v11M2.5 11.5l2 2 2-2M9.5 4h4.5M9.5 8h3.5M9.5 12h2" />
  </Svg>
);

/** Anur's small logo: 80 paper-white dots on a black disc, nearer ones bigger and brighter. */
const SPHERE: [x: number, y: number, r: number, o: number][] = (() => {
  const n = 80;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const [ry, rx] = [0.62, 0.45]; // the icon's resting turn, from brand/sphere-icon.swift
  return Array.from({ length: n }, (_, i) => {
    const inc = Math.acos(1 - (2 * (i + 0.5)) / n);
    const [x, y, z] = [
      Math.sin(inc) * Math.cos(golden * i),
      Math.sin(inc) * Math.sin(golden * i),
      Math.cos(inc),
    ];
    const x1 = x * Math.cos(ry) - z * Math.sin(ry);
    const z1 = x * Math.sin(ry) + z * Math.cos(ry);
    const y2 = y * Math.cos(rx) - z1 * Math.sin(rx);
    const d = (y * Math.sin(rx) + z1 * Math.cos(rx) + 1) / 2;
    return [8 + x1 * 6.6, 8 - y2 * 6.6, 0.22 + d * 0.41, 0.45 + d * 0.55] as [
      number,
      number,
      number,
      number,
    ];
  }).sort((a, b) => a[3] - b[3]);
})();

export const AnurIcon = (p: IconProps) => (
  <Svg {...p}>
    {/* Its own colours, as in Anur Connect's menu bar: the disc stays black in either theme. */}
    <circle cx={8} cy={8} r={7.5} fill="var(--logo-disc)" stroke="none" />
    {SPHERE.map(([x, y, r, o], i) => (
      <circle key={i} cx={x} cy={y} r={r} fill="var(--logo-dot)" fillOpacity={o} stroke="none" />
    ))}
  </Svg>
);

export const TrashIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.75 4.25h10.5M6.25 4.25V2.75h3.5v1.5M4 4.25l.6 8.6a1 1 0 0 0 1 .9h4.8a1 1 0 0 0 1-.9l.6-8.6M6.75 7v4M9.25 7v4" />
  </Svg>
);

/** Private: a shut padlock. */
export const LockIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 7V5.25a3.5 3.5 0 0 1 7 0V7M3.75 7h8.5c.41 0 .75.34.75.75v5.5c0 .41-.34.75-.75.75h-8.5a.75.75 0 0 1-.75-.75v-5.5c0-.41.34-.75.75-.75Z" />
  </Svg>
);

/** Shared: an open padlock. */
export const UnlockIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 7V5.25a3.5 3.5 0 0 1 6.8-1.2M3.75 7h8.5c.41 0 .75.34.75.75v5.5c0 .41-.34.75-.75.75h-8.5a.75.75 0 0 1-.75-.75v-5.5c0-.41.34-.75.75-.75Z" />
  </Svg>
);

/** Show: an eye (Tabler's eye, drawn on a 24 grid). */
export const EyeIcon = (p: IconProps) => (
  <Svg {...p}>
    <g transform="scale(0.6667)" strokeWidth="2.1">
      <path d="M10 12a2 2 0 1 0 4 0a2 2 0 0 0-4 0" />
      <path d="M21 12c-2.4 4-5.4 6-9 6s-6.6-2-9-6c2.4-4 5.4-6 9-6s6.6 2 9 6" />
    </g>
  </Svg>
);

/** Style: a painter's palette (Tabler's palette, drawn on a 24 grid). */
export const StyleIcon = (p: IconProps) => (
  <Svg {...p}>
    <g transform="scale(0.6667)" strokeWidth="2.1">
      <path d="M12 21a9 9 0 0 1 0-18c4.97 0 9 3.582 9 8c0 1.06-.474 2.078-1.318 2.828c-.844.75-1.989 1.172-3.182 1.172h-2.5a2 2 0 0 0-1 3.75a1.3 1.3 0 0 1-1 2.25" />
      <path d="M7.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0M15.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0" />
    </g>
  </Svg>
);

/** View: a funnel, for what the map is filtered to (Tabler's filter, drawn on a 24 grid). */
export const ViewIcon = (p: IconProps) => (
  <Svg {...p}>
    <g transform="scale(0.6667)" strokeWidth="2.1">
      <path d="M4 4h16v2.172a2 2 0 0 1-.586 1.414L15 12v7l-6 2v-8.5L4.52 7.572A2 2 0 0 1 4 6.227z" />
    </g>
  </Svg>
);

/** A map: a box with lines down to two more (Tabler's sitemap, drawn on a 24 grid). */
export const MapViewIcon = (p: IconProps) => (
  <Svg {...p}>
    <g transform="scale(0.6667)" strokeWidth="2.1">
      <path d="M3 17a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM15 17a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2zM9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2z" />
      <path d="M6 15v-1a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1M12 9v3" />
    </g>
  </Svg>
);

/** A page of text, its corner folded (Tabler's file-text, drawn on a 24 grid). */
export const PageViewIcon = (p: IconProps) => (
  <Svg {...p}>
    <g transform="scale(0.6667)" strokeWidth="2.1">
      <path d="M14 3v4a1 1 0 0 0 1 1h4" />
      <path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z" />
      <path d="M9 9h1M9 13h6M9 17h6" />
    </g>
  </Svg>
);

/** Chats in the space: two speech bubbles. */
export const ChatsIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 3.25h7.5a.75.75 0 0 1 .75.75v4.5a.75.75 0 0 1-.75.75H6L3.75 11V9.25H2.5a.75.75 0 0 1-.75-.75V4a.75.75 0 0 1 .75-.75Z" />
    <path d="M10.75 5.75h2.75a.75.75 0 0 1 .75.75v4.25a.75.75 0 0 1-.75.75h-.75V13.5l-2.25-2H8a.75.75 0 0 1-.75-.75v-.5" />
  </Svg>
);

/** My tasks: a ticked box. */
export const TasksIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2.5" />
    <path d="m5.25 8 1.9 1.9 3.6-3.8" />
  </Svg>
);

/** Decisions: a pair of scales, as the Decision template's chip draws it. */
export const DecisionsIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 2.5v11M5 13.5h6M3 4.75h10" />
    <path d="m3 4.75-1.5 4a1.75 1.75 0 0 0 3 0zM13 4.75l-1.5 4a1.75 1.75 0 0 0 3 0z" />
  </Svg>
);

/** GitHub's mark (Simple Icons), filled, scaled from 24 to 16. */
export const GitHubIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      transform="scale(0.6667)"
      fill="currentColor"
      stroke="none"
      d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"
    />
  </Svg>
);
