import assert from "node:assert/strict";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { corpus, createProject, denyAccess, ignoresPermissions } from "./helpers.ts";

const ok = (stdout: string, stderr = "") => ({ status: 0, stdout, stderr });

test("init writes a portable configuration once", (t) => {
  const { root, run } = createProject(t, { "legal/a.txt": "a" });
  assert.equal(run("init", "--dir", "docs", "--dir", "./legal").status, 0);
  const config = readFileSync(join(root, "quodix.config.json"), "utf8");
  assert.deepEqual(JSON.parse(config), { project_name: "project", knowledge_dirs: ["./docs", "./legal"] });
  assert.deepEqual(run("init", "--dir", "docs"), { status: 1, stdout: "", stderr: "quodix.config.json already exists\n" });
  assert.equal(readFileSync(join(root, "quodix.config.json"), "utf8"), config);
});

test("sync processes only new, changed and deleted files", (t) => {
  const { root, write, run } = createProject(t, { "docs/a.md": "# A\n\nuno", "docs/b.txt": "dos", "docs/image.png": "x" });
  run("init", "--dir", "docs");
  assert.deepEqual(run("sync"), ok("2 added, 0 updated, 0 removed, 0 unchanged\n"));
  assert.deepEqual(readdirSync(root).sort(), [".quodix", "docs", "quodix.config.json"]);
  assert.deepEqual(run("sync"), ok("0 added, 0 updated, 0 removed, 2 unchanged\n"));
  write("docs/a.md", "# A\n\ncambio");
  rmSync(join(root, "docs/b.txt"));
  write("docs/sub/c.md", "tres");
  assert.deepEqual(run("sync"), ok("1 added, 1 updated, 1 removed, 0 unchanged\n"));
  assert.deepEqual(run("sync", "--rebuild"), ok("0 added, 2 updated, 0 removed, 0 unchanged\n"));
});

test("unreadable files are reported on every sync and do not stop the others", (t) => {
  const { root, run } = createProject(t);
  cpSync(corpus, join(root, "docs"), { recursive: true });
  run("init", "--dir", "docs");
  const warnings = [
    "Unreadable: docs/legal/interno/anexo-protegido.pdf (password-protected)",
    "Unreadable: docs/tecnico/plano-danado.pdf (damaged or not a valid file)\n",
  ].join("\n");
  assert.deepEqual(run("sync"), ok("27 added, 0 updated, 0 removed, 0 unchanged\n", warnings));
  assert.deepEqual(run("sync"), ok("0 added, 0 updated, 0 removed, 27 unchanged\n", warnings));
});

test(".quodixignore and Word lock files are excluded", (t) => {
  const { run } = createProject(t, {
    ".quodixignore": "borradores/\n*.tmp.md\n!docs/keep.tmp.md\n",
    "docs/a.md": "a", "docs/keep.tmp.md": "k", "docs/x.tmp.md": "x", "docs/borradores/b.md": "b", "docs/~$a.docx": "lock",
  });
  run("init", "--dir", "docs");
  assert.deepEqual(run("sync"), ok("2 added, 0 updated, 0 removed, 0 unchanged\n"));
});

test("folders outside the project are rejected", (t) => {
  const { base, root, write, run } = createProject(t);
  mkdirSync(join(base, "secret"));
  assert.deepEqual(run("init", "--dir", "../secret"), { status: 1, stdout: "", stderr: "Folder is outside the project: ../secret\n" });
  symlinkSync(join(base, "secret"), join(root, "linked"), "junction");
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["linked"] }));
  assert.deepEqual(run("sync"), { status: 1, stdout: "", stderr: "Folder is outside the project: linked\n" });
});

test("a network folder in the configuration is rejected without opening it", { skip: process.platform !== "win32" }, (t) => {
  const { write, run } = createProject(t);
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: ["\\\\192.0.2.1\\share"] }));
  // Opening it would say that it was not found.
  assert.equal(run("sync").stderr, "Folder is outside the project: \\\\192.0.2.1\\share\n");
});

test("a folder that reaches the project through a link is accepted", (t) => {
  const { base, root, write, run } = createProject(t, { "docs/a.md": "a" });
  symlinkSync(root, join(base, "alias"), "junction");
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: [join(base, "alias", "docs")] }));
  assert.deepEqual(run("sync"), ok("1 added, 0 updated, 0 removed, 0 unchanged\n"));
});

test("symbolic links inside a folder are skipped and reported", (t) => {
  const { base, root, run } = createProject(t, { "docs/a.md": "a" });
  mkdirSync(join(base, "secret"));
  symlinkSync(join(base, "secret"), join(root, "docs", "linked"), "junction");
  run("init", "--dir", "docs");
  assert.deepEqual(run("sync"), ok("1 added, 0 updated, 0 removed, 0 unchanged\n", "Skipped symbolic link: docs/linked\n"));
});

test("documents in other formats are reported by sync and doctor", (t) => {
  const { write, run } = createProject(t, { "docs/a.md": "a", "docs/viejo.doc": "x", "docs/~$viejo.doc": "x", "docs/foto.png": "x", "docs/app.js": "x" });
  run("init", "--dir", "docs");
  const line = "Not indexed: docs/viejo.doc. This format is not supported: save it as PDF or DOCX.";
  assert.deepEqual(run("sync"), ok("1 added, 0 updated, 0 removed, 0 unchanged\n", `${line}\n`));
  assert.ok(run("doctor").stdout.includes(`warning ${line}\n`));
  for (let i = 0; i < 11; i++) write(`docs/${i}.xlsx`, "x");
  const { stderr } = run("sync");
  assert.equal(stderr.trim().split("\n").length, 11);
  assert.match(stderr, /Not indexed: 2 more files in formats that are not supported\.\n$/);
});

