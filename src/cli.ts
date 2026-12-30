#!/usr/bin/env node
import { parseArgs } from "node:util";
import { download, EMBEDDER, embedPending, RERANKER } from "./models.ts";
import { FILE_TYPES } from "./parse.ts";
import { initProject, loadProject, projectDataDir, projectFolder, UserError } from "./project.ts";
import { search } from "./search.ts";
import { Store, type SearchHit } from "./store.ts";
import { sync } from "./sync.ts";

const HELP = `Usage: quodix <command>

Commands:
  init --dir <folder>   Create quodix.config.json. Repeat --dir for more folders
  sync [--rebuild]      Index new, changed and deleted documents. --rebuild indexes all of them again
  search <question>     Show the passages an agent would receive, and an estimate of the evidence
    --folder <folder>   Search only in this folder
    --type <type>       Search only in pdf, docx, md or txt files

Run every command from the project folder.
`;

const REASONS = {
  encrypted: "password-protected",
  corrupt: "damaged or not a valid file",
  no_text: "no text; it may be a scan",
  not_utf8: "not UTF-8 text",
};

/** File names and document text are untrusted and could contain terminal control sequences. */
const printable = (text: string): string => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "\ufffd");

const print = (text: string) => console.log(printable(text));
const warn = (text: string) => console.warn(printable(text));

function init(args: string[]): void {
  const { values } = parseArgs({ args, options: { dir: { type: "string", multiple: true } } });
  if (!values.dir?.length) throw new UserError('Missing --dir. Example: quodix init --dir ./docs');
  console.log(`Created ${initProject(process.cwd(), values.dir)}`);
}

async function runSync(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { rebuild: { type: "boolean" } } });
  const project = loadProject(process.cwd());
  const store = new Store(projectDataDir(project.root));
  try {
    const report = await sync(project, store, values);
    console.log(`${report.added.length} added, ${report.updated.length} updated, ${report.removed.length} removed, ${report.unchanged} unchanged`);
    for (const { path, reason } of report.unreadable) warn(`Unreadable: ${path} (${REASONS[reason]})`);
    for (const { path, pages } of report.partial) warn(`Pages without text: ${path} (${pages.join(", ")}); they may be scans`);
    for (const path of report.skippedLinks) warn(`Skipped symbolic link: ${path}`);
    for (const { path, error } of report.failed) warn(`Failed: ${path} (${error})`);
    if (report.failed.length) process.exitCode = 1;
    try {
      await embedPending(store);
      // Downloaded here because an agent would give up waiting on its first question.
      await download(EMBEDDER);
      if (project.retrieval.rerank) await download(RERANKER);
    } catch (error) {
      if (!(error instanceof UserError)) throw error;
      warn(`The documents are indexed, but the search is limited. ${error.message}\nRun "quodix sync" again to complete it.`);
      process.exitCode = 1;
    }
  } finally {
    store.close();
  }
}

const EVIDENCE = {
  strong: "Evidence: strong. This is an estimate; check the passages.",
  weak: "Evidence: weak. The passages may not answer the question.",
  none: "Evidence: none. The passages are probably unrelated to the question.",
  unrated: "Evidence: unrated",
};

const range = (name: string, [first, last]: [number, number]) =>
  first === last ? `${name} ${first}` : `${name}s ${first}-${last}`;

function describeLocation({ path, page, paragraphs, lines, section }: SearchHit): string {
  return [
    path,
    ...(page ? [`page ${page}`] : []),
    ...(paragraphs ? [range("paragraph", paragraphs)] : []),
    ...(lines ? [range("line", lines)] : []),
    ...section.slice(-1),
  ].join(", ");
}

async function runSearch(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, options: { folder: { type: "string" }, type: { type: "string" } },
  });
  const query = positionals.join(" ").trim();
  if (!query) throw new UserError('Missing question. Example: quodix search "notice period"');
  const project = loadProject(process.cwd());
  const folder = values.folder === undefined ? undefined : projectFolder(project, values.folder);
  const type = values.type?.toLowerCase().replace(/^\./, "");
  if (type !== undefined && !FILE_TYPES.includes(type)) throw new UserError(`Unknown type: ${values.type}. Use ${FILE_TYPES.join(", ")}`);
  const store = new Store(projectDataDir(project.root));
  try {
    const { evidence, results, coverage, warnings } = await search(store, query, { ...project.retrieval, folder, type });
    if (results.length) print(`${EVIDENCE[evidence]}\n`);
    if (results.length) print(results.map((hit) => `${describeLocation(hit)}\n${hit.text}\n`).join("\n"));
    else console.log("No evidence found in the indexed documents.");
    warnings.forEach(warn);
    if (!coverage.indexed) console.warn('No documents are indexed. Run "quodix sync" first.');
    if (coverage.pending) console.warn(`${coverage.pending} documents can only be found by exact words until "quodix sync" finishes.`);
    const missing = coverage.unreadable + coverage.partial;
    if (missing) console.warn(`Files not searched completely: ${missing}. Run "quodix sync" for details.`);
  } finally {
    store.close();
  }
}

async function main([command, ...args]: string[]): Promise<void> {
  if (command === "init") init(args);
  else if (command === "sync") await runSync(args);
  else if (command === "search") await runSearch(args);
  else if (!command || command === "--help" || command === "-h") console.log(HELP);
  else throw new UserError(`Unknown command: ${command}\n\n${HELP}`);
}

main(process.argv.slice(2)).catch((error: Error & { code?: string }) => {
  const expected = error instanceof UserError || error.code?.startsWith("ERR_PARSE_ARGS");
  console.error(expected ? error.message : error);
  process.exitCode = 1;
});
