import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { corpus, createProject } from "./helpers.ts";

const CONTRACT = "# Contrato\n\n## 1. Objeto\n\nServicios de soporte.\n\n## 2. Rescisión\n\nEl preaviso es de treinta (30) días corridos.\n\n## 3. Pago\n\nA cuarenta días.";
const config = (extra: object = {}) => JSON.stringify({ project_name: "p", knowledge_dirs: ["docs"], ...extra });

/** Without a project, as an agent connected to all of them: it starts the server in the folder where it is open. */
async function connect(project: ReturnType<typeof createProject>, modern: boolean, isGlobal = false) {
  const client = new Client({ name: modern ? "modern-agent" : "legacy-agent", version: "1" },
    { versionNegotiation: { mode: modern ? { pin: "2026-07-28" } : "legacy" } });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [...project.cliArgs, "serve", ...(isGlobal ? [] : ["--project", project.root])],
    cwd: isGlobal ? project.root : project.base, env: project.env, stderr: "ignore",
  }));
  let open = true;
  const close = async () => {
    if (open) await client.close();
    open = false;
  };
  project.cleanups.push(close);
  const call = async (name: string, args: object = {}) => {
    const result = await client.callTool({ name, arguments: { ...args } });
    const text = (result.content as { text: string }[])[0]!.text;
    if (result.isError) return { error: text } as any;
    assert.deepEqual(JSON.parse(text), result.structuredContent);
    return result.structuredContent as any;
  };
  return { client, call, close };
}

for (const modern of [true, false]) {
  test(`an agent can search, read, verify and see the history (${modern ? "2026-07-28" : "2025"} protocol)`, async (t) => {
    const project = createProject(t, { "docs/contrato.md": CONTRACT, "docs/roto.pdf": "x" });
    project.write("quodix.config.json", config());
    const { client, call, close } = await connect(project, modern);
    assert.equal(client.getProtocolEra(), modern ? "modern" : "legacy");
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(),
      ["kb_get_source", "kb_history", "kb_list_documents", "kb_open", "kb_search", "kb_setup", "kb_sync", "kb_verify_quote"]);
    // The project is fixed when the server starts.
    assert.ok(!JSON.stringify(tools).includes("project_id"));

    // The server syncs when it starts. This waits for it.
    const synced = await call("kb_sync");
    assert.deepEqual([synced.status, synced.coverage], ["finished", { indexed: 1, pending: 0, unreadable: 1, partial: 0 }]);

    const found = await call("kb_search", { query: "¿Con cuánto preaviso se rescinde?" });
    const [first] = found.results;
    assert.deepEqual([found.evidence, found.warnings], ["strong", []]);
    assert.match(first.citation_id, /^c_[0-9a-f]{12}$/);
    assert.deepEqual([first.path, first.location, first.quote, first.stale],
      ["docs/contrato.md", { lines: [9, 9], section: "Contrato > 2. Rescisión" }, "El preaviso es de treinta (30) días corridos.", false]);

    const source = await call("kb_get_source", { citation_id: first.citation_id, context: 1 });
    assert.deepEqual([source.file, source.text], ["current", "2. Rescisión\n\nEl preaviso es de treinta (30) días corridos.\n\n3. Pago"]);

    assert.equal((await call("kb_verify_quote", { quote: "preaviso es de treinta (30) días" })).status, "exact");
    assert.equal((await call("kb_verify_quote", { quote: "preaviso es de sesenta (60) días" })).status, "not_found");

    const { documents } = await call("kb_list_documents");
    assert.deepEqual(documents, [{ path: "docs/contrato.md", status: "indexed" }, { path: "docs/roto.pdf", status: "unreadable", reason: "corrupt" }]);
    assert.equal((await call("kb_list_documents", { status: "unreadable" })).total, 1);

    const { entries } = await call("kb_history", { search: "PREAVISO" });
    assert.deepEqual(entries.map((e: any) => [e.client, e.query, e.evidence, e.citations[0].citation_id]),
      [[modern ? "modern-agent" : "legacy-agent", "¿Con cuánto preaviso se rescinde?", "strong", first.citation_id]]);
    assert.equal((await call("kb_history", { from: "2999-01-01" })).entries.length, 0);

    // Problems are explained to the agent instead of stopping the server.
    assert.match((await call("kb_search", { query: "x", folder: "../" })).error, /Folder is outside the project/);
    assert.match((await call("kb_get_source", { citation_id: "c_no" })).error, /Unknown citation: c_no/);

    // The document changes after the citation was given.
    project.write("docs/contrato.md", CONTRACT.replace("treinta (30)", "sesenta (60)"));
    assert.equal((await call("kb_get_source", { citation_id: first.citation_id })).file, "changed");
    // It must fail before opening anything on the screen.
    assert.match((await call("kb_open", { citation_id: first.citation_id })).error, /has changed since it was indexed/);
    assert.match((await call("kb_open", { citation_id: "c_000000000000" })).error, /^Unknown citation/);
    assert.equal((await call("kb_search", { query: "preaviso" })).results[0].stale, true);
    assert.equal((await call("kb_sync")).updated, 1);
    const old = await call("kb_get_source", { citation_id: first.citation_id });
    assert.deepEqual([old.file, old.text], ["changed", "El preaviso es de treinta (30) días corridos."]);
    assert.match((await call("kb_search", { query: "preaviso" })).results[0].quote, /sesenta \(60\)/);

    await close();
    assert.deepEqual(readdirSync(project.root).sort(), [".quodix", "docs", "quodix.config.json"]);
  });
}

