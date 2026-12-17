/**
 * What is said to the voice session itself, not to the map or its agent: say
 * that again, never mind, stop listening, goodbye. Read here, whole lines only,
 * so they work at once and when nothing else does: the way out is never a
 * question for an agent (a global escape word is the oldest rule of voice).
 */
export type LocalCommand = "repeat" | "quiet" | "mic-off" | "end";

const SAYS: Record<LocalCommand, readonly string[]> = {
  repeat: [
    "say that again",
    "say it again",
    "repeat that",
    "repeat",
    "come again",
    "pardon",
    "sorry what",
    "what did you say",
    "what was that",
    "i didn't catch that",
    "i did not catch that",
  ],
  quiet: [
    "never mind",
    "nevermind",
    "forget it",
    "forget that",
    "cancel",
    "cancel that",
    "nothing",
    "not you",
    "i wasn't talking to you",
    "i was not talking to you",
    "ignore that",
    "stop",
    "wait",
    "wait stop",
    "hold on",
    "be quiet",
    "quiet",
    // Heard enough: the reply stops, and nothing goes to the agent to answer.
    "got it",
    "i got it",
    "understood",
    "i understand",
    "that's enough",
    "makes sense",
  ],
  "mic-off": [
    "stop listening",
    "mute the microphone",
    "mute the mic",
    "mute microphone",
    "turn off the microphone",
    "turn off the mic",
    "turn the microphone off",
    "turn the mic off",
    "microphone off",
    "mic off",
    "give me a minute",
    "give me a moment",
    "hold on a minute",
  ],
  end: [
    "goodbye",
    "good bye",
    "bye",
    "bye bye",
    "that's all",
    "that is all",
    "that's all for now",
    "we're done",
    "we are done",
    "i'm done",
    "i am done",
    "stop voice mode",
    "turn off voice mode",
    "turn off voice",
    "close voice mode",
    "exit voice mode",
    "end voice mode",
  ],
};

/** Words around a command that change nothing: "okay, never mind, thanks". */
const AROUND =
  /^(?:(?:ok|okay|oh|um|uh|hey|please|anur|so|well|actually|alright|all right)[\s,]+)+|(?:[\s,]+(?:please|thanks|thank you|anur|for now|now))+$/g;

export function localCommand(line: string): LocalCommand | null {
  const said = line
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[^\p{L}\p{N}' ,]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(AROUND, "")
    .replace(/,/g, "")
    .trim();
  if (!said) return null;
  for (const [command, says] of Object.entries(SAYS) as [LocalCommand, readonly string[]][])
    if (says.includes(said)) return command;
  return null;
}
