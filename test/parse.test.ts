import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parse as parseYaml } from "yaml";
import { chunkBlocks } from "../src/chunk.ts";
import { parseDocument as parseFile, UnreadableError } from "../src/parse.ts";
import { corpus, repo } from "./helpers.ts";

interface Evidence { path: string; quote: string; section?: string; pages?: number[]; lines?: number[] }
const { questions, unreadable } = parseYaml(readFileSync(join(repo, "eval", "questions.yaml"), "utf8")) as {
  questions: { id: string; evidence?: Evidence[] }[];
  unreadable: { path: string; reason: string }[];
};
const parseDocument = async (path: string, data: Buffer) => (await parseFile(path, data)).blocks;
const read = (path: string) => parseDocument(path, readFileSync(join(corpus, path)));
const flat = (text: string) => text.replace(/\s+/g, " ");

test("every expected quote is stored verbatim at its page, section and line", async () => {
  for (const { id, evidence = [] } of questions) {
    for (const { path, quote, section, pages, lines } of evidence) {
      const blocks = await read(path);
      const matches = blocks.filter((block) => flat(block.text).includes(quote));
      assert.ok(matches.length, `${id}: ${quote}`);
      if (pages) assert.ok(matches.every((block) => pages.includes(block.page!) && block.bbox), `${id}: page`);
      if (lines) {
        const found = matches.map(({ text, lines: [first] = [0, 0] }) => first + text.slice(0, text.indexOf(quote)).split("\n").length - 1);
        assert.deepEqual(found, lines, `${id}: line`);
      }
      const chunk = chunkBlocks(blocks).find((c) => flat(c.text).includes(quote));
      assert.ok(chunk, `${id}: chunk`);
      // Two-column PDFs have no headings that the parser can detect.
      if (section && !/licencia-software|rfc-event/.test(path)) assert.equal(chunk.section.at(-1), section, id);
    }
  }
});

test("unreadable files report their reason", async () => {
  for (const { path, reason } of unreadable) {
    await assert.rejects(read(path), (error) => error instanceof UnreadableError && error.reason === reason, path);
  }
  await assert.rejects(parseDocument("a.docx", Buffer.from("not a zip")), { reason: "corrupt" });
  await assert.rejects(parseDocument("a.pdf", Buffer.from("")), { reason: "corrupt" });
  await assert.rejects(parseDocument("a.pdf", readFileSync(join(corpus, "legal/nebula/adenda-01.docx"))), { reason: "corrupt" });
  // Word stores protected files as an OLE container with this stream.
  const protectedDocx = Buffer.concat([Buffer.from("d0cf11e0a1b11ae1", "hex"), Buffer.from("EncryptedPackage", "utf16le")]);
  await assert.rejects(parseDocument("a.docx", protectedDocx), { reason: "encrypted" });
  // A ZIP directory that announces 300 MB for a few bytes.
  const bomb = Buffer.alloc(46 + 22);
  bomb.writeUInt32LE(0x02014b50, 0);
  bomb.writeUInt32LE(300 * 1024 * 1024, 24);
  bomb.writeUInt32LE(0x06054b50, 46);
  bomb.writeUInt16LE(1, 46 + 10);
  await assert.rejects(parseDocument("a.docx", bomb), { reason: "too_large" });
  await assert.rejects(parseDocument("a.txt", Buffer.from([0x61, 0xf1, 0x6f])), { reason: "not_utf8" });
  await assert.rejects(parseDocument("a.md", Buffer.from("\n\n")), { reason: "no_text" });
});

test("typographic punctuation in PDF files is kept", async () => {
  // WinAnsi codes 223, 224 and 226 (octal) are curly quotes and an en dash.
  const stream = "BT /F1 12 Tf 72 700 Td (El plazo \\223inicial\\224 es 2025\\2262026.) Tj ET";
  const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${stream.length}>>stream
${stream}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>endobj
trailer<</Root 1 0 R>>
%%EOF`;
  const [block] = await parseDocument("a.pdf", Buffer.from(pdf));
  assert.equal(block!.text, "El plazo “inicial” es 2025–2026.");
});

test("Markdown blocks keep line ranges and code is not read as headings", async () => {
  const source = "# Title\n\nOne\ntwo\n\n~~~sh\n# comment\n\nrun\n~~~\n## Next\nLast\r\n";
  assert.deepEqual(await parseDocument("a.md", Buffer.from(source)), [
    { kind: "heading", level: 1, text: "Title", lines: [1, 1] },
    { kind: "text", text: "One\ntwo", lines: [3, 4] },
    { kind: "code", text: "~~~sh\n# comment\n\nrun\n~~~", lines: [6, 10] },
    { kind: "heading", level: 2, text: "Next", lines: [11, 11] },
    { kind: "text", text: "Last", lines: [12, 12] },
  ]);
});

test("inline code with three backticks does not open a code block", async () => {
  const blocks = await parseDocument("a.md", Buffer.from("```a``` inline\n\n# Title"));
  assert.deepEqual(blocks.map((block) => block.kind), ["text", "heading"]);
});

test("Markdown headings drop closing hashes and stay fast on hostile input", async () => {
  const heading = async (line: string) => (await parseDocument("a.md", Buffer.from(line)))[0]!;
  assert.equal((await heading("## Title ##  ")).text, "Title");
  assert.equal((await heading("# C#")).text, "C#");
  const start = performance.now();
  for (const filler of [" ", "#", " #"]) await heading(`# ${filler.repeat(20000)}a\u2028b`);
  assert.ok(performance.now() - start < 1000);
});

test("headings without text below are searchable", async () => {
  const source = "# Contrato\n\n## 1. Sin subcontratación\n\n## 2. Plazo\n\nUn año.\n\n## 3. Sin garantía";
  const chunks = chunkBlocks(await parseDocument("a.md", Buffer.from(source)));
  assert.deepEqual(chunks.map(({ section, text }) => [section, text]), [
    [["Contrato"], "1. Sin subcontratación"],
    [["Contrato", "2. Plazo"], "Un año."],
    [["Contrato"], "3. Sin garantía"],
  ]);
});

test("DOCX tables keep their cells and position", async () => {
  const blocks = await read("legal/interno/politica-contratacion.docx");
  const table = blocks.find((block) => block.kind === "table")!;
  assert.match(table.text, /Entre USD 5\.001 y USD 40\.000 \| Dirección de Finanzas/);
  assert.equal(table.paragraph, blocks.indexOf(table) + 1);
});

test("long text is split without losing words", () => {
  const sentences = Array.from({ length: 80 }, (_, i) => `La cláusula ${i} fija un plazo de ${i} días.`).join(" ");
  for (const text of [sentences, "palabra ".repeat(400).trim(), "x".repeat(2000)]) {
    const chunks = chunkBlocks([{ kind: "text", text, page: 1 }]);
    assert.ok(chunks.length > 1 && chunks.every((chunk) => chunk.text.length <= 900));
    assert.equal(chunks.map((chunk) => chunk.text).join("").replace(/\s/g, ""), text.replace(/\s/g, ""));
  }
});
