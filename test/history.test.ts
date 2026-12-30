import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { History } from "../src/history.ts";
import { createProject } from "./helpers.ts";

const entry = (query: string) => ({ client: "agent", query, filters: {}, evidence: "strong" as const, latencyMs: 1, citations: [] });
const queries = (history: History, search?: string) => history.list({ search, limit: 50 }).map((item) => item.query);

test("entries expire while the history stays open, and when it is opened", (t) => {
  const dataDir = join(createProject(t).base, "data");
  const makeOld = (query: string) => {
    const db = new Database(join(dataDir, "history.db"));
    const day = 86_400_000;
    db.prepare("UPDATE queries SET at = ? WHERE query = ?").run(new Date(Date.now() - 31 * day).toISOString(), query);
    db.close();
  };
  const history = new History(dataDir, 30);
  for (const query of ["first", "second", "third"]) history.add(entry(query));
  makeOld("first");
  assert.deepEqual(queries(history), ["third", "second"]);
  history.close();
  makeOld("second");
  // The server opens and closes the history once when it is turned off.
  new History(dataDir, 30).close();
  const db = new Database(join(dataDir, "history.db"));
  assert.deepEqual(db.prepare("SELECT query FROM queries").pluck().all(), ["third"]);
  db.close();
});

test("searches ignore case and accents", (t) => {
  const history = new History(join(createProject(t).base, "data"), 30);
  history.add(entry("¿Cómo es la rescisión?"));
  assert.equal(queries(history, "RESCISIÓN").length, 1);
  assert.equal(queries(history, "como es la rescision").length, 1);
  assert.equal(queries(history, "100%").length, 0);
  history.close();
});

test("purge says whether the text is gone from the disk", (t) => {
  const dataDir = join(createProject(t).base, "data");
  const history = new History(dataDir, 30);
  history.add(entry("secret"));
  const reader = new Database(join(dataDir, "history.db"));
  const rows = reader.prepare("SELECT * FROM queries").iterate();
  rows.next();
  assert.deepEqual(history.purge(), { deleted: 1, erased: false });
  assert.deepEqual(history.purge(), { deleted: 0, erased: false });
  rows.return!();
  reader.close();
  history.add(entry("other"));
  assert.deepEqual(history.purge(), { deleted: 1, erased: true });
  history.close();
});
