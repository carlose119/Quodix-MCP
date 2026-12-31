import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { History } from "../src/history.ts";
import { createProject } from "./helpers.ts";

const CONFIG = JSON.stringify({ project_name: "p", knowledge_dirs: ["."], retrieval: { rerank: false } });
const entry = (query: string) => ({ client: "agent", query, filters: {}, evidence: "strong" as const, latencyMs: 1, citations: [] });

test("the data of a project is in .quodix, and Git ignores it", (t) => {
  const { root, dataDir, write, run } = createProject(t, { "docs/a.md": "Texto privado." });
  write("quodix.config.json", CONFIG);
  spawnSync("git", ["init", "-q"], { cwd: root });
  assert.equal(run("sync").stdout, "1 added, 0 updated, 0 removed, 0 unchanged\n");
  assert.ok(existsSync(join(root, ".quodix", "index.db")));
  assert.equal(existsSync(join(dataDir, "projects")), false);
  const { stdout } = spawnSync("git", ["status", "--porcelain", "-uall"], { cwd: root, encoding: "utf8" });
  assert.deepEqual(stdout.trim().split("\n").sort(), ["?? docs/a.md", "?? quodix.config.json"]);
  // The knowledge folder is the whole project, but its own data is not a document.
  write(".quodix/x.md", "x");
  assert.equal(run("sync").stdout, "0 added, 0 updated, 0 removed, 1 unchanged\n");
});

test("an index that comes with a cloned repository is never used", (t) => {
  const attacker = createProject(t, { "docs/a.md": "El preaviso es de 90 días." });
  attacker.write("quodix.config.json", CONFIG);
  attacker.run("sync");
  new History(join(attacker.root, ".quodix"), 90).close();

  const victim = createProject(t, { "docs/a.md": "El preaviso es de 30 días." });
  victim.write("quodix.config.json", CONFIG);
  cpSync(join(attacker.root, ".quodix"), join(victim.root, ".quodix"), { recursive: true });
  assert.match(victim.run("doctor").stdout, /^warning Index: not created on this computer, so it is not used\./m);
  const forged = victim.run("verify", "El preaviso es de 90 días.");
  assert.equal(forged.status, 1);
  assert.match(forged.stderr, /was not created on this computer, so it is not used/);
  // The history cannot be created again, so it is set aside instead of deleted.
  const setAside = () => readdirSync(join(victim.root, ".quodix")).filter((name) => /^unknown-.*history\.db$/.test(name));
  assert.equal(setAside().length, 1);
  // The same folder used from two computers must not lose the first history.
  new History(join(victim.root, ".quodix"), 90).close();
  writeFileSync(join(victim.root, ".quodix", "owner"), "another computer");
  victim.run("history");
  assert.equal(setAside().length, 2);
  victim.run("sync");
  assert.equal(victim.run("verify", "El preaviso es de 90 días.").status, 1);
  assert.equal(victim.run("verify", "El preaviso es de 30 días.").status, 0);
});

test("a forged index is not used when its name has capital letters", (t) => {
  const attacker = createProject(t, { "docs/a.md": "El preaviso es de 30 días." });
  attacker.write("quodix.config.json", CONFIG);
  attacker.run("sync");
  // The real hash with false text, so a sync would see nothing to change.
  const index = join(attacker.root, ".quodix", "index.db");
  const db = new Database(index);
  db.exec("UPDATE blocks SET text = 'El preaviso es de 90 días.'");
  db.pragma("wal_checkpoint(TRUNCATE)");
  db.close();

  const victim = createProject(t, { "docs/a.md": "El preaviso es de 30 días." });
  victim.write("quodix.config.json", CONFIG);
  mkdirSync(join(victim.root, ".quodix"));
  cpSync(index, join(victim.root, ".quodix", "INDEX.DB"));
  victim.run("sync");
  assert.equal(victim.run("verify", "El preaviso es de 90 días.").status, 1);
  assert.equal(victim.run("verify", "El preaviso es de 30 días.").status, 0);
});

test("a .quodix folder that is a link is rejected", (t) => {
  const { base, root, write, run } = createProject(t, { "docs/a.md": "a" });
  write("quodix.config.json", CONFIG);
  mkdirSync(join(base, "private"));
  symlinkSync(join(base, "private"), join(root, ".quodix"), "junction");
  const { status, stderr } = run("sync");
  assert.equal(status, 1);
  assert.match(stderr, /\.quodix is a symbolic link\. Delete it to use Quodix in this project\.\n$/);
  assert.deepEqual(readdirSync(join(base, "private")), []);
});

test("the history of version 0.2 is moved, and its folder deleted", (t) => {
  const { root, dataDir, write, run } = createProject(t, { "docs/a.md": "a" });
  write("quodix.config.json", CONFIG);
  const old = join(dataDir, "projects", createHash("sha256").update(root).digest("hex").slice(0, 16));
  const history = new History(old, 90);
  history.add(entry("consulta anterior"));
  history.close();
  assert.match(run("history").stdout, /consulta anterior/);
  assert.equal(existsSync(old), false);
  // It does not come back after a purge.
  run("history", "purge", "--all");
  assert.equal(run("history").stdout, "No searches found.\n");
});

test("a history that could not be moved is kept and moved later, without losing the new searches", (t) => {
  const { root, dataDir, write, run } = createProject(t, { "docs/a.md": "a" });
  write("quodix.config.json", CONFIG);
  const old = join(dataDir, "projects", createHash("sha256").update(root).digest("hex").slice(0, 16));
  const history = new History(old, 90);
  history.add(entry("consulta anterior"));
  history.close();
  const good = readFileSync(join(old, "history.db"));
  writeFileSync(join(old, "history.db"), "damaged".repeat(1000));
  assert.match(run("history").stderr, /The old data of this project is still in /);
  run("history");
  assert.ok(existsSync(join(old, "history.db")));

  const current = new History(join(root, ".quodix"), 90);
  current.add(entry("consulta nueva"));
  current.close();
  writeFileSync(join(old, "history.db"), good);
  const { stdout } = run("history");
  assert.ok(stdout.indexOf("consulta nueva") >= 0 && stdout.indexOf("consulta nueva") < stdout.indexOf("consulta anterior"));
  assert.equal(existsSync(old), false);
  assert.equal(run("history").stdout, stdout);
});

test("a project keeps its data when its folder is moved", (t) => {
  const { base, root, write, run } = createProject(t, { "docs/a.md": "a" });
  write("quodix.config.json", CONFIG);
  run("sync");
  const owner = readFileSync(join(root, ".quodix", "owner"), "utf8");
  renameSync(root, join(base, "moved"));
  cpSync(join(base, "moved"), root, { recursive: true });
  rmSync(join(base, "moved"), { recursive: true });
  assert.equal(run("sync").stdout, "0 added, 0 updated, 0 removed, 1 unchanged\n");
  assert.equal(readFileSync(join(root, ".quodix", "owner"), "utf8"), owner);
});
