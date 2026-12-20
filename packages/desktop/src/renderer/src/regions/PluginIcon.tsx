import { serviceByKey } from "../icons/services/index.tsx";

/** A plugin's own name for the service whose logo it shows, where they differ. */
const SERVICE: Record<string, string> = { git: "github" };

/** A brand colour too dark to read on a dark sheet, such as GitHub's: drawn in ink instead. */
function tooDark(hex: string): boolean {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0) < 60;
}

/** Glyphs for plugins with no service logo. */
const ICONS: Record<string, { hue: string; glyph: React.ReactNode }> = {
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

/**
 * A plugin's icon on its card in Settings (Mock - Plugin Cards), on a tinted tile:
 * the real logo of the service it connects (the map's marks), else a glyph from Anur's set.
 */
export function PluginIcon({ name, large }: { name: string; large?: boolean }) {
  const mark = serviceByKey(SERVICE[name] ?? name)?.mark;
  if (mark) {
    const hue = tooDark(mark.hex) ? "var(--ink)" : `#${mark.hex}`;
    return (
      <span
        className={large ? "plugin-icon large" : "plugin-icon"}
        style={{ "--hue": hue } as React.CSSProperties}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d={mark.path} />
        </svg>
      </span>
    );
  }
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

/** Beside a plugin Anur made and signs (kind "standard"): it's verified, as people know the blue tick. */
export function VerifiedTick() {
  return (
    <svg className="plugin-verified" viewBox="0 0 24 24" role="img" aria-label="Verified by Anur">
      <title>Verified by Anur</title>
      <polygon
        points="12,1 15.52,3.5 19.78,4.22 20.5,8.48 23,12 20.5,15.52 19.78,19.78 15.52,20.5 12,23 8.48,20.5 4.22,19.78 3.5,15.52 1,12 3.5,8.48 4.22,4.22 8.48,3.5"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="m7.6 12.3 3 3 5.8-6.1"
        fill="none"
        stroke="var(--sheet)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
