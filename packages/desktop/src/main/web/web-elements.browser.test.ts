import { afterEach, describe, expect, it } from "vitest";
import {
  ELEMENTS_JS,
  focusAt,
  focusedFieldJs,
  pointAt,
  type AtPoint,
  settledJs,
  type FocusFound,
  type PageElement,
} from "./web-elements.ts";

// The scripts run in the page as Anur runs them, here in real Chromium with real layout.
const run = (code: string): unknown => (0, eval)(code);

afterEach(() => {
  document.body.innerHTML = "";
});

/**
 * Linear's comment box: a focusable box with a text cursor and its hint inside, which
 * swaps itself for the real editor once it has focus.
 */
function lazyCommentBox(): void {
  document.body.innerHTML = `
    <div id="box" tabindex="0" data-editor-placeholder style="cursor:text;width:300px;height:24px">
      <p data-empty-text="Leave a comment…"></p>
    </div>
    <button aria-label="Submit comment">Send</button>
    <div id="editor-home"></div>`;
  const box = document.getElementById("box");
  box?.addEventListener("focus", () => {
    setTimeout(() => {
      const editor = document.createElement("div");
      editor.contentEditable = "true";
      editor.setAttribute("aria-label", "Comment");
      editor.style.cssText = "width:300px;height:24px";
      box.replaceWith(editor);
      editor.focus();
    }, 50);
  });
}

describe("a page's elements, for an agent", () => {
  it("lists a box that becomes its editor on focus, named by its hint", () => {
    lazyCommentBox();
    const list = run(ELEMENTS_JS) as PageElement[];
    expect(list.map((e) => [e.role, e.name])).toEqual([
      ["textbox", "Leave a comment…"],
      ["button", "Submit comment"],
    ]);
  });

  it("leaves out a focusable box that isn't for typing", () => {
    document.body.innerHTML = `<div tabindex="0" style="width:50px;height:20px">Row</div>`;
    expect(run(ELEMENTS_JS) as PageElement[]).toEqual([]);
  });

  it("types into the editor that box hands its focus to", async () => {
    lazyCommentBox();
    run(ELEMENTS_JS);
    expect(await (run(focusAt(1, true)) as Promise<FocusFound>)).toBe("field");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Comment");
  });

  it("finds that a button takes no text, so nothing is typed into it", async () => {
    lazyCommentBox();
    run(ELEMENTS_JS);
    expect(await (run(focusAt(2, true)) as Promise<FocusFound>)).toBe("not-field");
    // A key may still go to a button.
    expect(await (run(focusAt(2, false, false)) as Promise<FocusFound>)).toBe("field");
    expect(await (run(focusAt(9, true)) as Promise<FocusFound>)).toBe("gone");
  });

  it("waits for a page just opened to stop drawing before it's read", async () => {
    document.body.textContent = "Loading…";
    setTimeout(() => {
      document.body.textContent = "PIC-151 Outcome";
    }, 200);
    await (run(settledJs()) as Promise<boolean>);
    expect(document.body.textContent).toBe("PIC-151 Outcome");
  });

  it("says what's under a point on the screenshot, and nothing off the page", () => {
    document.body.style.margin = "0";
    document.body.innerHTML = `
      <button style="position:absolute;left:10px;top:10px;width:80px;height:30px">Send
  now</button>
      <input type="password" style="position:absolute;left:10px;top:60px;width:80px;height:30px">
      <button disabled style="position:absolute;left:10px;top:110px;width:80px;height:30px"><span>Off</span></button>`;
    expect(run(pointAt(50, 25)) as AtPoint).toEqual({
      password: false,
      file: false,
      disabled: false,
      what: 'button "Send now"',
    });
    expect((run(pointAt(50, 75)) as AtPoint)?.password).toBe(true);
    // A click on the label inside a disabled button is refused too.
    expect((run(pointAt(50, 125)) as AtPoint)?.disabled).toBe(true);
    expect(run(pointAt(innerWidth + 5, 10))).toBeNull();
  });

  it("after a click at a point, types only into a field that took the focus, never a password", async () => {
    document.body.innerHTML = `<button>Go</button><input id="pw" type="password"><div id="ed" contenteditable="true">x</div>`;
    document.querySelector("button")?.focus();
    expect(await (run(focusedFieldJs(true)) as Promise<FocusFound>)).toBe("not-field");
    (document.getElementById("pw") as HTMLInputElement).focus();
    expect(await (run(focusedFieldJs(true)) as Promise<FocusFound>)).toBe("password");
    document.getElementById("ed")?.focus();
    expect(await (run(focusedFieldJs(true)) as Promise<FocusFound>)).toBe("field");
  });
});
