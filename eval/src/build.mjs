// Generates corpus/, questions.yaml and quotes.yaml from the sources in this directory.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import * as docx from "docx";
import PDFDocument from "pdfkit";
import { stringify } from "yaml";
import legal from "./legal.mjs";
import technical from "./technical.mjs";
import { questions, quotes } from "./cases.mjs";
import { contains, corpusDir, evalDir, extractUnits, openPdf } from "./extract.mjs";

const FIXED_DATE = new Date("2026-01-01T00:00:00Z");
const documents = [...legal, ...technical];

// Parses the small Markdown subset used by the sources.
function parse(markdown) {
  const blocks = [];
  let code = null;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("~~~")) {
      if (code) blocks.push({ type: "code", text: code.join("\n") });
      code = code ? null : [];
    } else if (code) code.push(line);
    else if (line.startsWith("#")) {
      const level = line.match(/^#+/)[0].length;
      blocks.push({ type: "heading", level, text: line.slice(level + 1) });
    } else if (line.startsWith("|")) {
      if (/^[|-]+$/.test(line)) continue;
      const row = line.slice(1, -1).split("|").map((cell) => cell.trim());
      if (blocks.at(-1)?.type === "table") blocks.at(-1).rows.push(row);
      else blocks.push({ type: "table", rows: [row] });
    } else if (line.startsWith("- ")) blocks.push({ type: "item", text: line.slice(2) });
    else if (line.trim()) blocks.push({ type: "paragraph", text: line });
  }
  return blocks;
}

function drawTable(pdf, rows) {
  const left = pdf.page.margins.left;
  const width = (pdf.page.width - left - pdf.page.margins.right) / rows[0].length;
  rows.forEach((row, index) => {
    pdf.font(index ? "Helvetica" : "Helvetica-Bold").fontSize(9.5);
    const height = Math.max(...row.map((cell) => pdf.heightOfString(cell, { width: width - 10 }))) + 10;
    if (pdf.y + height > pdf.page.height - pdf.page.margins.bottom) pdf.addPage();
    const top = pdf.y;
    row.forEach((cell, column) => {
      pdf.rect(left + column * width, top, width, height).lineWidth(0.5).stroke("#888888");
      pdf.fillColor("black").text(cell, left + column * width + 5, top + 5, { width: width - 10 });
    });
    pdf.x = left;
    pdf.y = top + height;
  });
  pdf.moveDown(0.8);
}

// Wraps text and splits long words at line ends, as in typeset contracts.
function wrapWithHyphens(pdf, text, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (pdf.widthOfString(candidate) <= width) {
      line = candidate;
      continue;
    }
    const breaks = /^\p{L}{9,}/u.test(word)
      ? [...word.matchAll(/[aeiouáéíóú](?=[bcdfgjklmnpqrstvz][aeiouáéíóú]\p{L}{2})/gu)].map((m) => m.index + 1).filter((i) => i > 1)
      : [];
    const cut = breaks.findLast((i) => pdf.widthOfString(`${line} ${word.slice(0, i)}-`) <= width);
    lines.push(cut ? `${line} ${word.slice(0, cut)}-` : line);
    line = cut ? word.slice(cut) : word;
  }
  return [...lines, line].join("\n");
}

function renderPdf({ body, layout, unreadable }) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: "A4",
      margins: { top: 80, bottom: 80, left: 72, right: 72 },
      bufferPages: true,
      info: { Title: body.split("\n")[0].slice(2), CreationDate: FIXED_DATE, ModDate: FIXED_DATE },
      ...(unreadable === "encrypted" && { userPassword: "quodix", ownerPassword: "quodix-owner" }),
    });
    const chunks = [];
    pdf.on("data", (chunk) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);

    const blocks = parse(body);
    if (layout === "columns") {
      const [title, ...rest] = blocks;
      pdf.font("Helvetica-Bold").fontSize(16).text(title.text).moveDown();
      const columnGap = 24;
      const columnWidth = (pdf.page.width - 144 - columnGap) / 2;
      pdf.font("Helvetica").fontSize(10.5);
      const text = rest.map((b) =>
        b.type === "heading" ? b.text.toUpperCase() : wrapWithHyphens(pdf, b.text, columnWidth - 1)).join("\n\n");
      pdf.text(text, { columns: 2, columnGap, lineGap: 2,
        height: pdf.page.height - pdf.y - 80 });
    } else {
      for (const block of blocks) {
        if (block.type === "table") drawTable(pdf, block.rows);
        else if (block.type === "heading") {
          if (pdf.y > pdf.page.height - 150) pdf.addPage();
          pdf.font("Helvetica-Bold").fontSize(block.level === 1 ? 17 : 12.5).text(block.text).moveDown(0.5);
        } else {
          const text = block.type === "item" ? `• ${block.text}` : block.text;
          pdf.font("Helvetica").fontSize(11).text(text, { align: "justify", lineGap: 2 }).moveDown(0.7);
        }
      }
    }

    const { count } = pdf.bufferedPageRange();
    for (let page = 0; page < count; page++) {
      pdf.switchToPage(page);
      pdf.page.margins.bottom = 0;
      pdf.font("Helvetica").fontSize(8).fillColor("#555555")
        .text("Documento ficticio", 72, 40, { lineBreak: false })
        .text(`Página ${page + 1} de ${count}`, 72, pdf.page.height - 45, { lineBreak: false });
    }
    pdf.end();
  });
}

