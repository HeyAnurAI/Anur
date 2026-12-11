import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

/**
 * A table as a person uses it, in a real browser: typing in a cell that stays
 * drawn, moving on with Tab, dragging a row by its grip, and the bar over a
 * selection. Real presses and drags, since the cell's editor is made by one.
 */
const DOC = `Intro with words to format.

| Stage | Who | Share |
| --- | --- | ---: |
| Internal | Tally **team** | 1% |
| Beta | [Docs](https://example.com) | 10% |
| Public | Everyone | 100% |

After.
`;

let view: EditorView;
const rows = () =>
  view.state.doc
    .toString()
    .split("\n")
    .filter((l) => l.startsWith("|"));
const cell = (row: number, col: number) => {
  const el = view.dom.querySelector<HTMLElement>(
    `[data-row="${String(row)}"][data-col="${String(col)}"]`,
  );
  if (!el) throw new Error(`no cell ${String(row)},${String(col)}`);
  return el;
};
const settle = () => new Promise((r) => setTimeout(r, 120));

beforeAll(async () => {
  (window as unknown as { anur: unknown }).anur = {
    call: () => new Promise(() => undefined),
    on: () => () => undefined,
  };
  const { livePreview } = await import("../live-preview/live-preview.ts");
  const { livePreviewTheme } = await import("../live-preview/style.ts");
  const { markdownSupport } = await import("../sections.ts");
  const { pageTheme } = await import("../theme.ts");
  const { pagePath } = await import("../bases/base-widget.ts");
  const { formatBar } = await import("../format-bar.ts");
  const { tableWidths } = await import("./table-widths.ts");
  const parent = document.createElement("div");
  parent.style.cssText = "width: 700px; margin: 60px 40px";
  document.body.append(parent);
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc: DOC,
      extensions: [
        EditorView.lineWrapping,
        pageTheme,
        markdownSupport(),
        livePreview,
        livePreviewTheme,
        formatBar,
        tableWidths,
        pagePath.of("doc.md"),
      ],
    }),
  });
});

describe("a table on the page", () => {
  it("keeps a cell drawn, and the table its size, while the cell is typed in", async () => {
    const table = view.dom.querySelector(".cm-lp-table") as HTMLElement;
    const before = table.getBoundingClientRect();
    await userEvent.click(cell(1, 1));
    await settle();
    const editing = view.dom.querySelector<HTMLElement>(".cm-lp-editing");
    expect(editing).toBe(cell(1, 1));
    expect(editing?.innerText).not.toContain("*");
    expect(editing?.innerText).toContain("Tally team");
    const bold = [...(editing?.querySelectorAll("span") ?? [])].find(
      (s) => s.textContent === "team",
    );
    expect(Number(getComputedStyle(bold as Element).fontWeight)).toBeGreaterThanOrEqual(600);
    const during = table.getBoundingClientRect();
    expect(Math.abs(during.width - before.width)).toBeLessThan(1);
    expect(Math.abs(during.height - before.height)).toBeLessThan(1);
  });

  it("writes what is typed into the file's row, and Tab goes on to the next cell", async () => {
    await userEvent.keyboard("{End} now");
    expect(rows()[2]).toContain("now");
    await userEvent.keyboard("{Tab}5");
    await settle();
    expect(rows()[2]).toContain("1%5");
    expect(view.dom.querySelector(".cm-lp-editing")).toBe(cell(1, 2));
    await userEvent.keyboard("{Escape}");
    await settle();
    expect(view.dom.querySelector(".cm-lp-editing")).toBeNull();
  });

  it("moves a row dragged by its grip, each line as it was written", async () => {
    const was = rows();
    await userEvent.hover(cell(3, 0));
    await settle();
    const grip = view.dom.querySelector<HTMLElement>(".cm-lp-grip-row");
    expect(grip?.hidden).toBe(false);
    await userEvent.dragAndDrop(grip as HTMLElement, cell(1, 0), {
      targetPosition: { x: 10, y: 2 },
    });
    await settle();
    expect(rows()).toEqual([was[0], was[1], was[4], was[2], was[3]]);
    expect(view.dom.querySelectorAll(".cm-lp-picked")).toHaveLength(3);
  });

  it("has no grip on the header row, and no + buttons", () => {
    // The pointer over a header cell: sent to it straight, since the test's own
    // way of finding a cell doesn't find a header's.
    cell(0, 0).dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    expect(view.dom.querySelector<HTMLElement>(".cm-lp-grip-row")?.hidden).toBe(true);
    expect(view.dom.querySelector<HTMLElement>(".cm-lp-grip-col")?.hidden).toBe(false);
    expect(view.dom.querySelector(".cm-lp-add")).toBeNull();
  });
});

