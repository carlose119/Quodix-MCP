import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { UserError, type Project } from "./project.ts";
import type { Location, Store } from "./store.ts";

export interface QuoteMatch extends Location {
  path: string;
  sha256: string;
  /** "normalized" differs only in spaces, line breaks, word breaks, quotation marks or Unicode form. */
  status: "exact" | "normalized";
  /** Whether the file is still the one that was indexed. "unknown" means that it could not be read. */
  file: "current" | "changed" | "missing" | "unknown";
  section: string[];
  /** The complete blocks that contain the quote, so that its context can be checked. */
  passage: string;
}

export interface VerifyResponse {
  status: "exact" | "normalized" | "not_found";
  matches: QuoteMatch[];
  coverage: ReturnType<Store["coverage"]>;
}

const WORD_BREAK = String.raw`-[^\S\n]*\n\s*`;
const QUOTATION_MARKS = [`"“”„«»`, `'‘’‚`];

/**
 * Builds a pattern that tolerates layout differences and nothing else. It never matches part of a
 * word or of a number: "500" is not a quote of "1.500", nor "20" of "-20".
 */
export function quotePattern(quote: string): RegExp {
  const text = quote.normalize("NFC").trim();
  if (!/[\p{L}\p{N}]/u.test(text)) throw new UserError("The quote must contain letters or numbers");

  const tokens = text.match(/(?<=\p{L})-[^\S\n]*\n\s*(?=\p{L})|\s+|[^]/gu)!;
  let pattern = "";
  tokens.forEach((token, index) => {
    const marks = QUOTATION_MARKS.find((group) => group.includes(token));
    if (token.length > 1 && token.startsWith("-")) pattern += String.raw`(?:-\s*)?`;
    else if (/^\s/.test(token)) pattern += String.raw`\s+`;
    else if (marks) pattern += `[${marks}]`;
    else pattern += token.replace(/[\\^$.*+?()[\]{}|/]/, String.raw`\$&`);
    const next = tokens[index + 1] ?? "";
    // The document may break the word, or a compound such as "franco-alemán", at the end of a line.
    if (/\p{L}/u.test(token) && /^\p{L}/u.test(next)) pattern += `(?:${WORD_BREAK})?`;
    else if (token === "-" && /^\p{L}/u.test(next)) pattern += String.raw`(?:[^\S\n]*\n\s*)?`;
  });

  // Looking ahead first avoids checking what comes before at every position of the document.
  let before = /^[\p{L}\p{N}]/u.test(text) ? `(?=${tokens[0]})` : "";
  let after = "";
  if (/^[\p{L}\p{N}]/u.test(text)) before += String.raw`(?<![\p{L}\p{N}\p{M}])`;
  if (/^\p{L}/u.test(text)) before += String.raw`(?<!\p{L}${WORD_BREAK})`;
  if (/^\p{N}/u.test(text)) before += String.raw`(?<!\p{N}[.,'\u00a0\u2009\u202f])(?<!(?:^|[^\p{L}\p{N}])[-+−±])`;
  if (/[\p{L}\p{N}]$/u.test(text)) after += String.raw`(?![\p{L}\p{N}\p{M}])`;
  if (/\p{L}$/u.test(text)) after += String.raw`(?!${WORD_BREAK}\p{L})`;
  if (/\p{N}$/u.test(text)) after += String.raw`(?![.,'\u00a0\u2009\u202f]\p{N})`;
  return new RegExp(before + pattern + after, "gu");
}

async function fileState(project: Project, path: string, sha256: string): Promise<QuoteMatch["file"]> {
  try {
    const current = createHash("sha256").update(await readFile(join(project.root, path))).digest("hex");
    return current === sha256 ? "current" : "changed";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unknown";
  }
}

/** Looks for a quote in the text of the index. It uses no models. */
export async function verifyQuote(project: Project, store: Store, quote: string, path?: string): Promise<VerifyResponse> {
  const pattern = quotePattern(quote);
  if (path !== undefined && !store.documents().some((document) => document.path === path)) {
    throw new UserError(`Not an indexed file: ${path}`);
  }
  const matches: QuoteMatch[] = [];
  for (const document of store.documentBlocks(path)) {
    const starts: number[] = [];
    let text = "";
    for (const block of document.blocks) {
      if (text) text += "\n";
      starts.push(text.length);
      text += block.text.normalize("NFC");
    }
    for (const match of text.matchAll(pattern)) {
      const end = match.index + match[0].length;
      const first = starts.findLastIndex((start) => start <= match.index);
      const last = starts.findLastIndex((start) => start < end);
      const block = document.blocks[first]!;
      const lineOf = (offset: number, index: number) =>
        document.blocks[index]!.firstLine! + text.slice(starts[index], offset).split("\n").length - 1;
      matches.push({
        path: document.path,
        sha256: document.sha256,
        status: match[0] === quote.trim() ? "exact" : "normalized",
        file: "unknown",
        section: store.sectionOf(document.id, first),
        passage: document.blocks.slice(first, last + 1).map((item) => item.text).join("\n"),
        ...(block.page !== null && { page: block.page }),
        ...(block.paragraph !== null && { paragraphs: [block.paragraph, document.blocks[last]!.paragraph!] as [number, number] }),
        ...(block.firstLine !== null && { lines: [lineOf(match.index, first), lineOf(end, last)] as [number, number] }),
      });
    }
  }
  const states = new Map<string, QuoteMatch["file"]>();
  for (const match of matches) {
    if (!states.has(match.path)) states.set(match.path, await fileState(project, match.path, match.sha256));
    match.file = states.get(match.path)!;
  }
  const status = matches.some((match) => match.status === "exact") ? "exact" : matches.length ? "normalized" : "not_found";
  return { status, matches, coverage: store.coverage() };
}
