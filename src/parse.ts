import { extname } from "node:path";
import { LiteParse, type LiteParseConfig, type ParsedPage } from "@llamaindex/liteparse";
import mammoth from "mammoth";

export interface Block {
  kind: "heading" | "text" | "table" | "code";
  /** Text as extracted from the source. Quotes are verified against it. */
  text: string;
  /** Headings only, starting at 1. */
  level?: number;
  /** PDF: physical page, starting at 1. */
  page?: number;
  /** PDF: the text was read from an image, so it may have mistakes. */
  ocr?: true;
  /** PDF: x, y, width and height in points, from the top left of the page. */
  bbox?: [number, number, number, number];
  /** DOCX: position among the non-empty paragraphs and tables of the body, starting at 1. */
  paragraph?: number;
  /** Markdown and text: first and last line, starting at 1. */
  lines?: [number, number];
}

export type UnreadableReason = "encrypted" | "corrupt" | "no_text" | "not_utf8" | "too_large";

export class UnreadableError extends Error {
  constructor(readonly reason: UnreadableReason, options?: ErrorOptions) {
    super(reason, options);
  }
}

const parsers: Record<string, (data: Buffer, loadOcr?: LoadOcr) => ParsedDocument | Promise<ParsedDocument>> = {
  ".pdf": parsePdf,
  ".docx": async (data) => ({ blocks: await parseDocx(data), emptyPages: [] }),
  ".md": (data) => ({ blocks: parseLines(data, true), emptyPages: [] }),
  ".txt": (data) => ({ blocks: parseLines(data, false), emptyPages: [] }),
};

export const FILE_TYPES = Object.keys(parsers).map((extension) => extension.slice(1));

/** Other formats of documents. The rest of the files, such as images or code, are not worth a warning. */
export const isUnsupportedDocument = (path: string): boolean =>
  /\.(docm?|rtf|odt|pages|xlsx?|xlsm|ods|csv|pptx?|odp|html?|epub)$/i.test(path);

export const isSupported = (path: string): boolean => extname(path).toLowerCase() in parsers;

export interface ParsedDocument {
  blocks: Block[];
  /** PDF pages where no text was found, not even in their images. */
  emptyPages: number[];
  /** Why the pages that are images could not be read. */
  ocrError?: string;
}

/** Returns the folder with the languages of Tesseract, or nothing when they are not available. */
export type LoadOcr = () => Promise<string | undefined>;

export async function parseDocument(path: string, data: Buffer, loadOcr?: LoadOcr): Promise<ParsedDocument> {
  const parsed = await parsers[extname(path).toLowerCase()]!(data, loadOcr);
  const { blocks } = parsed;
  if (!blocks.length) throw new UnreadableError("no_text");
  return parsed;
}

async function readPages(data: Buffer, config: Partial<LiteParseConfig>) {
  const parser = new LiteParse({
    outputFormat: "markdown",
    extractBlocks: true,
    // The default replaces typographic quotes and dashes, so quotes would not be verbatim.
    normalizePunctuation: false,
    quiet: true,
    ...config,
  });
  try {
    return (await parser.parse(data)).pages;
  } catch (error) {
    const message = String((error as Error).message);
    if (/password/i.test(message)) throw new UnreadableError("encrypted", { cause: error });
    if (/invalid pdf/i.test(message)) throw new UnreadableError("corrupt", { cause: error });
    // Anything else may not be the file's fault, so it is not recorded as unreadable.
    throw error;
  }
}

function pageBlocks(page: Pick<ParsedPage, "pageNum" | "blocks">, ocr: boolean): Block[] {
  return (page.blocks ?? []).flatMap((block): Block[] => {
    const rows = [...(block.header ? [block.header] : []), ...(block.rows ?? [])];
    const text = rows.length
      ? rows.map((row) => row.map((cell) => cell.text).join(" | ")).join("\n")
      : (block.lines?.join("\n") ?? [block.marker, block.text].filter(Boolean).join(" "));
    if (!text.trim()) return [];
    const { x, y, width, height } = block.bbox ?? {};
    return [{
      kind: rows.length ? "table" : block.kind === "heading" || block.kind === "code" ? block.kind : "text",
      text,
      page: page.pageNum,
      ...(ocr && { ocr }),
      ...(block.kind === "heading" && { level: block.level ?? 1 }),
      ...(block.bbox && { bbox: [x!, y!, width!, height!] as Block["bbox"] }),
    }];
  });
}

