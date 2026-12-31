import type { Block } from "./parse.ts";

export interface Chunk {
  /** Headings that contain the chunk, from the outermost one. */
  section: string[];
  /** Indexes of the first and last block of the document used by the chunk. */
  firstBlock: number;
  lastBlock: number;
  text: string;
}

/** Keeps chunks well under the 512-token limit of the embedding model. */
const MAX_CHARS = 900;

const LABELS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+\.\w/, "correo electrónico, email"],
  [/\+\d[\d\s().-]{6,}\d|\(\d{2,4}\)[\d\s-]{5,}\d/, "teléfono, phone"],
];

/** Names contact details, because documents often show them without saying what they are. */
export const contactLabels = (text: string): string[] =>
  LABELS.flatMap(([pattern, label]) => (pattern.test(text) ? [label] : []));

function splitLongText(text: string): string[] {
  const parts: string[] = [];
  let current = "";
  // Sentence ends and line breaks first; a longer run without them is cut at a space.
  for (const piece of text.match(/[^\n]{1,900}?(?:[.;:!?](?=\s)|\n|$)\s*|[^\n]{1,900}(?:\s|$)|[^]{1,900}/g) ?? []) {
    if (current && current.length + piece.length > MAX_CHARS) {
      parts.push(current);
      current = "";
    }
    current += piece;
  }
  return [...parts, current].map((part) => part.trim()).filter(Boolean);
}

/** Groups consecutive blocks of the same section and page. */
export function chunkBlocks(blocks: Block[]): Chunk[] {
  const chunks: Chunk[] = [];
  const headings: { level: number; text: string }[] = [];
  let current: Chunk | undefined;

  blocks.forEach((block, index) => {
    if (block.kind === "heading") {
      const next = blocks[index + 1];
      const isEmpty = !next || (next.kind === "heading" && next.level! <= block.level!);
      while (headings.length && headings.at(-1)!.level >= block.level!) headings.pop();
      // A heading with nothing below would not be part of any chunk.
      if (isEmpty) {
        chunks.push({ section: headings.map((heading) => heading.text), firstBlock: index, lastBlock: index, text: block.text });
      }
      headings.push({ level: block.level!, text: block.text });
      current = undefined;
      return;
    }
    const section = headings.map((heading) => heading.text);
    for (const text of block.text.length > MAX_CHARS ? splitLongText(block.text) : [block.text]) {
      const fits = current
        && blocks[current.lastBlock]!.page === block.page
        && current.text.length + text.length + 1 <= MAX_CHARS;
      if (current && fits) {
        current.text += `\n${text}`;
        current.lastBlock = index;
      } else {
        current = { section, firstBlock: index, lastBlock: index, text };
        chunks.push(current);
      }
    }
  });
  return chunks;
}
