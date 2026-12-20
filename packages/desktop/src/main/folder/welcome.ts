import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ANUR_DIR } from "@anur/core";
import {
  WELCOME_DOC,
  WELCOME_DRAWING,
  welcomeScene,
  welcomeText,
} from "../../shared/welcome-doc.ts";
import { emptyDrawing, withScene } from "../drawings/drawing-file.ts";

/** Nothing in it yet but hidden files, and never opened in Anur: no `.anur/`. */
export async function isBrandNew(folder: string): Promise<boolean> {
  const names = await readdir(folder).catch(() => null);
  if (!names) return false;
  return !names.includes(ANUR_DIR) && names.every((n) => n.startsWith("."));
}

/** Writes the welcome doc and its drawing; never over a file already there. Returns the doc. */
export async function writeWelcome(folder: string): Promise<string> {
  const drawing = withScene(emptyDrawing(), WELCOME_DRAWING, welcomeScene());
  await writeFile(path.join(folder, WELCOME_DRAWING), drawing, { flag: "wx" });
  await writeFile(path.join(folder, WELCOME_DOC), welcomeText({ drawing: true }), { flag: "wx" });
  return WELCOME_DOC;
}
