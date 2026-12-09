/**
 * What voice mode needs beyond the app itself, and where each comes from: the
 * model that hears (Moonshine base, 63 MB, MIT), and the program and model that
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

/** Phonon's runner, as its makers publish it, with each build's SHA-256. */
export const PTTS_VERSION = "0.8.2";
export const PTTS_BUILDS: Record<string, { file: string; sha256: string }> = {
  arm64: {
    file: `ptts-${PTTS_VERSION}-aarch64-apple-darwin.tar.gz`,
    sha256: "eb6646628442881811203ce12cdbd5069aa8ea52fb9806f1adea89e58befc42b",
  },
  x64: {
    file: `ptts-${PTTS_VERSION}-x86_64-apple-darwin.tar.gz`,
    sha256: "d5cc48c8c5dcf916b654db118513bae5f865bef0f77a9a94f625d99f8206dcc7",
  },
};
export const PTTS_FROM = `https://github.com/gradium-ai/xn-ptts/releases/download/v${PTTS_VERSION}/`;

/** The voice Anur speaks in: one of Phonon's own, by name. */
export const SPEAK_VOICE = "Harper";
