#!/usr/bin/env node
import { parseArgs } from "node:util";
import { embedPending } from "./models.ts";
import { initProject, loadProject, projectDataDir, UserError } from "./project.ts";
import { search } from "./search.ts";
import { Store, type SearchHit } from "./store.ts";
import { sync } from "./sync.ts";

const HELP = `Usage: quodix <command>

Commands:
  init --dir <folder>   Create quodix.config.json. Repeat --dir for more folders
  sync [--rebuild]      Index new, changed and deleted documents. --rebuild indexes all of them again
  search <question>     Show the passages an agent would receive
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
    for (const { path, reason } of report.unreadable) console.warn(`Unreadable: ${path} (${REASONS[reason]})`);
    for (const { path, pages } of report.partial) console.warn(`Pages without text: ${path} (${pages.join(", ")}); they may be scans`);
    for (const path of report.skippedLinks) console.warn(`Skipped symbolic link: ${path}`);
    for (const { path, error } of report.failed) console.error(`Failed: ${path} (${error})`);
    if (report.failed.length) process.exitCode = 1;
    await embedPending(store);
  } finally {
    store.close();
  }
}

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
  const store = new Store(projectDataDir(project.root));
  try {
    const { results, coverage } = await search(store, query, { ...project.retrieval, ...values });
    if (results.length) console.log(results.map((hit) => `${describeLocation(hit)}\n${hit.text}\n`).join("\n"));
    else console.log("No evidence found in the indexed documents.");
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
