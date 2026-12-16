// Renders the sphere as a small SVG mark, for 16–24px: the icon's 200 dots, drawn
// bigger so they stay crisp. Same sphere and turn as sphere-icon.swift.
// mark: no tile, ink on light and paper white in dark mode.
// tile: paper white on the app icon's black rounded square.
// disc: the small logo, 80 paper-white dots on a black disc, the same in both themes
//   (brand/mark-small.svg and the browser tab's brand/favicon.svg), as the app's Ask
//   button and Anur Connect's menu bar draw it.
//
//   node brand/sphere-mark.mjs out.svg [dots=200] [dot scale=2] [mark|tile]
//   node brand/sphere-mark.mjs out.svg disc
import { writeFileSync } from "node:fs";

export function sphereMark(n = 200, boost = 2, tile = false) {
  // A mark fills the square; on the tile the sphere is the app icon's size.
  const [size, c, r] = [64, 32, tile ? 64 / 2.7 : 64 * 0.46];
  const [ry, rx] = [0.62, 0.45];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const unit = (Math.sqrt(520 / n) * boost * (size / 198) * (r / (64 * 0.46))) / 2;
  const f = (v) => +v.toFixed(2);
  const dots = Array.from({ length: n }, (_, i) => {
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
    return {
      d,
      s: `<circle cx="${f(c + x1 * r)}" cy="${f(c - y2 * r)}" r="${f((0.9 + d * 2.1) * unit)}" fill-opacity="${f(0.4 + d * 0.6)}"/>`,
    };
  }).sort((a, b) => a.d - b.d);
  const body = dots.map((p) => p.s).join("");
  if (tile)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><radialGradient id="g"><stop offset="0" stop-color="#f8f6f1" stop-opacity=".3"/><stop offset=".55" stop-color="#f8f6f1" stop-opacity=".12"/><stop offset="1" stop-color="#f8f6f1" stop-opacity="0"/></radialGradient></defs><rect width="64" height="64" rx="16"/><circle cx="32" cy="32" r="${f(r)}" fill="url(#g)"/><g fill="#f8f6f1">${body}</g></svg>\n`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>circle{fill:#1f1b14}@media (prefers-color-scheme:dark){circle{fill:#f8f6f1}}</style>${body}</svg>\n`;
}

const onDisc = (o) =>
  "#" +
  [0xf8, 0xf6, 0xf1]
    .map((c) =>
      Math.round(c * o)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

/** The small logo: 80 paper-white dots on a black disc, in a 16 box scaled to 64. */
export function sphereDisc(n = 80) {
  const [ry, rx] = [0.62, 0.45];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const f = (v) => +(v * 4).toFixed(2);
  const dots = Array.from({ length: n }, (_, i) => {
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
    // The same numbers as AnurIcon in the app and mark() in Anur Connect.
    return {
      d,
      // Paper white faded into the black disc, as a solid colour: some renderers
      // (macOS's, for the .ico) drop fill-opacity.
      s: `<circle cx="${f(8 + x1 * 6.6)}" cy="${f(8 - y2 * 6.6)}" r="${f(0.22 + d * 0.41)}" fill="${onDisc(0.45 + d * 0.55)}"/>`,
    };
  }).sort((a, b) => a.d - b.d);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30"/>${dots.map((p) => p.s).join("")}</svg>\n`;
}

const [out, n, boost, kind] = process.argv.slice(2);
if (out)
  writeFileSync(
    out,
    n === "disc"
      ? sphereDisc()
      : sphereMark(n ? Number(n) : undefined, boost ? Number(boost) : undefined, kind === "tile"),
  );
