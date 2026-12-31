import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { EMBEDDER, RERANKER } from "../src/models.ts";
import { Store } from "../src/store.ts";
import Database from "better-sqlite3";
import { createProject, denyAccess, ignoresPermissions } from "./helpers.ts";

/** Without the reranker, because checking its file takes about a second. */
function setUp(t: TestContext, files: Record<string, string>, config: object = {}) {
  const project = createProject(t, files);
  project.write("quodix.config.json", JSON.stringify({
    project_name: "p", knowledge_dirs: ["docs"], retrieval: { rerank: false }, ...config,
  }));
  /** The lines about the agents are left out, because they depend on the configuration of each agent. */
  const doctor = () => {
    const { status, stdout, stderr } = project.run("doctor");
    assert.equal(stderr, "");
    const lines = stdout.trimEnd().split("\n");
    assert.match(lines.at(-1)!, /^(ok|warning|problem) +.*agent/i);
    return { status, lines: lines.filter((line) => !/^\w+ +(Agent|No agent)/.test(line)) };
  };
  const indexFolder = () => join(project.root, ".quodix");
  return { ...project, doctor, indexFolder };
}

const CONFIGURATION = "ok      Configuration: 1 folder";
const HISTORY = "ok      History: no searches yet";
const MODEL = "ok      Model multilingual-e5-small: complete";
/** Only checked when a document needed it. The shared folder of the tests always has it. */
const OCR_MODEL = "ok      Model tesseract-spa-eng: complete";
const writable = (folder: string) => `ok      Data folder: ${folder} can be written`;

test("doctor finds nothing wrong in a healthy project and changes nothing", (t) => {
  const { root, run, doctor, indexFolder } = setUp(t, { "docs/a.md": "uno", "docs/b.md": "dos" });
  run("sync");
  const index = readFileSync(join(indexFolder(), "index.db"));
  assert.deepEqual(doctor(), {
    status: 0,
    lines: [
      CONFIGURATION,
      writable(indexFolder()),
      "ok      Index: 2 searchable, 0 unreadable",
      "ok      Files: no changes since the last sync",
      MODEL,
      OCR_MODEL,
      HISTORY,
    ],
  });
  assert.deepEqual(readdirSync(indexFolder()).sort(), [".gitignore", "index.db", "owner"]);
  assert.deepEqual(readFileSync(join(indexFolder(), "index.db")), index);
  assert.deepEqual(readdirSync(root).sort(), [".quodix", "docs", "quodix.config.json"]);
});

test("doctor does not create the index of a project that was never synced", (t) => {
  const { root, dataDir, doctor } = setUp(t, { "docs/a.md": "uno" });
  assert.deepEqual(doctor(), {
    status: 0,
    lines: [
      CONFIGURATION,
      writable(root),
      'warning Index: not created yet. Run "quodix sync".',
      MODEL,
      OCR_MODEL,
      HISTORY,
    ],
  });
  assert.deepEqual(readdirSync(dataDir), ["models"]);
  assert.deepEqual(readdirSync(root).sort(), ["docs", "quodix.config.json"]);
});

test("doctor stops at a wrong configuration and rejects arguments", (t) => {
  const { root, write, run } = createProject(t);
  assert.deepEqual(run("doctor"), {
    status: 1,
    stdout: `problem Configuration: quodix.config.json not found in ${root}. Run "quodix init --dir <folder>" first.\n`,
    stderr: "",
  });
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["nope"] }));
  assert.deepEqual(run("doctor"), { status: 1, stdout: "problem Configuration: Folder not found: nope\n", stderr: "" });
  // The error of the parser quotes the file, with its line breaks.
  write("quodix.config.json", "{\n  nope\n}");
  assert.match(run("doctor").stdout, /^problem Configuration: quodix\.config\.json is not valid JSON.*\n$/);
  assert.match(run("doctor", "--nope").stderr, /^Unknown option '--nope'/);
  const extra = run("doctor", "nope");
  assert.deepEqual([extra.status, extra.stdout], [1, ""]);
});

test("doctor reports a data folder that cannot be written", { skip: ignoresPermissions }, (t) => {
  const { root, doctor } = setUp(t, {});
  const windows = process.platform === "win32";
  if (windows) execFileSync("icacls", [root, "/deny", "*S-1-1-0:(WD,AD)"]);
  else chmodSync(root, 0o555);
  const { status, lines } = doctor();
  if (windows) execFileSync("icacls", [root, "/remove:d", "*S-1-1-0"]);
  else chmodSync(root, 0o755);
  assert.equal(status, 1);
  assert.match(lines[1]!, /^problem Data folder: E(PERM|ACCES).* Give your user permission to write in it\.$/);
  // The other checks continue.
  assert.equal(lines.length, 6);
});

test("doctor reports an empty, unfinished or damaged index", (t) => {
  const { write, run, doctor, indexFolder } = setUp(t, {});
  run("sync");
  assert.deepEqual(doctor().lines[2],
    'warning Index: no document can be searched. Add documents to the folders of the project and run "quodix sync".');

  write("docs/a.md", "uno");
  run("sync");
  const store = new Store(indexFolder());
  store.db.exec("DELETE FROM chunks_vec");
  store.close();
  const pending = doctor();
  assert.equal(pending.status, 0);
  assert.equal(pending.lines[2],
    'warning Index: 1 searchable, 0 unreadable, 1 found only by exact words. Run "quodix sync" to finish it.');

  const damaged = {
    status: 1,
    line: 'problem Index: The index is damaged. Run "quodix sync --rebuild" to create it again. The history is kept.',
  };
  const check = () => {
    const { status, lines } = doctor();
    // The files cannot be compared, but the other checks continue.
    assert.deepEqual(lines.slice(3), [MODEL, OCR_MODEL, HISTORY]);
    return { status, line: lines[2] };
  };
  // Damage inside the file, which still opens.
  const file = join(indexFolder(), "index.db");
  const index = readFileSync(file);
  index.fill(0xff, 8192, index.length);
  writeFileSync(file, index);
  assert.deepEqual(check(), damaged);
  writeFileSync(file, "damaged".repeat(1000));
  assert.deepEqual(check(), damaged);
  assert.equal(readFileSync(file, "utf8"), "damaged".repeat(1000));
});

