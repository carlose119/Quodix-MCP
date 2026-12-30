import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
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
  assert.deepEqual(store.documents(), [{ path: "a.md", sha256: "3", unreadable: "corrupt", emptyPages: [] }]);
  store.removeDocument("a.md");
  assert.deepEqual(store.documents(), []);
  store.close();
  // Deleted text must not be recoverable from the database files either.
  const bytes = readdirSync(dataDir).map((file) => readFileSync(join(dataDir, file), "latin1")).join("");
  assert.doesNotMatch(bytes, /preaviso|treinta/);
});
