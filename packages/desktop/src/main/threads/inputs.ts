import path from "node:path";
import { captureCall, type Captured } from "@anur/core";

export { outputText, readsOnly, type Captured } from "@anur/core";

const inside = (dir: string, file: string) => {
  const rel = path.relative(dir, file);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
};

/**
 * A finished tool call as the Mac keeps it (core's captureCall): reads of the
 * thread's own doc, working copy or files it wrote are its own work.
 */
export function classify(call: {
  name: string | null;
  input: unknown;
  output: unknown;
  /** The opened folder. */
  folder: string;
  /** Where this thread's working copies live. */
  copies: string;
  /** The thread's own doc, relative to the folder. */
  doc: string;
  /** Files this thread wrote: reading its own work back brings nothing in. */
  made?: ReadonlySet<string>;
}): Captured | null {
  return captureCall(call, (given) => {
    const file = path.resolve(call.folder, given);
    if (inside(call.copies, file) || file === call.copies || call.made?.has(file))
      return { kind: "own" };
    if (!inside(call.folder, file)) return { kind: "outside", file };
    const rel = path.relative(call.folder, file).split(path.sep).join("/");
    return rel === call.doc ? { kind: "own" } : { kind: "folder", rel };
  });
}
