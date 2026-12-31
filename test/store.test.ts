import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { Store } from "../src/store.ts";
import { createProject } from "./helpers.ts";

const content = (text: string) => ({
  blocks: [{ kind: "text" as const, text, lines: [1, 1] as [number, number] }],
  emptyPages: [],
  chunks: [{ section: ["Rescisión"], firstBlock: 0, lastBlock: 0, text }],
});

test("replacing or removing a document leaves no old text behind", (t) => {
  const dataDir = join(createProject(t).base, "data");
  const store = new Store(dataDir);
  const count = (term: string) =>
    store.db.prepare("SELECT count(*) FROM chunks_fts WHERE chunks_fts MATCH ?").pluck().get(term);
  store.replaceDocument("a.md", "1", content("preaviso de treinta días"));
  // Accents do not matter, and the section and path can be searched too.
  assert.deepEqual([count("dias"), count("rescision")], [1, 1]);
  store.replaceDocument("a.md", "2", content("plazo nuevo"));
  assert.deepEqual([count("preaviso"), count("nuevo")], [0, 1]);
  store.replaceDocument("a.md", "3", { unreadable: "corrupt" });
  assert.equal(count("nuevo"), 0);
  assert.deepEqual(store.documents(), [{ path: "a.md", sha256: "3", unreadable: "corrupt", emptyPages: [], ocrPending: false }]);
  store.removeDocument("a.md");
  assert.deepEqual(store.documents(), []);
  store.close();
  // Deleted text must not be recoverable from the database files either.
  const bytes = readdirSync(dataDir).map((file) => readFileSync(join(dataDir, file), "latin1")).join("");
  assert.doesNotMatch(bytes, /preaviso|treinta/);
});

test("an index from an older version is emptied once and works again", (t) => {
  const dataDir = join(createProject(t).base, "data");
  mkdirSync(dataDir);
  // Tables of the first version, which had no version number.
  const old = new Database(join(dataDir, "index.db"));
  old.exec(`
    CREATE TABLE documents (id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, sha256 TEXT NOT NULL, unreadable TEXT);
    CREATE TABLE blocks (document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, position INTEGER NOT NULL,
      kind TEXT NOT NULL, page INTEGER, bbox TEXT, paragraph INTEGER, first_line INTEGER, last_line INTEGER, text TEXT NOT NULL,
      PRIMARY KEY (document_id, position)) WITHOUT ROWID;
    CREATE TABLE chunks (id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      section TEXT NOT NULL, first_block INTEGER NOT NULL, last_block INTEGER NOT NULL, text TEXT NOT NULL);
    CREATE VIRTUAL TABLE chunks_fts USING fts5(context, text, tokenize = 'unicode61 remove_diacritics 2');
    CREATE TRIGGER chunks_fts_delete AFTER DELETE ON chunks BEGIN DELETE FROM chunks_fts WHERE rowid = old.id; END;
    INSERT INTO documents VALUES (1, 'a.md', '1', NULL);
    INSERT INTO blocks VALUES (1, 0, 'text', NULL, NULL, NULL, 1, 1, 'viejo');
    INSERT INTO chunks VALUES (1, 1, '[]', 0, 0, 'viejo');
    INSERT INTO chunks_fts (rowid, context, text) VALUES (1, 'a.md', 'viejo');`);
  old.close();

  const store = new Store(dataDir);
  assert.deepEqual(store.documents(), []);
  assert.deepEqual(store.matchText("viejo", 10, {}), []);
  store.replaceDocument("a.md", "1", content("nuevo"));
  store.close();
  const reopened = new Store(dataDir);
  assert.equal(reopened.matchText("nuevo", 10, {}).length, 1);
  reopened.close();
});

test("text search stays fast with thousands of chunks", (t) => {
  const store = new Store(join(createProject(t).base, "data"));
  const words = "contrato plazo preaviso cliente proveedor factura servicio pago";
  store.db.transaction(() => {
    for (let i = 0; i < 3000; i++) store.replaceDocument(`docs/${i}.md`, "1", content(`${words} ${i}`));
  })();
  const start = performance.now();
  const found = store.matchText(words.split(" ").map((word) => `"${word}"`).join(" OR "), 50, { folder: "docs" });
  // It took several seconds when SQLite ran the search again for every chunk.
  assert.ok(performance.now() - start < 1000);
  assert.equal(found.length, 50);
  store.close();
});
