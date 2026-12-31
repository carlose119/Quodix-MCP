/** File names and document text are untrusted and could contain terminal control sequences. */
const printable = (text: string): string => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "�");

export const print = (text: string): void => console.log(printable(text));
export const warn = (text: string): void => console.warn(printable(text));

/** Joins consecutive pages: "1-213, 216". */
export function pageRanges(pages: number[]): string {
  const ranges: [number, number][] = [];
  for (const page of pages) {
    const last = ranges.at(-1);
    if (last && last[1] === page - 1) last[1] = page;
    else ranges.push([page, page]);
  }
  return ranges.map(([first, last]) => (first === last ? String(first) : `${first}-${last}`)).join(", ");
}
