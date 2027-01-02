/**
 * Anur's colours for Mermaid's diagrams, from brand/tokens.css, so a diagram looks like the
 * page it's on and a Mermaid upgrade that restyles its own themes doesn't restyle ours.
 * They fill Mermaid's `base` theme, the one it makes for this.
 */

/** A token's colour now, in the theme showing: Mermaid reads plain colours, not light-dark(). */
function tokenReader(): (token: string) => string {
  const probe = document.createElement("span");
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  return (token) => {
    if (!ctx) return "";
    probe.style.color = `var(--${token})`;
    document.documentElement.append(probe);
    // Painted and read back: a token made with color-mix() computes to oklab(), which Mermaid can't read.
    ctx.fillStyle = getComputedStyle(probe).color;
    probe.remove();
    ctx.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  };
}

/** The map's box colours, in the order a diagram with many colours (a pie, a mindmap) takes them. */
const TINTS = ["blue", "orange", "green", "purple", "yellow", "red", "brown", "gray"];

const numbered = (name: string, count: number, colour: (i: number) => string) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`${name}${String(i)}`, colour(i)]));

/** Mermaid's theme variables in Anur's colours, for the theme showing now. */
export function mermaidColours(dark: boolean): Record<string, string | boolean | string[]> {
  const t = tokenReader();
  const [sheet, hover, pressed, rule] = [t("sheet"), t("hover"), t("pressed"), t("rule")];
  const [ink, ink2, slate, pencil] = [t("ink"), t("ink2"), t("slate"), t("pencil")];
  const fills = TINTS.map((c) => t(`tint-${c}`));
  const lines = TINTS.map((c) => t(`tint-${c}-line`));
  const at = (list: readonly string[]) => (i: number) => list[i % list.length] ?? hover;
  return {
    darkMode: dark,
    background: sheet,
    primaryColor: hover,
    primaryTextColor: ink,
    primaryBorderColor: pencil,
    secondaryColor: pressed,
    secondaryTextColor: ink,
    secondaryBorderColor: pencil,
    tertiaryColor: sheet,
    tertiaryTextColor: ink,
    tertiaryBorderColor: rule,
    lineColor: slate,
    textColor: ink2,
    titleColor: ink,
    edgeLabelBackground: sheet,
    // A data model's rows, and the circle on its lines.
    rowOdd: sheet,
    rowEven: hover,
    erMarkerFill: sheet,
    noteBkgColor: t("amber-wash"),
    noteTextColor: ink,
    noteBorderColor: t("amber"),
    errorBkgColor: t("red-wash"),
    errorTextColor: t("red"),
    // A Gantt's bars, filled so they stand out from their rows.
    sectionBkgColor: hover,
    altSectionBkgColor: sheet,
    sectionBkgColor2: hover,
    gridColor: rule,
    taskBkgColor: slate,
    taskBorderColor: slate,
    taskTextColor: sheet,
    taskTextOutsideColor: ink2,
    taskTextDarkColor: ink,
    activeTaskBkgColor: t("blue-wash"),
    activeTaskBorderColor: t("blue"),
    doneTaskBkgColor: t("green-wash"),
    doneTaskBorderColor: t("green"),
    critBkgColor: t("red-wash"),
    critBorderColor: t("red"),
    critTextColor: ink,
    todayLineColor: t("red"),
    // Diagrams with a colour for each thing in them.
    scaleLabelColor: ink,
    seriesTextColor: ink,
    pieStrokeColor: sheet,
    pieOuterStrokeColor: sheet,
    seriesColorArray: fills,
    plotColorArray: lines,
    ...numbered("cScale", 12, at(fills)),
    ...numbered("cScaleInv", 12, at(lines)),
    ...numbered("cScaleLabel", 12, () => ink),
    ...numbered("git", 8, at(lines)),
    // On the stronger shades, dark words read in both themes.
    ...numbered("gitBranchLabel", 8, () => (dark ? sheet : ink)),
  };
}