interface ScannedLine {
  text: string;
  x: number;
  y: number;
  right: number;
  bottom: number;
  words: { x: number; right: number }[];
}

/**
 * Whether an empty vertical strip separates most lines in two, as in columns and tables. LiteParse also
 * looks for them, but it sees tables in the text of many scanned books.
 */
function hasColumns(lines: ScannedLine[], width: number): boolean {
  for (let x = width * 0.2; x < width * 0.8; x += 2) {
    const crossed = lines.filter(({ words }) => words.some((word) => word.x < x + 3 && word.right > x - 3)).length;
    const split = lines.filter(({ words }) => words.every((word) => word.x >= x + 3 || word.right <= x - 3)
      && words.some((word) => word.right <= x) && words.some((word) => word.x >= x)).length;
    if (split >= 4 && crossed < split / 4) return true;
  }
  return false;
}

/**
 * LiteParse sorts the words of an image by their top, so short words such as "no" or "un" end up in
 * another line. The original order is right, except that it mixes the columns.
 */
export function scannedBlocks(page: Pick<ParsedPage, "pageNum" | "width" | "textItems" | "blocks">): Block[] {
  const lines: ScannedLine[] = [];
  for (const { text, x, y, width, height } of page.textItems) {
    if (!text.trim()) continue;
    const line = lines.at(-1);
    const right = x + width;
    const bottom = y + height;
    if (line && x >= line.x && y < line.bottom && bottom > line.y) {
      line.text += ` ${text.trim()}`;
      line.y = Math.min(line.y, y);
      line.right = Math.max(line.right, right);
      line.bottom = Math.max(line.bottom, bottom);
      line.words.push({ x, right });
    } else lines.push({ text: text.trim(), x, y, right, bottom, words: [{ x, right }] });
  }
  if (hasColumns(lines, page.width)) return pageBlocks(page, true);
  const margin = Math.min(...lines.map((line) => line.x));
  const blocks: Block[] = [];
  lines.forEach((line, index) => {
    const previous = lines[index - 1];
    const height = line.bottom - line.y;
    // A paragraph starts with an indent or after a gap.
    if (previous && line.x - margin < height && line.y >= previous.y && line.y - previous.bottom < height) {
      const block = blocks.at(-1)!;
      const [x, y, width] = block.bbox!;
      const left = Math.min(x, line.x);
      block.text += `\n${line.text}`;
      block.bbox = [left, y, Math.max(x + width, line.right) - left, line.bottom - y];
    } else {
      blocks.push({ kind: "text", text: line.text, page: page.pageNum, ocr: true, bbox: [line.x, line.y, line.right - line.x, height] });
    }
  });
  return blocks;
}

async function parsePdf(data: Buffer, loadOcr?: LoadOcr): Promise<ParsedDocument> {
  // LiteParse would try to convert other formats, and an empty file is a common failed download.
  if (!data.subarray(0, 1024).includes("%PDF-")) throw new UnreadableError("corrupt");
  const pages = new Map((await readPages(data, { ocrEnabled: false })).map((page) => [page.pageNum, pageBlocks(page, false)]));
  const emptyPages = () => [...pages].filter(([, blocks]) => !blocks.length).map(([page]) => page);

  // Only the pages without text, because reading an image is slower and can confuse letters or numbers.
  const images = emptyPages();
  let ocrError: string | undefined;
  try {
    const tessdataPath = images.length ? await loadOcr?.() : undefined;
    if (tessdataPath) {
      const read = await readPages(data, {
        ocrEnabled: true, ocrBackend: "tesseract", ocrLanguage: "spa+eng", tessdataPath, targetPages: images.join(","),
      });
      for (const page of read) pages.set(page.pageNum, scannedBlocks(page));
    }
  } catch (error) {
    // The text of the other pages is still useful.
    if (images.length === pages.size) throw error;
    ocrError = (error as Error).message;
  }
  return { blocks: [...pages.values()].flat(), emptyPages: emptyPages(), ...(ocrError && { ocrError }) };
}

/** The parts of Mammoth's document tree used here. It has no published types. */
interface WordNode {
  type: string;
  value?: string;
  styleName?: string | null;
  children?: WordNode[];
}

const wordText = (node: WordNode): string => {
  if (node.type === "text") return node.value ?? "";
  if (node.type === "tab") return "\t";
  if (node.type === "break") return "\n";
  return (node.children ?? []).map(wordText).join(node.type === "tableCell" ? "\n" : "");
};

