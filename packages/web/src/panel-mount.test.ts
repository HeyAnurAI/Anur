import { describe, expect, it } from "vitest";
import app from "./App.tsx?raw";

/**
 * The chat beside the map is drawn once, as the Mac's side panel is: docked,
 * floating or closed changes only its frame. Two copies swap on opening, and
 * the new one forgets the chat a /deeper, /plan, Execute or Check just opened.
 */
describe("the chat beside the map", () => {
  it("is one panel, whatever shows it", () => {
    expect(app.match(/<Panel\b/g)).toHaveLength(1);
  });
});
