/**
 * Voice mode's two parts, each behind one shape, so the model under either can
 * be changed alone and the rest never knows (Harshit, 2026-12-08). A part says
 * how it gets ready (its files, fetched behind the app) and does its one job.
 * Both jobs are streams: a part that can't stream yet gives everything at the
 * end, through the same calls, and one that can needs nothing else changed.
 */

/** Hearing: sound in, words out. */
export type HearingPart = {
  name: string;
  /**
   * Fetch what it needs into `dir`, if it isn't there; told when a fetch starts.
   * `stop` ends a fetch under way: voice mode was switched off.
   */
  ready: (dir: string, fetching: () => void, stop?: AbortSignal) => Promise<void>;
  /**
   * What was said in sound at 16 kHz, one channel. `soFar` is told the words as
   * they come, for a part that hears as the person speaks.
   */
  hear: (dir: string, pcm: Float32Array, soFar?: (words: string) => void) => Promise<string>;
  /** Load it now, so the first thing said isn't kept waiting on that. */
  warm?: (dir: string) => Promise<void>;
};

/** Speaking: words in, sound out. */
export type SpeakingPart = {
  name: string;
  ready: (dir: string, fetching: () => void, stop?: AbortSignal) => Promise<void>;
  /**
   * The text as speech. `piece` is given each stretch of sound (a WAV) as it is
   * made, in order; the whole is not given again.
   */
  speak: (
    dir: string,
    text: string,
    piece: (wav: Buffer) => void,
    /** Which of the part's voices, by name; its own first choice when left out. */
    voice?: string,
  ) => Promise<void>;
};
