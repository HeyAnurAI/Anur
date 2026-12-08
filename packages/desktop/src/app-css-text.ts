import { readFileSync } from "node:fs";
import path from "node:path";

/** All of the app's own styles as one text, in load order: app.css with its area files in place, for tests. */
export function appCssText(): string {
  const dir = path.join(import.meta.dirname, "renderer/src");
  return readFileSync(path.join(dir, "app.css"), "utf8").replace(
    /^@import "(\.\/styles\/[\w-]+\.css)";$/gm,
    (_, file: string) => readFileSync(path.join(dir, file), "utf8"),
  );
}
