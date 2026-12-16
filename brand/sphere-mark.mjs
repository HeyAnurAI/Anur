// Renders the sphere as a small SVG mark, for 16–24px: fewer, bigger dots than the
// 400-dot icon so it stays crisp. Ink on light, paper white in dark mode.
// Same sphere and turn as sphere-icon.swift.
//
//   node brand/sphere-mark.mjs brand/mark-small.svg [dots=160] [dot scale=2.2]
import { writeFileSync } from "node:fs";

export function sphereMark(n = 160, boost = 2.2) {
  const [size, c, r] = [64, 32, 64 * 0.46]; // fills the square: no tile around it
  const [ry, rx] = [0.62, 0.45];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const unit = (Math.sqrt(520 / n) * boost * (size / 198)) / 2;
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
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>circle{fill:#1f1b14}@media (prefers-color-scheme:dark){circle{fill:#f8f6f1}}</style>${dots.map((p) => p.s).join("")}</svg>\n`;
}

const [out, n, boost] = process.argv.slice(2);
if (out)
  writeFileSync(out, sphereMark(n ? Number(n) : undefined, boost ? Number(boost) : undefined));