// Turns a normal PDF into a single image, like a scan without OCR.
async function rasterize(source) {
  const page = await (await openPdf(source)).getPage(1);
  const viewport = page.getViewport({ scale: 1.5 });
  const canvas = createCanvas(viewport.width, viewport.height);
  await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
  const image = canvas.toBuffer("image/jpeg", 70);
  return new Promise((resolve) => {
    const pdf = new PDFDocument({ size: "A4", margin: 0, info: { CreationDate: FIXED_DATE, ModDate: FIXED_DATE } });
    const chunks = [];
    pdf.on("data", (chunk) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.image(image, 0, 0, { width: pdf.page.width });
    pdf.end();
  });
}

function renderDocx({ body }) {
  const { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, WidthType } = docx;
  const children = parse(body).map((block) => {
    if (block.type === "heading") {
      return new Paragraph({ text: block.text, heading: block.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2 });
    }
    if (block.type === "table") {
      return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: block.rows.map((row) => new TableRow({
          children: row.map((cell) => new TableCell({ children: [new Paragraph(cell)] })),
        })),
      });
    }
    return new Paragraph({ text: block.text, ...(block.type === "item" && { bullet: { level: 0 } }) });
  });
  return Packer.toBuffer(new Document({ creator: "Quodix", sections: [{ children }] }));
}

async function render(document) {
  if (document.path.endsWith(".docx")) return renderDocx(document);
  if (!document.path.endsWith(".pdf")) return `${document.body}\n`;
  const pdf = await renderPdf(document);
  if (document.unreadable === "no_text") return rasterize(pdf);
  if (document.unreadable === "corrupt") return pdf.subarray(0, 200);
  return pdf;
}

// Finds where a quote appears, so expected locations never depend on hand counting.
async function locate({ path, quote }) {
  const { body } = documents.find((d) => d.path === path);
  let section = null;
  let found = false;
  for (const block of parse(body)) {
    if (block.type === "heading") section = block.text;
    if (contains(block.rows ? block.rows.flat().join("\n") : block.text, quote)) { found = true; break; }
  }
  if (!found) throw new Error(`Quote is not in the source of ${path}: ${quote}`);

  const location = section && !path.endsWith(".txt") ? { section } : {};
  if (path.endsWith(".docx")) return location;
  const units = await extractUnits(path);
  let hits = units.flatMap((unit, i) => (contains(unit, quote) ? [i + 1] : []));
  if (!hits.length && path.endsWith(".pdf")) {
    // The quote continues on the next page: drop the footer and header between both halves.
    const clean = units.map((u) => u.replace(/Documento ficticio/g, "").replace(/Página \d+ de \d+/g, ""));
    const start = clean.findIndex((unit, i) => i + 1 < clean.length && contains(`${unit}\n${clean[i + 1]}`, quote));
    if (start >= 0) hits = [start + 1, start + 2];
  }
  if (!hits.length) throw new Error(`Quote is not in the generated ${path}: ${quote}`);
  return { ...location, [path.endsWith(".pdf") ? "pages" : "lines"]: hits };
}

await rm(corpusDir, { recursive: true, force: true });
for (const document of documents) {
  await mkdir(dirname(corpusDir + document.path), { recursive: true });
  await writeFile(corpusDir + document.path, await render(document));
}

for (const question of questions) {
  for (const evidence of question.evidence ?? []) Object.assign(evidence, await locate(evidence));
}
const unreadable = documents.filter((d) => d.unreadable).map((d) => ({ path: d.path, reason: d.unreadable }));
const header = "# Generated by src/build.mjs. Do not edit by hand.\n";
await writeFile(`${evalDir}questions.yaml`, header + stringify({ unreadable, questions }, { lineWidth: 0 }));
await writeFile(`${evalDir}quotes.yaml`, header + stringify({ quotes }, { lineWidth: 0 }));
console.log(`${documents.length} documents, ${questions.length} questions, ${quotes.length} quotes`);
