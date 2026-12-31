import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { parse as parseYaml } from "yaml";
import { download, EMBEDDER, embedPending, RERANKER } from "../src/models.ts";
import { loadProject } from "../src/project.ts";
import { rateScore, search } from "../src/search.ts";
import { Store } from "../src/store.ts";
import { sync } from "../src/sync.ts";
import { corpus, createProject, modelCache, repo } from "./helpers.ts";

const options = { topK: 6, maxTokens: 3000, rerank: true };
const flat = (text: string) => text.replace(/\s+/g, " ");

function useDataDir(t: { after: (fn: () => void) => void }, home: string) {
  const names = ["HOME", "LOCALAPPDATA", "XDG_DATA_HOME"];
  const saved = names.map((name) => process.env[name]);
  for (const name of names) process.env[name] = home;
  t.after(() => names.forEach((name, i) => (saved[i] === undefined ? delete process.env[name] : (process.env[name] = saved[i]))));
}

test("search meets its goals on the evaluation set", async (t) => {
  const { base, root, dataHome, write } = createProject(t);
  useDataDir(t, dataHome);
  cpSync(corpus, join(root, "docs"), { recursive: true });
  write("quodix.config.json", JSON.stringify({ project_name: "eval", knowledge_dirs: ["docs"] }));
  const store = new Store(join(base, "index"));
  try {
    await sync(loadProject(root), store);
    await embedPending(store);
    // The "final" questions are reserved for the final measurement.
    const { questions } = parseYaml(readFileSync(join(repo, "eval", "questions.yaml"), "utf8"));
    const tuning = questions.filter((q: any) => q.split === "tuning");
    const answerable = tuning.filter((q: any) => q.answerable).length;
    const misses: string[] = [];
    const falseAlarms: string[] = [];
    const undetected: string[] = [];
    for (const { id, question, evidence, answerable: hasAnswer } of tuning) {
      const { results, evidence: level, warnings } = await search(store, question, options);
      assert.deepEqual(warnings, []);
      if (!hasAnswer) {
        if (level === "strong") undetected.push(id);
        continue;
      }
      if (level !== "strong") falseAlarms.push(id);
      const found = evidence.every(({ path, quote, pages, lines }: any) => results.some((hit) =>
        hit.path === `docs/${path}` && flat(hit.text).includes(quote)
        && (!pages || pages.includes(hit.page)) && (!lines || (hit.lines![0] <= lines[0] && lines[0] <= hit.lines![1]))));
      if (!found) misses.push(id);
    }
    t.diagnostic(`${answerable} answerable. Missed: ${misses}. False alarms: ${falseAlarms}. Unanswerable rated strong: ${undetected}`);
    assert.ok(1 - misses.length / answerable >= 0.9);
    assert.ok(falseAlarms.length / answerable <= 0.15);
    assert.ok(1 - undetected.length / (tuning.length - answerable) >= 0.85);
    assert.deepEqual((await search(store, "preaviso", { ...options, rerank: false })).coverage,
      { indexed: 25, pending: 0, unreadable: 2, partial: 0 });
  } finally {
    store.close();
  }
});

test("the search command shows verbatim passages with their location", (t) => {
  const { run } = createProject(t, {
    "docs/manual.md": "# Manual\n\n## Errores\n\nE-4012: sobrepresión en la línea.\n\n## Batería\n\nUse una batería CR2032.",
    "docs/legal/contrato.txt": "El preaviso es de treinta días.",
  });
  run("init", "--dir", "docs");
  assert.deepEqual(run("search", "preaviso"), {
    status: 0,
    stdout: "No evidence found in the indexed documents.\n",
    stderr: 'No documents are indexed. Run "quodix sync" first.\n',
  });
  run("sync");
  const code = run("search", "E-4012");
  assert.match(code.stdout, /^Evidence: strong\. .+\n\ndocs\/manual\.md, line 5, Errores\nE-4012: sobrepresión en la línea\.\n/);
  assert.deepEqual([code.status, code.stderr], [0, ""]);
  // No shared words: only the meaning connects them.
  assert.match(run("search", "¿Qué pila lleva el equipo?").stdout, /^docs\/manual\.md, line 9, Batería$/m);
  // Filters
  const onlyContract = /^Evidence: .+\n\ndocs\/legal\/contrato\.txt, line 1\nEl preaviso es de treinta días\.\n\n$/;
  assert.match(run("search", "preaviso", "--folder", join("docs", "legal")).stdout, onlyContract);
  assert.match(run("search", "preaviso", "--type", ".TXT").stdout, onlyContract);
  assert.deepEqual(run("search", "x", "--folder", "docs/leg"), { status: 1, stdout: "", stderr: "Folder not found: docs/leg\n" });
  assert.deepEqual(run("search", "x", "--type", "xls"), { status: 1, stdout: "", stderr: "Unknown type: xls. Use pdf, docx, md, txt\n" });
  assert.equal(run("search").stderr, 'Missing question. Example: quodix search "notice period"\n');
  assert.equal(run("search", 'AND "*(').status, 0);
});

