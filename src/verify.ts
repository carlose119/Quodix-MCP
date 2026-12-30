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
const SIGN = "[-+−±–]";
/** A complete number, with its sign, currency symbol and separators: "1.500", "-$20", "1 500" or "1/2". */
const NUMBER = new RegExp(
  String.raw`(?:(?<![\p{L}\p{N}])${SIGN}(?:\p{Sc}\s?)?)?`
    + String.raw`(?:\p{N}{1,3}(?:\s\p{N}{3}(?!\p{N}))+|\p{N}+)(?:[.,'’/\u00a0\u2009\u202f]\p{N}+)*`,
  "gu",
);
const QUOTATION_MARKS = [`"“”„«»`, `'‘’‚`];

/** Tolerates layout differences and nothing else. It never matches part of a word. */
function quotePattern(quote: string): RegExp {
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
  if (/[\p{L}\p{N}]$/u.test(text)) after += String.raw`(?![\p{L}\p{N}\p{M}])`;
  if (/\p{L}$/u.test(text)) after += String.raw`(?!${WORD_BREAK}\p{L})`;
  return new RegExp(before + pattern + after, "gu");
}

/**
 * Finds every place where a normalized (NFC) text contains the quote. A quote that cuts a number is
 * not one: neither "500" nor ".500" is in "1.500", "10." is not in "10.000", and "20" is not in "-20".
 */
export function findQuote(text: string, quote: string): { start: number; end: number }[] {
  const found = [...text.matchAll(quotePattern(quote))].map(({ 0: match, index }) => ({ start: index, end: index + match.length }));
  if (!found.length) return found;
  const numbers = [...text.matchAll(NUMBER)].map(({ 0: match, index }) => ({ start: index, end: index + match.length }));
  const startsWithSign = new RegExp(`^${SIGN}`).test(quote.trim());
  let next = 0;
  return found.filter(({ start, end }) => {
    // The dash of "10-20" is not the sign of a negative number.
    if (startsWithSign && /[\p{L}\p{N}]$/u.test(text.slice(Math.max(0, start - 2), start))) return false;
    while (next < numbers.length && numbers[next]!.end <= start) next++;
    for (let i = next; i < numbers.length && numbers[i]!.start < end; i++) {
      if (numbers[i]!.start < start || numbers[i]!.end > end) return false;
    }
    return true;
  });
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
    for (const { start, end } of findQuote(text, quote)) {
      const first = starts.findLastIndex((offset) => offset <= start);
      const last = starts.findLastIndex((offset) => offset < end);
      const block = document.blocks[first]!;
      const lineOf = (offset: number, index: number) =>
        document.blocks[index]!.firstLine! + text.slice(starts[index], offset).split("\n").length - 1;
      matches.push({
        path: document.path,
        sha256: document.sha256,
        status: text.slice(start, end) === quote.trim() ? "exact" : "normalized",
        file: "unknown",
        section: store.sectionOf(document.id, first),
        passage: document.blocks.slice(first, last + 1).map((item) => item.text).join("\n"),
        ...(block.page !== null && { page: block.page }),
        ...(block.paragraph !== null && { paragraphs: [block.paragraph, document.blocks[last]!.paragraph!] as [number, number] }),
        ...(block.firstLine !== null && { lines: [lineOf(start, first), lineOf(end, last)] as [number, number] }),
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
