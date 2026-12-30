import { extname } from "node:path";
import { LiteParse } from "@llamaindex/liteparse";
import mammoth from "mammoth";

export interface Block {
  kind: "heading" | "text" | "table" | "code";
  /** Text as extracted from the source. Quotes are verified against it. */
  text: string;
  /** Headings only, starting at 1. */
  level?: number;
  /** PDF: physical page, starting at 1. */
  page?: number;
  /** PDF: x, y, width and height in points, from the top left of the page. */
  bbox?: [number, number, number, number];
  /** DOCX: position among the non-empty paragraphs and tables of the body, starting at 1. */
  paragraph?: number;
  /** Markdown and text: first and last line, starting at 1. */
  lines?: [number, number];
}

export type UnreadableReason = "encrypted" | "corrupt" | "no_text" | "not_utf8";

export class UnreadableError extends Error {
  constructor(readonly reason: UnreadableReason, options?: ErrorOptions) {
    super(reason, options);
  }
}

const parsers: Record<string, (data: Buffer) => Block[] | Promise<Block[]>> = {
  ".pdf": parsePdf,
  ".docx": parseDocx,
  ".md": (data) => parseLines(data, true),
  ".txt": (data) => parseLines(data, false),
};

export const isSupported = (path: string): boolean => extname(path).toLowerCase() in parsers;

export async function parseDocument(path: string, data: Buffer): Promise<Block[]> {
  const blocks = await parsers[extname(path).toLowerCase()]!(data);
  if (!blocks.length) throw new UnreadableError("no_text");
  return blocks;
}

async function parsePdf(data: Buffer): Promise<Block[]> {
  const parser = new LiteParse({
    outputFormat: "markdown",
    extractBlocks: true,
    ocrEnabled: false,
    // The default replaces typographic quotes and dashes, so quotes would not be verbatim.
    normalizePunctuation: false,
    quiet: true,
  });
  let result;
  try {
    result = await parser.parse(data);
  } catch (error) {
    const encrypted = /password/i.test(String((error as Error).message));
    throw new UnreadableError(encrypted ? "encrypted" : "corrupt", { cause: error });
  }
  return result.pages.flatMap((page) =>
    (page.blocks ?? []).flatMap((block): Block[] => {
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
        ...(block.kind === "heading" && { level: block.level ?? 1 }),
        ...(block.bbox && { bbox: [x!, y!, width!, height!] as Block["bbox"] }),
      }];
    }),
  );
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

async function parseDocx(data: Buffer): Promise<Block[]> {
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
    const fence = markdown ? line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1] : undefined;
    const heading = markdown ? line.match(/^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/) : undefined;
    if (fence) {
      close(number - 1);
      open = { kind: "code", start: number, lines: [line], fence };
    } else if (heading?.[2]) {
      close(number - 1);
      blocks.push({ kind: "heading", level: heading[1]!.length, text: heading[2], lines: [number, number] });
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
