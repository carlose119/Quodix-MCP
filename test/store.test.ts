import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Store } from "../src/store.ts";
import { createProject } from "./helpers.ts";

const content = (text: string) => ({
  blocks: [{ kind: "text" as const, text, lines: [1, 1] as [number, number] }],
  chunks: [{ section: ["Rescisión"], firstBlock: 0, lastBlock: 0, text }],
});

test("replacing or removing a document leaves no old text behind", (t) => {
  const store = new Store(join(createProject(t).base, "data"));
  const count = (term: string) =>
    store.db.prepare("SELECT count(*) FROM chunks_fts WHERE chunks_fts MATCH ?").pluck().get(term);
  store.replaceDocument("a.md", "1", content("preaviso de treinta días"));
  // Accents do not matter, and the section and path can be searched too.
  assert.deepEqual([count("dias"), count("rescision")], [1, 1]);
  store.replaceDocument("a.md", "2", content("plazo nuevo"));
  assert.deepEqual([count("preaviso"), count("nuevo")], [0, 1]);
  store.replaceDocument("a.md", "3", { unreadable: "corrupt" });
  assert.equal(count("nuevo"), 0);
  assert.deepEqual(store.documents(), [{ path: "a.md", sha256: "3", unreadable: "corrupt" }]);
  store.removeDocument("a.md");
  assert.deepEqual(store.documents(), []);
  store.close();
});
