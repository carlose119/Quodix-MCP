import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync, unlinkSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { OCR } from "../src/models.ts";
import { parseDocument } from "../src/parse.ts";
import { pageRanges } from "../src/terminal.ts";
import { corpus, createProject, modelCache } from "./helpers.ts";

const CONFIG = JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { rerank: false } });
const RECEIPT = join(corpus, "legal", "nebula", "recibo-escaneado.pdf");

test("scanned pages are read, searched and verified with a warning about their origin", (t) => {
  const { root, write, run } = createProject(t);
  write("quodix.config.json", CONFIG);
  cpSync(RECEIPT, join(root, "docs", "recibo.pdf"));
  assert.deepEqual(run("sync"), { status: 0, stdout: "1 added, 0 updated, 0 removed, 0 unchanged\n", stderr: "" });
  assert.match(run("search", "¿Cuánto pagó Nébula en abril?").stdout, /docs\/recibo\.pdf, page 1, read from an image[^]*USD 18\.350 el 9 de abril de 2026/);
  assert.match(run("verify", "abonó USD 18.350").stdout, /^Found: the quote is exact\.\n\ndocs\/recibo\.pdf, page 1, read from an image/);
  assert.equal(run("verify", "abonó USD 18.351").status, 1);
  // Not read again when nothing changes.
  assert.equal(run("sync").stdout, "0 added, 0 updated, 0 removed, 1 unchanged\n");
});

test("pages that have text are never read as images", async () => {
  const path = "legal/nebula/contrato-marco-servicios.pdf";
  const { blocks } = await parseDocument(path, readFileSync(join(corpus, path)), () => assert.fail("OCR was requested"));
  assert.ok(blocks.length && blocks.every((block) => !block.ocr));
});

test("a failure while reading an image keeps the text of the other pages", async () => {
  const path = "legal/nebula/contrato-marco-servicios.pdf";
  const native = await parseDocument(path, readFileSync(join(corpus, path)));
  const stream = "BT /F1 12 Tf 72 700 Td (Texto legible.) Tj ET";
  const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 6 0 R]/Count 2>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${stream.length}>>stream\n${stream}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n6 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`;
  const { blocks, emptyPages, ocrError } = await parseDocument("a.pdf", Buffer.from(pdf), async () => { throw new Error("broken"); });
  assert.deepEqual([blocks.map((block) => block.text), emptyPages, ocrError], [["Texto legible."], [2], "broken"]);
  assert.equal(native.ocrError, undefined);
});

test("images are read by the next sync when the languages could not be downloaded", (t) => {
  const { root, dataDir, write, run } = createProject(t);
  write("quodix.config.json", CONFIG);
  cpSync(RECEIPT, join(root, "docs", "recibo.pdf"));
  // A file in the place of the folder makes the download fail without using the network.
  const models = join(dataDir, "models");
  unlinkSync(models);
  mkdirSync(models);
  for (const name of ["multilingual-e5-small"]) cpSync(join(modelCache, name), join(models, name), { recursive: true });
  writeFileSync(join(models, OCR.name), "");
  const failed = run("sync");
  // An unchanged document is not processed again while the languages are missing.
  assert.equal(run("sync").stdout, "0 added, 0 updated, 0 removed, 1 unchanged\n");
  assert.match(failed.stderr, /The pages that are images were not read\. .*\nRun "quodix sync" again to read them\.\n/);
  assert.match(run("doctor").stdout, /^warning Images: 1 files have pages that were not read yet\. Run "quodix sync"\.$/m);
  rmSync(join(models, OCR.name));
  cpSync(join(modelCache, OCR.name), join(models, OCR.name), { recursive: true });
  assert.equal(run("sync").stdout, "0 added, 1 updated, 0 removed, 0 unchanged\n");
  assert.equal(run("verify", "abonó USD 18.350").status, 0);
});

test("consecutive pages are shown as ranges", () => {
  assert.equal(pageRanges([1, 2, 3, 5, 7, 8]), "1-3, 5, 7-8");
  assert.equal(pageRanges([4]), "4");
});

test("eval finds evidence that is in a heading", (t) => {
  const { write, run } = createProject(t, {
    "docs/cv.md": "# Servicio Tributario, Mayo 2011 – Noviembre 2014\n\nDesarrollo de sistemas para la institución.",
    "q.yaml": "questions:\n  - question: ¿Cuándo trabajé en el servicio tributario?\n    evidence:\n      - path: docs/cv.md\n        quote: Mayo 2011 – Noviembre 2014\n",
  });
  write("quodix.config.json", CONFIG);
  run("sync");
  assert.match(run("eval", "q.yaml").stdout, /Evidence found: 1 of 1 \(100%\)/);
});
