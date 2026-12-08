/**
 * The LongMemEval run answers its agent's tools through the app's own thread
 * (evals/longmemeval/app-thread.ts), so the benchmark measures Anur as it ships.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildSectionTree } from "@anur/core";
import { threadFor } from "../../../../../evals/longmemeval/app-thread.ts";
import { ASK_SECTION, DOC_FILE, docOf } from "../../../../../evals/longmemeval/data.ts";
import { tempDir } from "../../../../../evals/temp.ts";
import type { AnurSocket, ToolAnswer, ToolHandler } from "./anur-socket.ts";
import { readSections } from "./read-section.ts";
import { searchSections, sectionHitsText } from "../folder/section-search.ts";
import type { Threads } from "./threads.ts";

const { doc } = docOf({
  question_id: "q1",
  question_type: "single-session-user",
  question: "What degree did I graduate with?",
  answer: "Business Administration",
  question_date: "2023/05/30 (Tue) 23:40",
  haystack_session_ids: ["a", "b"],
  haystack_dates: ["2023/05/20 (Sat) 02:21", "2023/05/21 (Sun) 10:00"],
  haystack_sessions: [
    [{ role: "user", content: "Help with a riddle." }],
    [{ role: "user", content: "I graduated in Business Administration." }],
  ],
  answer_session_ids: ["b"],
});

let open: Threads | null = null;
afterEach(async () => {
  await open?.close();
  open = null;
});

describe("the LongMemEval run's tools", () => {
  it("are answered by the app's own thread, as Anur answers them", async () => {
    const folder = await tempDir("anur-lme-test-");
    await writeFile(path.join(folder, DOC_FILE), doc);
    const tree = buildSectionTree(doc, { fileName: DOC_FILE });
    const index = tree.sections.findIndex((s) => s.path.at(-1) === ASK_SECTION);
    // Each token its own handler: Anur also opens a spare session ahead, with a token of its own.
    const handlers = new Map<string, ToolHandler>();
    const socket = {
      path: path.join(folder, "s"),
      issue: (h: ToolHandler) => {
        const token = `token-${String(handlers.size)}`;
        handlers.set(token, h);
        return token;
      },
      revoke: () => undefined,
    } as unknown as AnurSocket;
    const heard: string[] = [];
    const made = await threadFor(folder, doc, tree, index, null, socket, (tool) => {
      heard.push(tool);
      return Promise.resolve();
    });
    open = made.threads;
    const call = (tool: string, args: unknown): Promise<ToolAnswer> => {
      const handler = handlers.get(made.token);
      if (!handler) throw new Error("no tools issued for the thread");
      return handler(tool, args);
    };

    const words = "Business Administration";
    const search = await call("anur_search_sections", { words });
    const found = await searchSections({ path: folder, docs: [DOC_FILE], offloaded: [] }, words);
    expect(search).toEqual({ text: sectionHitsText(words, found, []) });

    // The later chat, the last section, is the one that says it.
    const heading = tree.sections.at(-1)?.path.at(-1) ?? "";
    const read = await call("anur_read_section", { section: heading });
    expect("text" in read && read.text).toContain("Business Administration");
    expect(read).toEqual(
      readSections(await readFile(path.join(folder, DOC_FILE), "utf8"), DOC_FILE, [heading], true),
    );

    // The app's outline, with each heading's ID: not one the eval drew itself.
    const outline = await call("anur_outline", {});
    expect("text" in outline && outline.text).toMatch(/- Questions \[[^\]]+\]/);
    expect(heard).toEqual(["anur_search_sections", "anur_read_section", "anur_outline"]);
  });
});
