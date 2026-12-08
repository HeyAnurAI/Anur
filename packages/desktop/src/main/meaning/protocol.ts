import type { MeaningHit } from "@anur/core";
import type { MeaningFiles } from "./embedder.ts";

/** Main to the meaning process: where things are once, then folders and searches. */
export type ToMeaning =
  | { type: "start"; files: MeaningFiles; store: string }
  | { type: "folder"; folder: string; docs: string[] }
  | { type: "search"; id: number; folder: string; query: string; skip: string[]; max: number };

/** A search's hits, or null when the model isn't ready. */
export type FromMeaning = { type: "found"; id: number; hits: MeaningHit[] | null };
