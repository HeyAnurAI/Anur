/**
 * Voice mode for Anur Connect's web map: the Mac app's own engine and parts, run by
 * Connect's agent host as a script (`BUN_BE_BUN=1 anur-agent-host voice-host.js`), a
 * JSON line in for each call and one out for each answer (@heyanurai/voice's serveStdio). Its
 * files are the Mac app's (`sharedVoiceDir`), so a computer with both fetches them once.
 *
 * ANUR_ONNX names the ONNX runtime Connect ships beside it, ANUR_APPLE_HEAR its `anur-hear`
 * (apple.ts); ANUR_VOICE_DIR another folder, for tests.
 */
import { homedir } from "node:os";
import path from "node:path";
import {
  MOONSHINE_DIR,
  moonshine,
  parakeet,
  phonon,
  preferApple,
  serveStdio,
  silero,
  VoiceEngine,
} from "@heyanurai/voice/node";
import { sharedVoiceDir } from "./voice-dir.ts";

const onnx = process.env.ANUR_ONNX ?? "onnxruntime-node";
const dir =
  process.env.ANUR_VOICE_DIR ??
  sharedVoiceDir(path.join(homedir(), "Library", "Application Support"));

const voice = new VoiceEngine({
  dir,
  // As the Mac app: macOS's own hearing for the captions where it can, Moonshine where not.
  hear: preferApple(process.env.ANUR_APPLE_HEAR ?? null, moonshine(onnx), MOONSHINE_DIR),
  hearTurn: parakeet(onnx),
  speak: phonon(),
  detect: silero(onnx),
  app: "connect",
});

// On when Connect last ran with it on: its files come back if any went missing.
void voice.wasOn().then((on) => (on ? voice.setOn(true) : undefined));
serveStdio(voice);
