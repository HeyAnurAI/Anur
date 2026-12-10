/**
 * What voice mode needs beyond the app itself, and where each comes from: the
 * models that hear (Moonshine base, 63 MB, for the words as they come where macOS's own
 * can't hear them (hear-apple.ts); Whisper
 * small, 249 MB, for the turn that is acted on; Silero VAD, 2 MB, for whether sound is
 * a voice at all; all MIT), and the program and model that
 * speak (Phonon 31M: `ptts`, 9 MB, and its model, 65 MB, both Apache 2.0). None
 * ships in the installer; they are fetched behind the app once it has launched.
 * A change of model or voice is a change here and in its one file beside this.
 */

/** Moonshine base, 8-bit: its two models and its tokenizer. */
export const HEAR_FILES = [
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
  "tokenizer.json",
  "tokenizer_config.json",
] as const;
export const HEAR_FROM = "https://huggingface.co/onnx-community/moonshine-base-ONNX/resolve/main/";

/** Whisper small, English, 8-bit: the model a turn is acted on (hear-whisper.ts). */
export const TURN_FILES = [
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
  "tokenizer.json",
  "tokenizer_config.json",
  "generation_config.json",
] as const;
export const TURN_FROM = "https://huggingface.co/onnx-community/whisper-small.en/resolve/main/";

/** Silero VAD: whether sound is a person's voice (speech.ts). */
export const SPEECH_FILE = "model.onnx";
export const SPEECH_FROM = "https://huggingface.co/onnx-community/silero-vad/resolve/main/onnx/";
export const SPEECH_SHA256 = "a4a068cd6cf1ea8355b84327595838ca748ec29a25bc91fc82e6c299ccdc5808";

/** Phonon's runner, as its makers publish it, with each build's SHA-256. */
export const PTTS_VERSION = "0.8.2";
/** By system and chip (`process.platform`-`process.arch`): the archive, its SHA-256, and the program in it. */
export const PTTS_BUILDS: Record<string, { file: string; sha256: string; program: string }> = {
  "darwin-arm64": {
    file: `ptts-${PTTS_VERSION}-aarch64-apple-darwin.tar.gz`,
    sha256: "eb6646628442881811203ce12cdbd5069aa8ea52fb9806f1adea89e58befc42b",
    program: "ptts",
  },
  "darwin-x64": {
    file: `ptts-${PTTS_VERSION}-x86_64-apple-darwin.tar.gz`,
    sha256: "d5cc48c8c5dcf916b654db118513bae5f865bef0f77a9a94f625d99f8206dcc7",
    program: "ptts",
  },
  "win32-x64": {
    file: `ptts-${PTTS_VERSION}-x86_64-pc-windows-msvc.zip`,
    sha256: "19742bd1aa57962051be5f68b86210d7f28c0759566d0596dcb6ed358f5ef9a3",
    program: "ptts.exe",
  },
};
export const PTTS_FROM = `https://github.com/gradium-ai/xn-ptts/releases/download/v${PTTS_VERSION}/`;
