import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import mammoth from "mammoth";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export const evalDir = fileURLToPath(new URL("../", import.meta.url));
export const corpusDir = `${evalDir}corpus/`;

const pdfjsDir = fileURLToPath(new URL("../node_modules/pdfjs-dist/", import.meta.url)).replaceAll("\\", "/");

export const openPdf = (data) =>
  getDocument({ data: new Uint8Array(data), standardFontDataUrl: `${pdfjsDir}standard_fonts/`, verbosity: 0 }).promise;

// Returns text units: one per PDF page, one per text line, or one for a whole DOCX.
export async function extractUnits(path) {
  const data = await readFile(corpusDir + path);
  if (path.endsWith(".pdf")) {
    const pdf = await openPdf(data);
    const units = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      units.push(items.map((i) => i.str + (i.hasEOL ? "\n" : "")).join(""));
    }
    return units;
  }
  if (path.endsWith(".docx")) return [(await mammoth.extractRawText({ buffer: data })).value];
  return data.toString("utf8").split("\n");
}

// Joins words split at a line end, then removes layout differences only.
export const normalize = (text) =>
  text
    .normalize("NFC")
    .replace(/(\p{L})-\s*\n\s*(\p{L})/gu, "$1$2")
    .replace(/[«»“”"]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

export const contains = (text, quote) => {
  const haystack = normalize(text);
  const needle = normalize(quote);
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    const before = haystack[at - 1] ?? " ";
    const after = haystack[at + needle.length] ?? " ";
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) return true;
  }
  return false;
};
