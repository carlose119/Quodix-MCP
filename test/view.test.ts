import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { FILE_TYPES } from "../src/parse.ts";
import { corpus, createProject } from "./helpers.ts";

const CONFIG = JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { rerank: false } });

test("files opened with their default program cannot be executed", () => {
  assert.deepEqual(FILE_TYPES, ["pdf", "docx", "md", "txt"]);
});

test("open --print creates a page with the passage highlighted", (t) => {
  const { root, write, run } = createProject(t, { "docs/a.md": "El preaviso es de treinta días." });
  write("quodix.config.json", CONFIG);
  // Valid as a name in every system, and special in HTML.
  cpSync(join(corpus, "legal/nebula/contrato-marco-servicios.pdf"), join(root, "docs", "a&b'c.pdf"));
  cpSync(join(corpus, "legal/nebula/recibo-escaneado.pdf"), join(root, "docs", "recibo.pdf"));
  run("sync");
  const view = join(root, ".quodix", "view.html");
  const show = (...args: string[]) => {
    assert.deepEqual(run("open", "--print", ...args), { status: 0, stdout: `${view}\n`, stderr: "" });
    return readFileSync(view, "utf8");
  };
  const page = show("preaviso escrito de treinta (30) días corridos", "--file", "docs/a&b'c.pdf");
  assert.match(page, /<title>docs\/a&#38;b&#39;c\.pdf, page 2<\/title>/);
  assert.match(page, /href="file:[^"]+#page=2"/);
  assert.match(page, /src="data:image\/png;base64,iVBOR/);
  const [, top, height] = page.match(/class="mark" style="left:[\d.]+%;top:([\d.]+)%;width:[\d.]+%;height:([\d.]+)%"/)!.map(Number);
  assert.ok(top! > 50 && top! < 95 && height! > 1 && height! < 40, `${top} ${height}`);
  assert.doesNotMatch(page, /read from an image/);
  assert.match(show("abonó USD 18.350"), /recibo\.pdf, page 1[^]*This page was read from an image[^]*class="mark"/);

  // A quote in several files opens one that has not changed.
  write("docs/0.md", "El preaviso es de treinta días.");
  run("sync");
  write("docs/0.md", "Cambió.");
  // Other formats have no pages.
  assert.equal(run("open", "--print", "preaviso es de treinta días").stdout, `${join(root, "docs/a.md")}\n`);
  assert.deepEqual(run("open", "--print", "no está"), { status: 1, stdout: "", stderr: "The quote is not in the indexed text.\n" });
  assert.match(run("open", "--print", "c_000000000000").stderr, /^Unknown citation: c_000000000000\./);
  assert.equal(run("open").stderr, 'Missing quote. Example: quodix open "thirty days"\n');
  writeFileSync(join(root, "docs", "recibo.pdf"), "%PDF-1.4 other");
  assert.equal(run("open", "--print", "abonó USD 18.350").stderr, 'docs/recibo.pdf has changed since it was indexed. Run "quodix sync".\n');
});