/** Word stores protected files as an OLE container with this stream, not as a ZIP file. */
const ENCRYPTED_STREAM = Buffer.from("EncryptedPackage", "utf16le");

/** Text documents are far below it. A small file could otherwise expand until the memory runs out. */
const MAX_DOCX_BYTES = 200 * 1024 * 1024;

/** Adds the expanded sizes in the directory at the end of a ZIP file. */
function expandedSize(zip: Buffer): number {
  const end = zip.lastIndexOf(Buffer.from("PK\x05\x06"));
  if (end < 0 || end + 22 > zip.length) throw new UnreadableError("corrupt");
  let total = 0;
  let at = zip.readUInt32LE(end + 16);
  for (let entry = zip.readUInt16LE(end + 10); entry > 0; entry--) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) throw new UnreadableError("corrupt");
    total += zip.readUInt32LE(at + 24);
    at += 46 + zip.readUInt16LE(at + 28) + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return total;
}

async function parseDocx(data: Buffer): Promise<Block[]> {
  if (data.subarray(0, 4).equals(Buffer.from("d0cf11e0", "hex")) && data.includes(ENCRYPTED_STREAM)) {
    throw new UnreadableError("encrypted");
  }
  if (expandedSize(data) > MAX_DOCX_BYTES) throw new UnreadableError("too_large");
  let body: WordNode[] = [];
  const transformDocument = (document: WordNode) => {
    body = document.children ?? [];
    return document;
  };
  try {
    await mammoth.convertToHtml({ buffer: data }, { transformDocument });
  } catch (error) {
    throw new UnreadableError("corrupt", { cause: error });
  }
  const blocks: Block[] = [];
  for (const node of body) {
    const isTable = node.type === "table";
    const text = isTable
      ? (node.children ?? []).map((row) => (row.children ?? []).map(wordText).join(" | ")).join("\n")
      : wordText(node);
    if (!text.trim()) continue;
    // Word stores built-in style names in English in every interface language.
    const level = node.styleName?.match(/^heading (\d)$/i)?.[1];
    blocks.push({
      kind: isTable ? "table" : level ? "heading" : "text",
      text,
      paragraph: blocks.length + 1,
      ...(level && { level: Number(level) }),
    });
  }
  return blocks;
}

/** Returns nothing when the line is not a heading. Avoids backtracking, because files are untrusted. */
function parseHeading(line: string): { level: number; text: string } | undefined {
  const marker = line.match(/^ {0,3}(#{1,6})(?=\s)/);
  if (!marker) return undefined;
  const text = line.slice(marker[0].length).trim();
  let end = text.length;
  while (text[end - 1] === "#") end--;
  const closed = end < text.length && (end === 0 || /\s/.test(text[end - 1]!));
  const title = closed ? text.slice(0, end).trimEnd() : text;
  return title ? { level: marker[1]!.length, text: title } : undefined;
}

function parseLines(data: Buffer, markdown: boolean): Block[] {
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch (error) {
    throw new UnreadableError("not_utf8", { cause: error });
  }
  const blocks: Block[] = [];
  let open: { kind: "text" | "code"; start: number; lines: string[]; fence?: string } | undefined;
  const close = (end: number) => {
    if (open) blocks.push({ kind: open.kind, text: open.lines.join("\n"), lines: [open.start, end] });
    open = undefined;
  };
  const lines = source.split(/\r?\n/);
  lines.forEach((line, index) => {
    const number = index + 1;
    if (open?.fence) {
      open.lines.push(line);
      if (line.trim().startsWith(open.fence) && !line.trim().slice(open.fence.length).replaceAll(open.fence[0]!, "")) close(number);
      return;
    }
    const fence = markdown ? line.match(/^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/)?.[1] : undefined;
    const heading = markdown ? parseHeading(line) : undefined;
    if (fence) {
      close(number - 1);
      open = { kind: "code", start: number, lines: [line], fence };
    } else if (heading) {
      close(number - 1);
      blocks.push({ kind: "heading", ...heading, lines: [number, number] });
    } else if (!line.trim()) {
      close(number - 1);
    } else if (open) {
      open.lines.push(line);
    } else {
      open = { kind: "text", start: number, lines: [line] };
    }
  });
  close(lines.length);
  return blocks;
}
