/**
 * While a space opens, a map draws itself in its place: the space's name, lines growing to
 * pills still to come, and what's happening under it (Harshit, 2026-12-16). An empty name
 * is the web working out which space to open, before Connect answers.
 */
export function SpaceOpening({ name, onMap }: { name: string; onMap: boolean }) {
  const label = name ? `Opening ${name}…` : "Loading…";
  const drawing = (
    <div className="space-opening" role="status" aria-label={label}>
      <div className="space-opening-map" aria-hidden="true">
        <span className="space-opening-root">{name || "Anur"}</span>
        <svg className="space-opening-lines" viewBox="0 0 96 120" width="96" height="120">
          {[20, 60, 100].map((y, i) => (
            <path
              key={y}
              d={`M0 60 C48 60 48 ${String(y)} 96 ${String(y)}`}
              style={{ animationDelay: `${String(i * 0.18)}s` }}
            />
          ))}
        </svg>
        <span className="space-opening-pills">
          {[0, 1, 2].map((i) => (
            <i key={i} style={{ animationDelay: `${String(0.35 + i * 0.18)}s` }} />
          ))}
        </span>
      </div>
      <p>{label}</p>
    </div>
  );
  // Map first, the space opens on the map's canvas, so no page shows before it.
  return onMap ? (
    <div className="map blank-map">{drawing}</div>
  ) : (
    <div className="page-empty">{drawing}</div>
  );
}
