# @heyanurai/map

Draw a Markdown note as [Anur](https://heyanur.ai)'s mind map: the title in the middle, its headings branching out both sides, each branch in its own colour. It's read-only unless you let people edit. No framework, for plugins in other apps such as Obsidian.

It's built from Anur's own code, so a note is laid out exactly as Anur lays it out: the same sections (headings, and bullets past heading level six), the same placement, lines and colours. Chats with your agent and everything else stay in Anur.

```sh
npm install @heyanurai/map
```

```ts
import { drawMap } from "@heyanurai/map";
import "@heyanurai/map/map.css";

const map = drawMap(document.querySelector("#map")!, markdown, {
  fileName: "Launch plan.md",
  onBox: (box) => jumpTo(box.from), // where its heading starts in the Markdown
  boxActions: (box) => [{ label: "Ask on this in Anur", run: () => openInAnur(box) }],
});

map.update(newMarkdown); // keeps what's folded and where the view is
map.destroy();
```

- **Read it:** `mapLayout(markdown, { fileName, folded })` returns the boxes, with their place, size, colour and where their heading starts, and the lines as SVG paths. It's pure, with no DOM.
- **Use it:** drag to pan, and pinch or hold ⌘/Ctrl while scrolling to zoom. A box's fold circle hides and shows what's under it. Click a box, or press Enter on it, to call `onBox`. The map fits its host, and fits again when the host is resized, until it's panned or zoomed; in a narrow host, `minFitScale` keeps it readable by centring on the title instead.
- **Edit it:** pass `edit`, and people can add (Tab, Enter), rename (double-click, F2), delete and drag boxes, with the keys shown along the bottom. The map never writes the note itself: it asks for the text as it is now, and hands you the edits to make in your own editor, so your undo works.

  ```ts
  drawMap(host, markdown, {
    edit: {
      text: () => editor.getValue(), // null when it can't be changed now
      apply: (edits) => editor.change(edits), // [{ from, to, insert }], all at once
      undo: () => editor.undo(),
      redo: () => editor.redo(),
    },
    onMenu: (box, event) => showMyMenu(box, event), // map.add, rename, remove, mark, focusBranch
    card: (el, markdown) => render(markdown, el), // a box's text, when the pointer rests on it
  });
  ```

- **Marks:** a status, owner, priority, due date or color at the end of a heading (`## Pricing ✅ @duy`) shows on its box; `map.mark(id, { status: "done" })` writes one.
- **Theme:** `map.css` carries Anur's colours and type, light and dark, scoped to `.anur-map`. It follows the system theme. Set `data-theme="light"` or `"dark"` on `.anur-map` to fix one, or override any variable (`--sheet`, `--ink`, `--canvas`, `--map-line`, `--tint-blue`…) on `.anur-map`.

## Where it comes from

This package is `packages/map` in [HeyAnurAI/Anur](https://github.com/HeyAnurAI/Anur). Its source is Anur's `packages/core` (the Markdown parser, the section tree, `map/layout.ts`, `map/lines.ts`, `map/tints.ts`, `map/edits.ts` and `map/landing.ts`), bundled in, plus `src/draw.ts`, `src/edit.ts` and `src/map.css`. Change those in Anur, not here.

To try it, run `node_modules/.bin/vite packages/map` from the repo root, after building, and open `/demo/index.html`.

## License

Apache-2.0
