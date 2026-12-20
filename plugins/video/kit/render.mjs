/**
 * Draws one video. `node render.mjs <props.json> <out.mp4>`: the props are the
 * script, its timeline, and the narration's WAV path or null. Says how far it
 * is on stdout, one line at a time: `frames <drawn> <of>`, then `done`.
 * `node render.mjs --bundle` only builds the scenes' page ahead of time.
 */
import { createServer } from "node:http";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const here = path.dirname(fileURLToPath(import.meta.url));
const build = path.join(here, "build");

/** The scenes' page, built once and again whenever a scene file is newer. */
async function page() {
  const newest = Math.max(
    ...["index.ts", "Root.tsx", "Doc.tsx", "Picture.tsx"].map(
      (f) => statSync(path.join(here, "src", f)).mtimeMs,
    ),
  );
  const index = path.join(build, "index.html");
  if (existsSync(index) && statSync(index).mtimeMs > newest) return build;
  return bundle({ entryPoint: path.join(here, "src", "index.ts"), outDir: build });
}

if (process.argv[2] === "--bundle") {
  await page();
  process.exit(0);
}

const [propsFile, out] = process.argv.slice(2);
if (!propsFile || !out) {
  console.error("Usage: node render.mjs <props.json> <out.mp4>");
  process.exit(2);
}
const props = JSON.parse(readFileSync(propsFile, "utf8"));

// The narration is handed to the page from this computer only, for as long as the render runs.
let server = null;
if (props.audio) {
  const wav = props.audio;
  server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "audio/wav", "content-length": statSync(wav).size });
    createReadStream(wav).pipe(res);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  props.audio = `http://127.0.0.1:${String(server.address().port)}/narration.wav`;
}

try {
  const serveUrl = await page();
  const composition = await selectComposition({ serveUrl, id: "Doc", inputProps: props });
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    outputLocation: out,
    inputProps: props,
    onProgress: ({ renderedFrames }) => {
      console.log(`frames ${String(renderedFrames)} ${String(composition.durationInFrames)}`);
    },
  });
  console.log("done");
} finally {
  server?.close();
}
process.exit(0);
