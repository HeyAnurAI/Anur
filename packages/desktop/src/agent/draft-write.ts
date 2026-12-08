import path from "node:path";

/**
 * A file's text so far, whole lines only, from a Write's input cut short mid-string, or
 * from a shell heredoc onto one file (`cat > file <<'EOF'`, or `>>`, which adds to it).
 */
export function draftWrite(json: string): { path: string; text: string; adds: boolean } | null {
  // The cut may fall inside an escape: drop up to a \uXXXX's worth until it parses.
  for (let cut = 0; cut < 7; cut++) {
    let v: Record<string, unknown>;
    try {
      v = JSON.parse(`${json.slice(0, json.length - cut)}"}`) as Record<string, unknown>;
    } catch {
      continue;
    }
    const lines = (text: string) => text.slice(0, text.lastIndexOf("\n") + 1);
    if (typeof v.file_path === "string" && typeof v.content === "string")
      return { path: v.file_path, text: lines(v.content), adds: false };
    // `cat > file <<'EOF'`, after a `cd dir;` or not: the file is named from there.
    const doc =
      /^(?:cd\s+(?:"([^"\n]+)"|(\S+))\s*(?:;|&&)\s*)?cat\s*(>>?)\s*(?:"([^"\n]+)"|'([^'\n]+)'|(\S+))\s*<<-?\s*['"]?\w+['"]?\n([\s\S]*)$/.exec(
        typeof v.command === "string" ? v.command : "",
      );
    const file = doc?.[4] ?? doc?.[5] ?? doc?.[6];
    if (!doc || !file) return null;
    const at = path.resolve(doc[1] ?? doc[2] ?? "/", file);
    return { path: at, text: lines(doc[7] ?? ""), adds: doc[3] === ">>" };
  }
  return null;
}

/**
 * The doc while a rewrite of it is part-written: the text so far, then the
 * sections it had that the rewrite hasn't reached, so nothing reads as removed.
 */
export function draftOver(start: string, draft: string): string {
  const was = start.split("\n");
  const now = draft.split("\n");
  const heading = (l: string) => /^#{1,6}\s/.test(l);
  const written = new Set(now.filter(heading));
  // The last of the doc's headings the draft has reached; what's after it is still to come.
  let reached = -1;
  was.forEach((l, i) => {
    if (heading(l) && written.has(l)) reached = i;
  });
  if (reached < 0) {
    // None reached yet (its properties being written): the rest of the doc past the shared start.
    let same = 0;
    while (same < was.length && same < now.length - 1 && was[same] === now[same]) same++;
    const rest = was.slice(same).join("\n");
    return rest.trim() === "" ? draft : `${draft}${rest}`;
  }
  const after = was.slice(reached + 1);
  const next = after.findIndex(heading);
  const rest: string[] = [];
  if (next >= 0)
    for (let i = next; i < after.length; i++) {
      const l = after[i] ?? "";
      // A section the draft has written already, moved: skip it to the next heading.
      if (heading(l) && written.has(l)) {
        while (i + 1 < after.length && !heading(after[i + 1] ?? "")) i++;
        continue;
      }
      rest.push(l);
    }
  const tail = rest.join("\n");
  return tail.trim() === "" ? draft : `${draft}${draft.endsWith("\n\n") ? "" : "\n"}${tail}`;
}

/** Calls shown while they're written, by the tool's own name: the list in their input that grows. */
export const DRAFTED: Readonly<Record<string, string>> = {
  change_map: "changes",
  offer_options: "options",
  anur_offer_options: "options",
};

/**
 * A call's input so far, from its JSON cut short: the top-level strings it has
 * finished, and each whole `{…}` of its `list`, none part-written.
 */
export function draftCall(json: string, list: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const items: unknown[] = [];
  let depth = 0;
  let start = -1;
  let key: string | null = null;
  let str = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') {
        inString = false;
        if (depth === 1) {
          const text = JSON.parse(json.slice(str, i + 1)) as string;
          // A key is followed by a colon; anything else at the top is a finished value.
          const rest = json.slice(i + 1);
          if (rest.trim() === "") break; // Key or value: not yet known.
          if (/^\s*:/.test(rest)) key = text;
          else if (key !== null) out[key] = text;
        }
      }
      continue;
    }
    if (c === '"') {
      inString = true;
      str = i;
    } else if (c === "{" || c === "[") {
      if (depth === 2 && key === list) start = i;
      depth++;
    } else if (c === "}" || c === "]") {
      depth--;
      if (depth === 2 && key === list && start >= 0) {
        try {
          items.push(JSON.parse(json.slice(start, i + 1)));
        } catch {
          break;
        }
        start = -1;
      }
      if (depth <= 0) break;
    }
  }
  return { ...out, [list]: items };
}