test("two agents can use the same project at the same time", async (t) => {
  const project = createProject(t, Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [`docs/${i}.md`, `El plazo del anexo ${i} es de ${i + 10} días.`])));
  project.write("quodix.config.json", config({ retrieval: { rerank: false } }));
  const agents = await Promise.all([connect(project, true), connect(project, false)]);
  for (const { status, error, coverage } of await Promise.all(agents.map(({ call }) => call("kb_sync")))) {
    assert.deepEqual([status, error, coverage.indexed, coverage.pending], ["finished", undefined, 12, 0]);
  }
  await Promise.all(agents.map(({ call }) => call("kb_search", { query: "plazo del anexo 7" })));
  assert.equal((await agents[0]!.call("kb_history")).entries.length, 2);
});

test("a sync requested during another one includes the files added in between", async (t) => {
  const project = createProject(t, Object.fromEntries(
    Array.from({ length: 60 }, (_, i) => [`docs/${i}.md`, `${"El plazo se cuenta en días hábiles. ".repeat(20)} Anexo ${i}.`])));
  project.write("quodix.config.json", config({ retrieval: { rerank: false } }));
  const { call } = await connect(project, true);
  // The first sync has already scanned the folder, and is still preparing the semantic search.
  while ((await call("kb_list_documents")).total < 60) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.match((await call("kb_list_documents")).warnings.join(), /still being indexed/);
  project.write("docs/nuevo.md", "Texto nuevo.");
  while ((await call("kb_sync")).status === "running");
  assert.equal((await call("kb_verify_quote", { quote: "Texto nuevo." })).status, "exact");
});

test("open accepts the id of a citation", async (t) => {
  const project = createProject(t, { "docs/a.md": "Otro texto." });
  project.write("quodix.config.json", config({ retrieval: { rerank: false } }));
  cpSync(join(corpus, "legal/nebula/contrato-marco-servicios.pdf"), join(project.root, "docs", "contrato.pdf"));
  assert.equal(project.run("sync").status, 0);
  const { call } = await connect(project, true);
  const { results } = await call("kb_search", { query: "preaviso escrito para rescindir", type: "pdf" });
  const id = results[0].citation_id;
  const view = join(project.root, ".quodix", "view.html");
  assert.deepEqual(project.run("open", "--print", id, "--file", "docs/contrato.pdf"), { status: 0, stdout: `${view}\n`, stderr: "" });
  assert.match(readFileSync(view, "utf8"), /<title>docs\/contrato\.pdf, page \d+<\/title>[^]*class="mark"/);
  assert.deepEqual(project.run("open", "--print", id, "--file", "docs/a.md"),
    { status: 1, stdout: "", stderr: `The citation ${id} is from docs/contrato.pdf, not from docs/a.md.\n` });
});

test("the history can be read, purged and turned off", async (t) => {
  const project = createProject(t, { "docs/a.md": "El preaviso es de treinta días." });
  project.write("quodix.config.json", config({ retrieval: { rerank: false } }));
  const { run } = project;
  assert.equal(run("history").stdout, "No searches found.\n");
  const first = await connect(project, true);
  await first.call("kb_sync");
  await first.call("kb_search", { query: "preaviso" });
  await first.call("kb_search", { query: "otra cosa" });
  await first.close();

  assert.match(run("history", "search", "preaviso").stdout,
    /^\d{4}-\d\d-\d\d \d\d:\d\d UTC, modern-agent, \d+ ms, evidence unrated\npreaviso\n {2}c_[0-9a-f]{12} {2}docs\/a\.md, line 1\n\n$/);
  // Rebuilding the index keeps the history.
  run("sync", "--rebuild");
  assert.equal(run("history").stdout.match(/modern-agent/g)?.length, 2);
  rmSync(join(project.root, "docs", "a.md"));
  assert.equal(run("sync").stderr, 'The history still quotes 1 of the removed files. Use "quodix history purge" to delete it.\n');

  assert.equal(run("history", "purge").stderr, "Use either --before <YYYY-MM-DD> or --all\n");
  assert.equal(run("history", "purge", "--before", "2026-13-45").stderr, "Not a date: 2026-13-45. Use YYYY-MM-DD\n");
  for (const args of [["--before", "2000-01-01"], ["search", "preaviso", "--all"]]) {
    assert.deepEqual(run("history", ...args), { status: 1, stdout: "", stderr: "--before and --all only work with purge\n" });
  }
  assert.equal(run("history", "purge", "--before", "2000-01-01").stdout, "0 searches deleted\n");
  assert.equal(run("history", "purge", "--all").stdout, "2 searches deleted\n");
  assert.equal(run("history").stdout, "No searches found.\n");
  const files = readdirSync(join(project.root, ".quodix")).map(String).filter((file) => /history\.db/.test(file));
  for (const file of files) assert.doesNotMatch(readFileSync(join(project.root, ".quodix", file), "latin1"), /preaviso/);

  for (const file of files) rmSync(join(project.root, ".quodix", file));
  project.write("docs/a.md", "El preaviso es de treinta días.");
  project.write("quodix.config.json", config({ retrieval: { rerank: false }, history: { enabled: false } }));
  const second = await connect(project, true);
  await second.call("kb_sync");
  await second.call("kb_search", { query: "preaviso" });
  assert.equal((await second.call("kb_history")).enabled, false);
  assert.ok(files.every((file) => !existsSync(join(project.root, ".quodix", file))));
});