test("a missing folder stops the sync and keeps the index", (t) => {
  const { root, write, run } = createProject(t, { "docs/a.md": "a" });
  run("init", "--dir", "docs");
  run("sync");
  rmSync(join(root, "docs"), { recursive: true });
  assert.deepEqual(run("sync"), { status: 1, stdout: "", stderr: "Folder not found: ./docs\n" });
  write("docs/a.md", "a");
  assert.deepEqual(run("sync"), ok("0 added, 0 updated, 0 removed, 1 unchanged\n"));
});

test("a file that cannot be opened keeps its indexed version", { skip: ignoresPermissions }, (t) => {
  const { root, run } = createProject(t, { "docs/a.md": "a", "docs/b.md": "b" });
  run("init", "--dir", "docs");
  run("sync");
  const file = join(root, "docs", "a.md");
  const restore = denyAccess(file);
  const blocked = run("sync", "--rebuild");
  assert.deepEqual([blocked.status, blocked.stdout], [1, "0 added, 1 updated, 0 removed, 0 unchanged\n"]);
  assert.match(blocked.stderr, /^Failed: docs\/a\.md \(E(PERM|ACCES)/);
  restore();
  assert.deepEqual(run("sync"), ok("0 added, 0 updated, 0 removed, 2 unchanged\n"));
});

test("a folder that cannot be listed keeps its indexed documents", { skip: ignoresPermissions }, (t) => {
  const { root, write, run } = createProject(t, { "docs/a.md": "a", "docs/private/b.md": "b" });
  run("init", "--dir", "docs");
  run("sync");
  write("docs/c.md", "c");
  const restore = denyAccess(join(root, "docs", "private"));
  const blocked = run("sync");
  restore();
  assert.deepEqual([blocked.status, blocked.stdout], [1, "1 added, 0 updated, 0 removed, 1 unchanged\n"]);
  assert.match(blocked.stderr, /^Failed: docs\/private \(E(PERM|ACCES)/);
  assert.deepEqual(run("sync"), ok("0 added, 0 updated, 0 removed, 3 unchanged\n"));
});

test("an unexpected parser error affects only its file and is retried", (t) => {
  // PDFium rejects unknown security handlers with an error that is neither "invalid" nor "password".
  const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj
3 0 obj<</Filter/Unknown/V 1/R 2/O(x)/U(x)/P 0>>endobj
trailer<</Root 1 0 R/Encrypt 3 0 R/ID[(a)(a)]>>
%%EOF`;
  const { run } = createProject(t, { "docs/a.pdf": pdf, "docs/b.md": "b" });
  run("init", "--dir", "docs");
  const first = run("sync");
  assert.deepEqual([first.status, first.stdout], [1, "1 added, 0 updated, 0 removed, 0 unchanged\n"]);
  assert.match(first.stderr, /^Failed: docs\/a\.pdf \(.+\)\n$/);
  assert.equal(run("sync").stderr, first.stderr);
});

test("a damaged index can be created again without losing the history", (t) => {
  const { root, run } = createProject(t, { "docs/a.md": "a" });
  run("init", "--dir", "docs");
  run("sync");
  const folder = join(root, ".quodix");
  writeFileSync(join(folder, "history.db"), "kept");
  const damaged = { status: 1, stdout: "", stderr: 'The index is damaged. Run "quodix sync --rebuild" to create it again. The history is kept.\n' };
  writeFileSync(join(folder, "index.db"), "damaged".repeat(1000));
  assert.deepEqual(run("search", "a"), damaged);
  assert.deepEqual(run("sync"), damaged);
  assert.deepEqual(run("sync", "--rebuild"), ok("1 added, 0 updated, 0 removed, 0 unchanged\n"));
  assert.deepEqual(run("sync"), ok("0 added, 0 updated, 0 removed, 1 unchanged\n"));
  assert.equal(readFileSync(join(folder, "history.db"), "utf8"), "kept");

  // Damage inside the file, which still opens.
  const index = readFileSync(join(folder, "index.db"));
  index.fill(0xff, 8192, index.length);
  writeFileSync(join(folder, "index.db"), index);
  assert.deepEqual(run("sync", "--rebuild"), ok("1 added, 0 updated, 0 removed, 0 unchanged\n"));
});

test("wrong usage explains the problem", (t) => {
  const { write, run } = createProject(t);
  assert.match(run("sync").stderr, /^quodix\.config\.json not found in .*Run "quodix init --dir <folder>" first\.\n$/);
  assert.equal(run("init").stderr, "Missing --dir. Example: quodix init --dir ./docs\n");
  assert.match(run("nope").stderr, /^Unknown command: nope\n/);
  assert.match(run("sync", "--nope").stderr, /^Unknown option '--nope'/);
  assert.match(run("--help").stdout, /^Usage: quodix <command>/);
  write("quodix.config.json", "{");
  assert.match(run("sync").stderr, /^quodix\.config\.json is not valid JSON/);
  write("quodix.config.json", JSON.stringify({ project_name: "p", knowledge_dirs: [] }));
  assert.equal(run("sync").stderr, 'quodix.config.json: "knowledge_dirs" must be a non-empty list of folders\n');
});
