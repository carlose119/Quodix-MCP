import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parse as parseYaml } from "yaml";
import { loadProject } from "../src/project.ts";
import { Store } from "../src/store.ts";
import { sync } from "../src/sync.ts";
import { findQuote, verifyQuote } from "../src/verify.ts";
import { corpus, createProject, repo } from "./helpers.ts";

const CONFIG = JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { rerank: false } });
const load = (name: string) => parseYaml(readFileSync(join(repo, "eval", name), "utf8"));

test("evaluation quotes get the expected result and altered ones are never accepted", async (t) => {
  const { base, root, write } = createProject(t);
  write("quodix.config.json", CONFIG);
  cpSync(corpus, join(root, "docs"), { recursive: true });
  const project = loadProject(root);
  const store = new Store(join(base, "index"));
  try {
    await sync(project, store);
    for (const { id, path, quote, expected } of load("quotes.yaml").quotes) {
      const { status } = await verifyQuote(project, store, quote, `docs/${path}`);
      assert.ok(expected.includes(status), `${id}: ${status}`);
    }
    for (const { id, evidence = [] } of load("questions.yaml").questions) {
      for (const { path, quote, pages, lines, section } of evidence) {
        const { status, matches } = await verifyQuote(project, store, quote);
        const match = matches.find((item) => item.path === `docs/${path}`)!;
        assert.equal(status, "exact", id);
        assert.equal(match.file, "current");
        if (pages) assert.ok(pages.includes(match.page), `${id}: page`);
        if (lines) assert.deepEqual(match.lines, [lines[0], lines[0]], `${id}: line`);
        if (section && !/licencia-software|rfc-event/.test(path)) assert.equal(match.section.at(-1), section, id);
      }
    }
    // Both master agreements contain this clause.
    const { matches } = await verifyQuote(project, store, "Ninguna parte podrá ceder el contrato sin el consentimiento previo y escrito de la otra.");
    assert.deepEqual(matches.map(({ path, page }) => [path, page]), [
      ["docs/legal/nebula/contrato-marco-servicios.pdf", 3],
      ["docs/legal/puerto-cobalto/contrato-marco-servicios.pdf", 3],
    ]);
  } finally {
    store.close();
  }
});

test("only layout differences are tolerated", () => {
  const matches = (document: string, quote: string) => findQuote(document, quote).length > 0;
  const accepted: [string, string][] = [
    ["un plazo de\n\n  treinta días", "un plazo de treinta días"],
    ["pago automática-\nmente vencido", "pago automáticamente vencido"],
    ["pago automáticamente vencido", "pago automática-\nmente vencido"],
    ["el eje franco-\nalemán", "el eje franco-alemán"],
    ["dice «sí» y “no”", "dice \"sí\" y \"no\""],
    ["99,5 % mensual", "99,5 % mensual"],
    ["(a+b)* [x] 5$ ^\\", "(a+b)* [x] 5$ ^\\"],
    ["código E-4012", "E-4012"],
    ["entre 10-20 días", "20 días"],
    ["son 20.", "son 20"],
    ["son 20. Luego 30", "son 20."],
    ["pagará $500, neto", "$500,"],
    ["en 2025 300 casos", "300 casos"],
    ["pieza VN-3381", "3381"],
  ];
  for (const [document, quote] of accepted) assert.ok(matches(document, quote), `${quote} in ${document}`);

  const rejected: [string, string][] = [
    ["multa de 1.500 dólares", "500 dólares"],
    ["multa de 1 500 dólares", "500 dólares"],
    ["disponibilidad del 99,5 %", "5 %"],
    ["un máximo de 10.000 filas", "un máximo de 10"],
    ["un plazo de 130 días", "30 días"],
    ["de -20 a 60 °C", "20 a 60 °C"],
    ["de −20 a 60 °C", "20 a 60 °C"],
    ["es intransferible", "transferible"],
    ["es in-\ntransferible", "transferible"],
    ["pago automática-\nmente", "pago automática"],
    ["contrato 2025–2026", "contrato 2025-2026"],
    ["El plazo", "el plazo"],
    // The cut is hidden by punctuation at the edge of the quote.
    ["un máximo de 10.000 filas", "un máximo de 10."],
    ["un máximo de 10,5 filas", "un máximo de 10,"],
    ["multa de 1.500 dólares", ".500 dólares"],
    ["saldo de -$500", "$500"],
    ["saldo de -$ 500", "$ 500"],
    ["entre 10-20 días", "-20 días"],
    ["multa de 1’500 dólares", "500 dólares"],
    ["multa de 1 500 dólares", "500 dólares"],
    ["de –20 a 60 °C", "20 a 60 °C"],
    ["el 1/2 del total", "2 del total"],
    ["(1.500)", "(1"],
    ["plazo máximo", "plazo maximo"],
    ["99,5% mensual", "99,5 % mensual"],
  ];
  for (const [document, quote] of rejected) assert.ok(!matches(document, quote), `${quote} in ${document}`);
});

test("hostile documents and long quotes stay fast", () => {
  const start = performance.now();
  findQuote("1.".repeat(100_000), "1");
  assert.equal(findQuote("-1 ".repeat(100_000), "-1").length, 100_000);
  for (const filler of ["\n", " ", "a-\n", "a- "]) findQuote(filler.repeat(100_000), `a${"b".repeat(2000)} c`);
  assert.ok(performance.now() - start < 2000);
});

test("the verify command shows where the quote is and whether the file changed", (t) => {
  const { root, write, run } = createProject(t, {
    "docs/a.md": "# Plazos\n\nEl contrato vence.\nEl preaviso es de\ntreinta días.",
    "docs/b.txt": "Otro texto.",
  });
  write("quodix.config.json", CONFIG);
  run("sync");
  const passage = "docs/a.md, lines 4-5, Plazos\nEl contrato vence.\nEl preaviso es de\ntreinta días.\n";
  const normalized = `Found: the words are the same. Only spaces, line breaks or quotation marks differ.\n\n${passage}`;
  assert.deepEqual(run("verify", "preaviso es de treinta días"), { status: 0, stdout: normalized, stderr: "" });
  assert.deepEqual(run("verify", "Otro texto.", "--file", join("docs", "b.txt")),
    { status: 0, stdout: "Found: the quote is exact.\n\ndocs/b.txt, line 1\nOtro texto.\n", stderr: "" });
  const notFound = { status: 1, stdout: 'Not found in the indexed text. If the documents have changed, run "quodix sync" first.\n', stderr: "" };
  assert.deepEqual(run("verify", "preaviso es de sesenta días"), notFound);
  assert.deepEqual(run("verify", "treinta días", "--file", "docs/b.txt"), notFound);

  write("docs/a.md", "Nuevo.");
  assert.deepEqual(run("verify", "preaviso es de treinta días"), { status: 0, stdout: normalized,
    stderr: 'docs/a.md: The file has changed since it was indexed. Run "quodix sync" and check the quote again.\n' });
  rmSync(join(root, "docs", "a.md"));
  assert.equal(run("verify", "preaviso es de treinta días").stderr, "docs/a.md: The file no longer exists.\n");

  assert.deepEqual(run("verify", "x", "--file", "docs/c.txt"), { status: 1, stdout: "", stderr: "Not an indexed file: docs/c.txt\n" });
  assert.equal(run("verify").stderr, 'Missing quote. Example: quodix verify "thirty days"\n');
  assert.equal(run("verify", "...").stderr, "The quote must contain letters or numbers\n");
});
