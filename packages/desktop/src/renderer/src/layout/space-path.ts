/**
 * A space's folder as its row on Open a space shows it: the home folder as ~,
 * and only the last two folders when the path is longer, so the name stays what you read.
 */
export function shortSpacePath(p: string): string {
  const sep = p.includes("\\") && !p.includes("/") ? "\\" : "/";
  const homed = p.replace(/^\/Users\/[^/]+/, "~").replace(/^[A-Za-z]:\\Users\\[^\\]+/, "~");
  const parts = homed.split(sep).filter((x) => x !== "");
  if (parts.length <= 3) return homed;
  return ["…", ...parts.slice(-2)].join(sep);
}
