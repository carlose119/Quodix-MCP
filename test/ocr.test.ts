import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync, unlinkSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { OCR } from "../src/models.ts";
import { parseDocument, scannedBlocks } from "../src/parse.ts";
import { loadProject } from "../src/project.ts";
import { Store } from "../src/store.ts";
import { sync } from "../src/sync.ts";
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

test("words of a scan keep their order, except when there are columns", () => {
  const item = (text: string, x: number, y: number, width: number, height: number) => ({ text, x, y, width, height });
  // Real positions: "un" has no tall letters, so its top is lower than the rest of its line.
  const textItems = [
    item("primera del libro: si no encontramos", 99, 149, 250, 9), item("un", 99, 170, 13, 6), item("culpable de las", 116, 167, 74, 12),
    item("cosas", 194, 170, 30, 9), item("paces de responsabilizar", 99, 184, 120, 12), item("a", 225, 188, 5, 6), item("un", 233, 188, 13, 6),
    item("animal.", 250, 185, 50, 12), item("El miedo", 114, 203, 48, 9),
  ] as never[];
  const text = scannedBlocks({ pageNum: 1, width: 495, textItems, blocks: [] }).map((block) => block.text);
  assert.deepEqual(text, ["primera del libro: si no encontramos\nun culpable de las cosas\npaces de responsabilizar a un animal.", "El miedo"]);
  // The same words are not a table, even if LiteParse says so.
  const table = [{ kind: "table", rows: [[{ text: "un" }]], textItemIndices: [] }] as never[];
  assert.equal(scannedBlocks({ pageNum: 1, width: 495, textItems, blocks: table }).length, 2);
  const title = [item("Un título que ocupa", 40, 60, 400, 10), item("dos renglones de ancho", 40, 75, 400, 10)];
  const columns = Array.from({ length: 6 }, (_, i) => [item("izquierda", 40, 100 + i * 15, 180, 10), item("derecha", 260, 100 + i * 15, 180, 10)]).concat([title]).flat() as never[];
  const column = (value: string, x: number) => ({ kind: "paragraph", text: value, bbox: { x, y: 100, width: 180, height: 90 }, textItemIndices: [] });
  const blocks = [column("izquierda", 40), column("derecha", 260)] as never[];
  assert.deepEqual(scannedBlocks({ pageNum: 1, width: 495, textItems: columns, blocks }).map((block) => block.text), ["izquierda", "derecha"]);
});

test("scans are read after the text of all the documents", async (t) => {
  const { base, root, dataHome, write } = createProject(t, { "docs/z.md": "Texto." });
  write("quodix.config.json", CONFIG);
  cpSync(RECEIPT, join(root, "docs", "a.pdf"));
  const names = ["HOME", "LOCALAPPDATA", "XDG_DATA_HOME"];
  const saved = names.map((name) => process.env[name]);
  for (const name of names) process.env[name] = dataHome;
  const store = new Store(join(base, "index"));
  const order: string[] = [];
  const replace = store.replaceDocument.bind(store);
  store.replaceDocument = (path, ...rest) => { order.push(path); replace(path, ...rest); };
  try {
    const { added, updated } = await sync(loadProject(root), store);
    assert.deepEqual([order, added.length, updated], [["docs/a.pdf", "docs/z.md", "docs/a.pdf"], 2, []]);
    assert.equal(store.documents()[0]!.ocrPending, false);
    // A scan that changes keeps its last text until the new one is complete.
    order.length = 0;
    writeFileSync(join(root, "docs", "a.pdf"), Buffer.concat([readFileSync(RECEIPT), Buffer.from("\n")]));
    assert.deepEqual([(await sync(loadProject(root), store)).updated, order], [["docs/a.pdf"], ["docs/a.pdf"]]);
    assert.equal(store.documents()[0]!.unreadable, null);
  } finally {
    store.close();
    names.forEach((name, i) => (saved[i] === undefined ? delete process.env[name] : (process.env[name] = saved[i])));
  }
});

test("contact details are found by what they are", (t) => {
  const { write, run } = createProject(t, {
    "docs/cv.md": "# Marta Ejemplo\n\nLima · +51 412 555 01 01 · marta@ejemplo.example",
    "docs/otro.md": "# Manual\n\nEl sistema electrónico controla la apertura.",
  });
  write("quodix.config.json", CONFIG);
  run("sync");
  assert.match(run("search", "¿Cual es mi correo electronico?").stdout, /^Evidence: unrated\n\ndocs\/cv\.md/);
  assert.match(run("search", "telefono").stdout, /^Evidence: unrated\n\ndocs\/cv\.md/);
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