test("results respect the configured limits without cutting passages", (t) => {
  const paragraph = (n: number) => `Cláusula ${n}. ${"El proveedor entregará el informe mensual al cliente. ".repeat(14).trim()}`;
  const { write, run } = createProject(t, {
    "docs/a.md": Array.from({ length: 5 }, (_, i) => `# ${i}\n\n${paragraph(i)}`).join("\n\n"),
  });
  const passages = (retrieval: object) => {
    write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { ...retrieval, rerank: false } }));
    return run("search", "informe mensual").stdout.match(/^Cláusula.*cliente\.$/gm)?.length;
  };
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"] }));
  run("sync");
  assert.equal(passages({}), 5);
  assert.equal(passages({ top_k: 2 }), 2);
  assert.equal(passages({ max_tokens_per_response: 600 }), 2);
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { top_k: 0 } }));
  assert.equal(run("search", "x").stderr, 'quodix.config.json: "retrieval.top_k" must be a whole number from 1 to 50\n');
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { rerank: "no" } }));
  assert.equal(run("search", "x").stderr, 'quodix.config.json: "retrieval.rerank" must be true or false\n');
});

test("text search works while vectors are pending, and says so", async (t) => {
  const { base, root, write } = createProject(t, { "docs/a.md": "El preaviso es de treinta días." });
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"] }));
  const store = new Store(join(base, "index"));
  await sync(loadProject(root), store);
  const { results, coverage } = await search(store, "preaviso", { ...options, rerank: false });
  store.close();
  assert.deepEqual([results.length, coverage.pending], [1, 1]);
});

test("damaged models are removed and the search continues with exact words", (t) => {
  const { dataDir, run } = createProject(t, { "docs/a.md": "El preaviso es de treinta días." });
  run("init", "--dir", "docs");
  run("sync");
  // Replaces the link to the shared models with damaged copies.
  const models = join(dataDir, "models");
  unlinkSync(models);
  for (const { name, files } of [EMBEDDER, RERANKER]) {
    for (const file of Object.keys(files)) {
      mkdirSync(dirname(join(models, name, file)), { recursive: true });
      if (file.endsWith(".onnx")) writeFileSync(join(models, name, file), "damaged");
      else cpSync(join(modelCache, name, file), join(models, name, file));
    }
  }
  const damaged = (name: string) => `The ${name} model was damaged and has been removed. Run "quodix sync" to download it again.`;
  assert.deepEqual(run("search", "preaviso"), {
    status: 0,
    stdout: "Evidence: unrated\n\ndocs/a.md, line 1\nEl preaviso es de treinta días.\n\n",
    stderr: `Only exact words were searched. ${damaged("multilingual-e5-small")}\nThe evidence was not rated. ${damaged("bge-reranker-v2-m3")}\n`,
  });
  // A search never downloads a model, because an agent would give up waiting.
  const missing = (name: string) => `The ${name} model has not been downloaded yet. Run "quodix sync" to download it.`;
  assert.equal(run("search", "preaviso").stderr,
    `Only exact words were searched. ${missing("multilingual-e5-small")}\nThe evidence was not rated. ${missing("bge-reranker-v2-m3")}\n`);
  assert.equal(existsSync(join(models, EMBEDDER.name, "onnx", "model_quantized.onnx")), false);
});

