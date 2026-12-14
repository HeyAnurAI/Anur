/**
 * The whole folder as a doc: a thread about everything in the folder rather
 * than one section has a section to hang on, as the system map's boxes do
 * (29.1). It's never written to disk; its one section is the folder, and its
 * text lists the folder's docs so the agent knows what's there.
 */

/** The virtual doc's path; no file in a folder can have it. */
export const FOLDER_DOC = "Anur folder.anur-folder";

/** Docs listed by name; past this many, a count. */
const LISTED = 300;

/**
 * The folder's doc: its name as the one heading, then its docs by path. With a
 * file open that has no map (a page, a picture, a drawing), it says that file
 * is what the person is asking about.
 */
export function folderDocText(
  name: string,
  docs: readonly string[],
  open: string | null = null,
): string {
  const shown = docs.slice(0, LISTED);
  return [
    `# ${name.replace(/\n/g, " ") || "This folder"}`,
    "",
    ...(open && /^https?:\/\//i.test(open)
      ? [
          `The person has the web page ${open} open in Anur and is asking about it. It's in your chat's tab group: read and use it with anur_web_read and anur_web_act when you have them, or else read it at that address. It isn't a file here to edit.`,
          "",
        ]
      : open
        ? [
            `The person has ${open} open and is asking about it. It has no sections, so read the file itself, and when they ask for a change, edit that file in place.`,
            "",
          ]
        : []),
    "A thread here is about the whole folder, not one doc. Its docs:",
    "",
    ...shown.map((d) => `- ${d}`),
    ...(docs.length > shown.length ? [`- and ${String(docs.length - shown.length)} more`] : []),
    "",
  ].join("\n");
}
