/**
 * Taking tags out of a page nobody vouches for. Each step reads the page once: a pattern
 * such as /<script[\s\S]*?<\/script>/ looks to the end of the page from every "<script"
 * that is never closed, which froze Anur on a page made of them.
 */

/** Comments out, each leaving a space; one never closed stays. */
export function withoutComments(html: string): string {
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const from = html.indexOf("<!--", at);
    const to = from < 0 ? -1 : html.indexOf("-->", from + 4);
    if (to < 0) break;
    out.push(html.slice(at, from), " ");
    at = to + 3;
  }
  return out.join("") + html.slice(at);
}

/** These elements out with all they hold, each leaving a space; one never closed stays. */
export function withoutElements(html: string, names: readonly string[]): string {
  const opens = new RegExp(`<(${names.join("|")})\\b`, "gi");
  const closes = new Map(names.map((n) => [n, new RegExp(`</${n}\\s*>`, "gi")]));
  const out: string[] = [];
  let at = 0;
  for (let open = opens.exec(html); open; open = opens.exec(html)) {
    const name = (open[1] ?? "").toLowerCase();
    const close = closes.get(name);
    // None of this name closes after here: never looked for again.
    if (!close) continue;
    close.lastIndex = opens.lastIndex;
    if (!close.exec(html)) {
      closes.delete(name);
      continue;
    }
    out.push(html.slice(at, open.index), " ");
    at = opens.lastIndex = close.lastIndex;
  }
  return out.join("") + html.slice(at);
}

/** Every tag `tag` matches, as `by`. Past the last ">" no tag can end, so none is looked for. */
export function replaceTags(html: string, tag: RegExp, by: string): string {
  const end = html.lastIndexOf(">") + 1;
  return html.slice(0, end).replace(tag, by) + html.slice(end);
}
