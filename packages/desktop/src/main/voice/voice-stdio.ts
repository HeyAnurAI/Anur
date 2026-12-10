/**
 * Voice mode for Anur Connect's web map: the Mac app's own `Voice` and parts, run by
 * Connect's agent host as a script (`BUN_BE_BUN=1 anur-agent-host voice-host.js`),
 * a JSON line in for each call and one out for each answer. Its files are the Mac
 * app's (`sharedVoiceDir`), so a computer with both fetches them once.
 *
 *   in:  {"id":"1","call":"hear","args":{"pcm":"…","turn":true}}
 *   out: {"id":"1","result":{"text":"…"}}
 *
 * ANUR_ONNX names the ONNX runtime Connect ships beside it, ANUR_APPLE_HEAR its `anur-hear`
 * (hear-apple.ts); ANUR_VOICE_DIR another folder, for tests.
 */
import { homedir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { preferApple } from "./hear-apple.ts";
import { MOONSHINE_DIR, moonshine } from "./hear-moonshine.ts";
import { whisperSmall } from "./hear-whisper.ts";
import { phonon } from "./speak-phonon.ts";
import { silero } from "./speech.ts";
import { sharedVoiceDir, Voice } from "./voice.ts";
import { voiceCalls } from "./voice-calls.ts";

const onnx = process.env.ANUR_ONNX ?? "onnxruntime-node";
const dir =
  process.env.ANUR_VOICE_DIR ??
  sharedVoiceDir(path.join(homedir(), "Library", "Application Support"));

const voice = new Voice(
  dir,
  // As the Mac app: macOS's own hearing for the captions where it can, Moonshine where not.
  preferApple(process.env.ANUR_APPLE_HEAR ?? null, moonshine(onnx), MOONSHINE_DIR),
  whisperSmall(onnx),
  phonon(),
  silero(onnx),
  "connect",
);
const calls = voiceCalls(() => voice);
type Call = keyof typeof calls;

const say = (m: object) => {
  process.stdout.write(`${JSON.stringify(m)}\n`);
};

// On when Connect last ran with it on: its files come back if any went missing.
void voice.wasOn().then((on) => (on ? voice.setOn(true) : undefined));

createInterface({ input: process.stdin }).on("line", (line) => {
  let m: { id?: unknown; call?: unknown; args?: unknown };
  try {
    m = JSON.parse(line) as typeof m;
  } catch {
    return;
  }
  const id = typeof m.id === "string" ? m.id : null;
  const call = typeof m.call === "string" && m.call in calls ? (m.call as Call) : null;
  if (!id) return;
  if (!call) {
    say({ id, error: "No such call." });
    return;
  }
  const args = (m.args && typeof m.args === "object" ? m.args : {}) as never;
  void (calls[call] as (a: never) => Promise<unknown>)(args).then(
    (result) => {
      say({ id, result });
    },
    (e: unknown) => {
      say({ id, error: e instanceof Error ? e.message : String(e) });
    },
  );
});
// Connect closed its end: nothing more will be asked.
process.stdin.on("end", () => {
  process.exit(0);
});
