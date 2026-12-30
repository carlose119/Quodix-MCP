/** File names and document text are untrusted and could contain terminal control sequences. */
const printable = (text: string): string => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "�");

export const print = (text: string): void => console.log(printable(text));
export const warn = (text: string): void => console.warn(printable(text));
