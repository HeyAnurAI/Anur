/**
 * `text` without the `start` characters at its beginning and the `end` ones at its end.
 * A loop, not /[…]+$/: that tries again from every character of a run in the middle of
 * the text, so a run of 200,000 took seconds.
 */
export function trimChars(text: string, start: string, end: string): string {
  let from = 0;
  let to = text.length;
  while (from < to && start.includes(text.charAt(from))) from++;
  while (to > from && end.includes(text.charAt(to - 1))) to--;
  return text.slice(from, to);
}
