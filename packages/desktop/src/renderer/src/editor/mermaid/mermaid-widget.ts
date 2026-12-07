import { type EditorView, WidgetType } from "@codemirror/view";
import { mermaidSvg, onThemeChange } from "./mermaid-svg.ts";

/**
 * A ```mermaid block drawn as its diagram while the cursor is elsewhere; a
 * click puts the cursor in its source to edit, as a table's does. Mermaid
 * loads only when a page has a diagram, and draws in the app's theme.
 */

/** Each drawn diagram's way to stop following the theme, for when it leaves the page. */
const unfollow = new WeakMap<HTMLElement, () => void>();

export class MermaidWidget extends WidgetType {
  constructor(
    readonly source: string,
    /** Where the block's source starts, for the cursor on a click. */
    readonly at: number,
    /** Drawn under the source while it's being edited, following the typing. */
    readonly live = false,
  ) {
    super();
  }
  override eq(other: MermaidWidget) {
    return other.source === this.source && other.at === this.at && other.live === this.live;
  }
  override get estimatedHeight() {
    return 260;
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-lp-mermaid";
    wrap.contentEditable = "false";
    wrap.title = "Click to edit the diagram's source";
    if (this.live) wrap.classList.add("cm-lp-mermaid-live");
    wrap.textContent = "Drawing the diagram…";
    wrap.addEventListener("mousedown", (e) => {
      e.preventDefault();
      // Into the source, which shows just above the diagram while the cursor is in it.
      view.focus();
      view.dispatch({ selection: { anchor: this.at }, scrollIntoView: true });
    });
    const draw = () => {
      void mermaidSvg(this.source)
        .then((svg) => {
          wrap.classList.remove("cm-lp-mermaid-error");
          wrap.innerHTML = svg;
          view.requestMeasure();
        })
        .catch((e: unknown) => {
          // The diagram doesn't parse yet: say so, and keep the source a click away.
          wrap.classList.add("cm-lp-mermaid-error");
          const first = (e instanceof Error ? e.message : String(e)).split("\n")[0] ?? "";
          wrap.textContent = `This diagram doesn't draw yet: ${first}`;
          view.requestMeasure();
        });
    };
    draw();
    // A theme switched while the diagram shows draws it again in the new colours.
    unfollow.set(wrap, onThemeChange(draw));
    return wrap;
  }

  override destroy(dom: HTMLElement) {
    unfollow.get(dom)?.();
    unfollow.delete(dom);
  }

  // The widget's own click puts the cursor in the source; CodeMirror mustn't
  // move it again to where it thinks the click landed (the block's end).
  override ignoreEvent() {
    return true;
  }
}