test("doctor lists unreadable files and pages without text", (t) => {
  const { write, run, doctor } = setUp(t, { "docs/a.md": "uno", "docs/bad.pdf": "not a PDF" });
  write("docs/latin1.txt", Buffer.from([0x61, 0xf1, 0x6f]));
  const stream = "BT /F1 12 Tf 72 700 Td (Texto legible.) Tj ET";
  write("docs/scan.pdf", `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R 6 0 R]/Count 2>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${stream.length}>>stream
${stream}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
6 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj
trailer<</Root 1 0 R>>
%%EOF`);
  run("sync");
  const { status, lines } = doctor();
  assert.equal(status, 0);
  assert.deepEqual(lines.slice(2, 6), [
    "ok      Index: 2 searchable (1 only in part), 2 unreadable",
    "warning Unreadable: docs/bad.pdf. It is damaged or not a valid file. Replace it with a good copy.",
    "warning Unreadable: docs/latin1.txt. It is not UTF-8 text. Save it as UTF-8.",
    "warning Pages without text: docs/scan.pdf (2). They may be blank, or have images without readable text.",
  ]);
});

test("doctor reports files that changed or cannot be opened", { skip: ignoresPermissions }, (t) => {
  const { root, write, run, doctor } = setUp(t, { "docs/a.md": "uno", "docs/b.md": "dos", "docs/c.md": "tres", "docs/d.md": "cuatro" });
  run("sync");
  write("docs/a.md", "cambio");
  rmSync(join(root, "docs/b.md"));
  const restore = denyAccess(join(root, "docs/c.md"));
  const { status, lines } = doctor();
  restore();
  assert.equal(status, 0);
  assert.deepEqual(lines.slice(3, 5), [
    'warning Files: 2 changed or deleted since the last sync. Run "quodix sync".',
    "warning Cannot be opened: docs/c.md. Check its permissions and that no other program is using it.",
  ]);
});

test("doctor reports missing and damaged models without touching them", (t) => {
  const { dataDir, doctor } = setUp(t, {}, { retrieval: { rerank: true } });
  // Removes only the link to the shared models.
  const models = join(dataDir, "models");
  unlinkSync(models);
  const missing = doctor();
  assert.equal(missing.status, 0);
  assert.deepEqual(missing.lines.slice(3, 5), [
    'warning Model multilingual-e5-small: not downloaded completely. Run "quodix sync" to download it.',
    'warning Model bge-reranker-v2-m3: not downloaded completely. Run "quodix sync" to download it.',
  ]);
  assert.deepEqual(readdirSync(dataDir), []);

  const damaged = [EMBEDDER, RERANKER].map(({ name }) => join(models, name, "onnx", "model_quantized.onnx"));
  for (const file of damaged) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, "damaged");
  }
  const { status, lines } = doctor();
  assert.equal(status, 1);
  assert.deepEqual(lines.slice(3, 7), [
    `problem Model multilingual-e5-small: damaged. Delete ${damaged[0]} and run "quodix sync" to download it again.`,
    'warning Model multilingual-e5-small: not downloaded completely. Run "quodix sync" to download it.',
    `problem Model bge-reranker-v2-m3: damaged. Delete ${damaged[1]} and run "quodix sync" to download it again.`,
    'warning Model bge-reranker-v2-m3: not downloaded completely. Run "quodix sync" to download it.',
  ]);
  for (const file of damaged) assert.equal(readFileSync(file, "utf8"), "damaged");
});

test("doctor checks the history only when it is turned on", (t) => {
  const { write, run, doctor, indexFolder } = setUp(t, {});
  run("sync");
  // Creates the history.
  run("history");
  assert.equal(doctor().lines.at(-1), "ok      History: can be opened");
  const file = join(indexFolder(), "history.db");
  writeFileSync(file, "damaged".repeat(1000));
  const { status, lines } = doctor();
  assert.equal(status, 0);
  assert.equal(lines.at(-1), "warning History: file is not a database. Searches still work, but they are not saved. " +
    `If it is damaged, move ${file} to another folder to start a new one.`);
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { rerank: false }, history: { enabled: false } }));
  assert.equal(doctor().lines.at(-1), "ok      History: turned off");
});

test("doctor does not empty an index from an older version", (t) => {
  const { root, write, run } = createProject(t, { "docs/a.md": "a" });
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], retrieval: { rerank: false } }));
  run("sync");
  const file = join(root, ".quodix", "index.db");
  const open = () => new Database(file);
  let index = open();
  index.pragma("user_version = 1");
  index.close();
  assert.match(run("doctor").stdout, /^warning Index: created by an older version\. Run "quodix sync" to fill it again\.$/m);
  index = open();
  assert.equal(index.prepare("SELECT count(*) FROM documents").pluck().get(), 1);
  index.close();
});
