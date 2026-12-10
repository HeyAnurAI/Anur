import { anur } from "../bridge.ts";
import { OPEN_WEB_EVENT } from "../layout/web-link.ts";

/** A link in a doc, map or chat: to the Mac's browser, or a tab in Anur, as Settings says. */
export async function openWebLink(url: string): Promise<void> {
  const r = await anur.call("link:open", { url });
  if (r.tab) window.dispatchEvent(new CustomEvent(OPEN_WEB_EVENT, { detail: { url } }));
}
