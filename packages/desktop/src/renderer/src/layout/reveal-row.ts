/**
 * Brings a row of a list into view up or down only: the list's sideways scroll stays
 * where the person left it, though the row may be wider than the list.
 */
export function revealRow(row: Element): void {
  let box = row.parentElement;
  while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement;
  if (!box) return;
  const r = row.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (r.top < b.top) box.scrollTop -= b.top - r.top;
  else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
}