test("an agent connected to all the projects can set up this one", async (t) => {
  const project = createProject(t, { "docs/a.md": "El preaviso es de treinta días.", "otros/b.md": "Privado." });
  mkdirSync(join(project.base, "secret"));
  const { client, call } = await connect(project, true, true);
  assert.match(client.getInstructions()!, /not set up in this folder/);
  for (const [tool, args] of [["kb_search", { query: "x" }], ["kb_verify_quote", { quote: "x" }], ["kb_get_source", { citation_id: "x" }],
    ["kb_list_documents", {}], ["kb_history", {}], ["kb_sync", {}]] as const) {
    assert.match((await call(tool, args)).error, /Quodix is not set up in .*project\. .* call kb_setup\./, tool);
  }
  // The folders must be inside the project.
  for (const folder of ["../secret", join(project.base, "secret")]) {
    assert.match((await call("kb_setup", { folders: [folder] })).error, /Folder is outside the project/);
  }
  assert.match((await call("kb_setup", { folders: ["docs", "nope"] })).error, /Folder not found: nope/);
  assert.deepEqual(readdirSync(project.root).sort(), ["docs", "otros"]);

  const done = await call("kb_setup", { folders: ["docs"] });
  assert.deepEqual([done.root, done.sync], [project.root, "running"]);
  assert.match(done.instructions, /check it with kb_verify_quote/);
  assert.deepEqual(JSON.parse(readFileSync(join(project.root, "quodix.config.json"), "utf8")),
    { project_name: "project", knowledge_dirs: ["./docs"] });
  while ((await call("kb_sync")).status === "running");
  assert.equal((await call("kb_search", { query: "preaviso" })).results[0].path, "docs/a.md");
  assert.equal((await call("kb_verify_quote", { quote: "Privado." })).status, "not_found");
  assert.match((await call("kb_setup", { folders: ["otros"] })).error, /already set up here/);
});

test("a server that was waiting uses the configuration created in a terminal", async (t) => {
  const project = createProject(t, { "docs/a.md": "Texto." });
  const { call } = await connect(project, false, true);
  assert.match((await call("kb_sync")).error, /not set up/);
  project.write("quodix.config.json", "{");
  assert.match((await call("kb_sync")).error, /not valid JSON/);
  project.write("quodix.config.json", config({ retrieval: { rerank: false } }));
  assert.equal((await call("kb_sync")).coverage.indexed, 1);
});

test("a damaged history does not stop the server or its searches", async (t) => {
  const project = createProject(t, { "docs/a.md": "El preaviso es de treinta días." });
  project.write("quodix.config.json", config({ retrieval: { rerank: false } }));
  project.run("sync");
  writeFileSync(join(project.root, ".quodix", "history.db"), "damaged".repeat(1000));
  const { call } = await connect(project, true);
  await call("kb_sync");
  const { results, warnings } = await call("kb_search", { query: "preaviso" });
  assert.deepEqual([results.length, warnings], [1, ["The history of searches is not available."]]);
  assert.deepEqual((await call("kb_history")).warnings, ["The history of searches is not available."]);
});

test("a damaged history is not mentioned when the user turned it off", async (t) => {
  const project = createProject(t, { "docs/a.md": "El preaviso es de treinta días." });
  project.write("quodix.config.json", config({ retrieval: { rerank: false }, history: { enabled: false } }));
  project.run("sync");
  writeFileSync(join(project.root, ".quodix", "history.db"), "damaged".repeat(1000));
  const { call } = await connect(project, true);
  await call("kb_sync");
  assert.deepEqual((await call("kb_search", { query: "preaviso" })).warnings, []);
  assert.equal((await call("kb_history")).enabled, false);
});

test("the server stops with a clear error when the project is not valid", (t) => {
  const { base, cliArgs, env } = createProject(t);
  const { status, stdout, stderr } = spawnSync(process.execPath, [...cliArgs, "serve", "--project", base], { encoding: "utf8", env });
  assert.deepEqual([status, stdout], [1, ""]);
  assert.match(stderr, /^quodix\.config\.json not found in /);
});
