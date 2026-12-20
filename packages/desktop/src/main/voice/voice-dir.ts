import path from "node:path";

/**
 * The one voice folder on a Mac, for Anur, Anur Dev and Anur Connect alike: where Anur
 * has always kept it, in its "Anur Desktop" profile (`appData` is ~/Library/Application Support).
 */
export const sharedVoiceDir = (appData: string) => path.join(appData, "Anur Desktop", "voice");