describe("a column's width", () => {
  const colWidths = () =>
    [0, 1, 2].map((c) => Math.round(cell(0, c).getBoundingClientRect().width));
  const resizer = () => view.dom.querySelector<HTMLElement>(".cm-lp-col-resize") as HTMLElement;

  it("is dragged wider by the column's right edge, the other columns staying as they were", async () => {
    const before = colWidths();
    const first = cell(1, 0);
    await userEvent.hover(first, {
      position: { x: first.getBoundingClientRect().width - 1, y: 6 },
    });
    await settle();
    expect(resizer().hidden).toBe(false);
    await userEvent.dragAndDrop(resizer(), cell(1, 1), { targetPosition: { x: 70, y: 6 } });
    await settle();
    const after = colWidths();
    expect((after[0] ?? 0) - (before[0] ?? 0)).toBeGreaterThan(40);
    expect(Math.abs((after[1] ?? 0) - (before[1] ?? 0))).toBeLessThanOrEqual(1);
    expect(Math.abs((after[2] ?? 0) - (before[2] ?? 0))).toBeLessThanOrEqual(1);
    expect(view.dom.querySelector(".cm-lp-table")?.classList.contains("cm-lp-sized")).toBe(true);
    const { widthsOf } = await import("./table-widths.ts");
    const { tableKey } = await import("@anur/core");
    const header = [0, 1, 2].map((c) => cell(0, c).innerText);
    expect(widthsOf(view.state, tableKey(header))?.[0]).toBe(after[0]);
    // The file has no widths in it.
    expect(view.state.doc.toString()).not.toMatch(/\d{2,}px|width/);
  });

  it("goes back to what the text gives it on a double-click of the edge", async () => {
    await userEvent.dblClick(resizer());
    await settle();
    expect(view.dom.querySelector(".cm-lp-table")?.classList.contains("cm-lp-sized")).toBe(false);
  });
});

describe("the bar over a selection", () => {
  it("makes the selected words bold from a click, and stays for the next", async () => {
    const from = DOC.indexOf("words");
    view.focus();
    view.dispatch({ selection: { anchor: from, head: from + 5 } });
    await settle();
    const bold = view.dom.querySelector<HTMLElement>('.cm-lp-format-bar [data-format="bold"]');
    expect(bold).not.toBeNull();
    await userEvent.click(bold as HTMLElement);
    await settle();
    expect(view.state.doc.line(1).text).toBe("Intro with **words** to format.");
    expect(bold?.getAttribute("aria-pressed")).toBe("true");
    expect(view.hasFocus).toBe(true);
  });

  it("stays under the pointer when a heading makes the line taller", async () => {
    const h2 = view.dom.querySelector<HTMLElement>('.cm-lp-format-bar [data-format="h2"]');
    const before = (h2 as HTMLElement).getBoundingClientRect();
    await userEvent.click(h2 as HTMLElement);
    await settle();
    expect(view.state.doc.line(1).text.startsWith("## ")).toBe(true);
    const after = (h2 as HTMLElement).getBoundingClientRect();
    expect(Math.abs(after.top - before.top)).toBeLessThan(1);
    expect(Math.abs(after.left - before.left)).toBeLessThan(1);
  });
});