test("control characters in documents do not reach the terminal", (t) => {
  const { write, run } = createProject(t, { "docs/a.md": "preaviso \u001b[2Joculto\u009b1m" });
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { rerank: false } }));
  run("sync");
  assert.match(run("search", "preaviso").stdout, /preaviso \ufffd\[2Joculto\ufffd1m/);
});

test("a PDF with some pages without text is reported", (t) => {
  const stream = "BT /F1 12 Tf 72 700 Td (Texto legible.) Tj ET";
  const { run } = createProject(t, { "docs/a.pdf": `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R 6 0 R]/Count 2>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${stream.length}>>stream
${stream}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
6 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj
trailer<</Root 1 0 R>>
%%EOF` });
  run("init", "--dir", "docs");
  assert.equal(run("sync").stderr, "Pages without text: docs/a.pdf (2); they may be blank or have images without text\n");
  assert.equal(run("search", "legible").stderr,
    'Files not searched completely: 1. Run "quodix sync" for details.\n');
});

test("a file that another process finished downloading first is kept", async (t) => {
  const { base } = createProject(t);
  const target = join(base, "models", "fake", "model.onnx");
  // The other process creates the target while this one downloads. A folder makes the rename fail on every system.
  const server = createServer((_, response) => {
    mkdirSync(join(target, "in-use"), { recursive: true });
    response.end("content");
  }).listen(0);
  t.after(() => server.close());
  const url = `http://localhost:${(server.address() as AddressInfo).port}`;
  const sha256 = createHash("sha256").update("content").digest("hex");
  await download({ name: "fake", url, files: { "model.onnx": sha256 } }, join(base, "models"));
  assert.deepEqual(readdirSync(join(base, "models", "fake")), ["model.onnx"]);
});

test("abandoned downloads are deleted, but not the ones in progress", async (t) => {
  const { base } = createProject(t);
  const folder = join(base, "models", "fake");
  mkdirSync(folder, { recursive: true });
  for (const name of ["model.onnx.1.part", "model.onnx.2.part", "other.txt"]) writeFileSync(join(folder, name), "x");
  const hourAgo = new Date(Date.now() - 3_600_000);
  for (const name of ["model.onnx.1.part", "other.txt"]) utimesSync(join(folder, name), hourAgo, hourAgo);
  const server = createServer((_, response) => response.end("content")).listen(0);
  t.after(() => server.close());
  const url = `http://localhost:${(server.address() as AddressInfo).port}`;
  await download({ name: "fake", url, files: { "model.onnx": createHash("sha256").update("content").digest("hex") } }, join(base, "models"));
  assert.deepEqual(readdirSync(folder).sort(), ["model.onnx", "model.onnx.2.part", "other.txt"]);
});

test("a model file with a wrong checksum is discarded", async (t) => {
  const { base } = createProject(t);
  const models = join(base, "models");
  const server = createServer((_, response) => response.end("tampered")).listen(0);
  t.after(() => server.close());
  const url = `http://localhost:${(server.address() as AddressInfo).port}`;
  await assert.rejects(download({ name: "fake", url, files: { "model.onnx": "0".repeat(64) } }, models),
    { message: "Could not download the fake model: the file does not match its expected checksum" });
  assert.deepEqual(readdirSync(join(models, "fake")), []);
});

test("scores are rated from the neutral point of the reranker", () => {
  assert.deepEqual([3, 0, -0.01, -5, -5.01].map(rateScore), ["strong", "strong", "weak", "weak", "none"]);
});

test("a large top_k returns every passage but rates only the first ones", (t) => {
  const { write, run } = createProject(t, {
    "docs/a.md": Array.from({ length: 9 }, (_, i) => `# Cláusula ${i}\n\nEl preaviso número ${i} es de ${i} días.`).join("\n\n"),
  });
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { top_k: 9 } }));
  run("sync");
  const { stdout, stderr } = run("search", "preaviso");
  assert.equal(stderr, "The evidence was rated with the first 6 passages only.\n");
  assert.match(stdout, /^Evidence: (strong|weak)/);
  assert.equal(new Set(stdout.match(/preaviso número \d/g)).size, 9);
});
