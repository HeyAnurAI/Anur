import { WidgetType } from "@codemirror/view";
import katex from "katex";
import "katex/dist/katex.min.css";

/**
 * Math as Obsidian writes it: `$…$` in a line, `$$…$$` as its own block,
 * drawn with KaTeX. With the cursor on it the source shows instead; TeX
 * KaTeX can't read shows as written, in red, rather than vanishing.
 */
export class MathWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly display: boolean,
  ) {
    super();
  }
  override eq(other: MathWidget) {
    return other.tex === this.tex && other.display === this.display;
  }
  toDOM() {
    const el = document.createElement(this.display ? "div" : "span");
    el.className = this.display ? "cm-lp-math cm-lp-math-block" : "cm-lp-math";
    el.innerHTML = katex.renderToString(this.tex, {
      displayMode: this.display,
      throwOnError: false,
      // Never a link or a style the doc's TeX could slip in.
      trust: false,
      output: "html",
    });
    return el;
  }
  override ignoreEvent() {
    return false;
  }
}
