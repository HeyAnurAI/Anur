/** A plugin's icon on its card in Settings (Mock - Plugin Cards): a glyph on a tinted tile. */
const ICONS: Record<string, { hue: string; glyph: React.ReactNode }> = {
  git: {
    hue: "#b7791f",
    glyph: (
      <>
        <circle cx="6" cy="4.5" r="1.8" />
        <circle cx="6" cy="15.5" r="1.8" />
        <circle cx="14" cy="8" r="1.8" />
        <path d="M6 6.3v7.4M14 9.8c0 3-4 2.6-7.2 4.6" />
      </>
    ),
  },
  linear: {
    hue: "#6a43c4",
    glyph: (
      <>
        <rect x="3" y="3" width="14" height="14" rx="3.5" />
        <path d="m7 10 2 2 4-4.5" />
      </>
    ),
  },
  video: {
    hue: "#c2416b",
    glyph: (
      <>
        <rect x="2.5" y="4.5" width="15" height="11" rx="2.5" />
        <path d="M8.5 7.6v4.8l4-2.4z" fill="currentColor" />
      </>
    ),
  },
  meetings: {
    hue: "#1d7f88",
    glyph: (
      <>
        <rect x="7" y="2.5" width="6" height="9" rx="3" />
        <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" />
      </>
    ),
  },
  calendar: {
    hue: "#2a5bd7",
    glyph: (
      <>
        <rect x="3" y="4" width="14" height="13" rx="2.5" />
        <path d="M3 8h14M7 2.5v3M13 2.5v3" />
      </>
    ),
  },
};

const PLAIN = {
  hue: "#676763",
  glyph: (
    <>
      <rect x="3" y="3" width="14" height="14" rx="3" />
      <path d="M8 3v14" />
    </>
  ),
};

export function PluginIcon({ name, large }: { name: string; large?: boolean }) {
  const { hue, glyph } = ICONS[name] ?? PLAIN;
  return (
    <span
      className={large ? "plugin-icon large" : "plugin-icon"}
      style={{ "--hue": hue } as React.CSSProperties}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {glyph}
      </svg>
    </span>
  );
}
