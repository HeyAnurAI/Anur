/** A reply as a short plain line for a preview: no Markdown marks, one space between words. */
export function replyPreview(text: string): string {
  return (
    text
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, "")
      // Emphasis only at a word's edge: snake_case_name keeps its underscores.
      .replace(/(?<![\w*_`~])(\*\*|__|\*|_|`|~~)(?=\S)([^\n]*?\S)\1(?!\w)/g, "$2")
      .replace(/\s+/g, " ")
      .trim()
  );
}
