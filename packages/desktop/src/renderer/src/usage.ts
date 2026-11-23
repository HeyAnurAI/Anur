import type { Track } from "@anur/services/usage-events";
import { anur } from "./bridge.ts";

/** A usage event from the page: main sends it on the Mac, the web's bridge from the browser. */
export const track: Track = (name, props) => {
  void Promise.resolve()
    .then(() => anur.call("usage:track", { name, props }))
    .catch(() => undefined);
};
