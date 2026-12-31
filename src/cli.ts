#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { openDataDir } from "./data.ts";
import { runDoctor } from "./doctor.ts";
import { runEval } from "./eval.ts";
import { History } from "./history.ts";
import { runLink } from "./link.ts";
import { download, embedPending, RERANKER } from "./models.ts";
import { FILE_TYPES } from "./parse.ts";
import { initProject, loadProject, projectFile, projectFolder, UserError } from "./project.ts";
import { search } from "./search.ts";
import { serve } from "./server.ts";
import { Session } from "./session.ts";
import { Store, type Location } from "./store.ts";
import { sync } from "./sync.ts";
import { describeUnsupported, pageRanges, print, warn } from "./terminal.ts";
import { verifyQuote } from "./verify.ts";
import { createView, findPassage, openFile } from "./view.ts";

const HELP = `Usage: quodix <command>

Commands:
  init --dir <folder>   Create quodix.config.json. Repeat --dir for more folders
  sync [--rebuild]      Index new, changed and deleted documents. --rebuild indexes all of them again
  search <question>     Show the passages an agent would receive, and an estimate of the evidence
    --folder <folder>   Search only in this folder
    --type <type>       Search only in pdf, docx, md or txt files
  verify <quote>        Check that a quote is in the documents, word for word, and where.
                        Exits with 1 when it is not
    --file <file>       Check only this file
  open <quote>          Show the page of a quote with its passage highlighted. Also accepts the id of a
                        citation, such as c_1a2b3c4d5e6f
    --file <file>       Look for the quote only in this file
    --print             Show the file to open, without opening it
  history               Show the searches made by agents
  history search <text> Show the ones that include a text
  history purge         Delete the ones --before <YYYY-MM-DD>, or --all
  link <agent>          Connect an agent to this project: claude-code, codex, pi, gentle-shell or
                        claude-desktop. It shows the change and asks before applying it
    --global            Connect it to all your projects. Each one only sees its own documents
    --yes               Apply the change without asking
  link --print          Show the configuration to connect any other agent by hand
  doctor                Look for problems in the project, its index, the models and the agents
  eval <questions.yaml> Measure the search with your own questions
  serve                 Start the MCP server, which agents run by themselves
    --project <folder>  Project folder. By default, the folder where the agent is open

Run the other commands from the project folder.
`;

const REASONS = {
  encrypted: "password-protected",
  corrupt: "damaged or not a valid file",
  no_text: "no text, not even in its images",
  not_utf8: "not UTF-8 text",
  too_large: "too large",
};

function init(args: string[]): void {
  const { values } = parseArgs({ args, options: { dir: { type: "string", multiple: true } } });
  if (!values.dir?.length) throw new UserError('Missing --dir. Example: quodix init --dir ./docs');
  console.log(`Created ${initProject(process.cwd(), values.dir)}`);
}

async function runSync(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { rebuild: { type: "boolean" } } });
  const project = loadProject(process.cwd());
  const dataDir = openDataDir(project.root);
  const store = values.rebuild ? Store.rebuild(dataDir) : new Store(dataDir);
  try {
    const report = await sync(project, store, values);
    console.log(`${report.added.length} added, ${report.updated.length} updated, ${report.removed.length} removed, ${report.unchanged} unchanged`);
    for (const { path, reason } of report.unreadable) warn(`Unreadable: ${path} (${REASONS[reason]})`);
    for (const { path, pages } of report.partial) warn(`Pages without text: ${path} (${pageRanges(pages)}); they may be blank or have images without text`);
    if (report.ocrError) warn(`The pages that are images were not read. ${report.ocrError}\nRun "quodix sync" again to read them.`);
    describeUnsupported(report.unsupported).forEach(warn);
    for (const path of report.skippedLinks) warn(`Skipped symbolic link: ${path}`);
    for (const { path, error } of report.failed) warn(`Failed: ${path} (${error})`);
    if (report.failed.length) process.exitCode = 1;
    if (report.removed.length && History.exists(dataDir)) {
      const history = new History(dataDir, project.history.retentionDays);
      const cited = history.countCited(report.removed);
      history.close();
      if (cited) warn(`The history still quotes ${cited} of the removed files. Use "quodix history purge" to delete it.`);
    }
    try {
      await embedPending(store);
      // Downloaded here because an agent would give up waiting on its first question.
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

function describeLocation({ path, page, ocr, paragraphs, lines, section }: Location & { path: string; section: string[] }): string {
  return [
    path,
    ...(page ? [`page ${page}`] : []),
    ...(ocr ? ["read from an image"] : []),
    ...(paragraphs ? [range("paragraph", paragraphs)] : []),
    ...(lines ? [range("line", lines)] : []),
    ...section.slice(-1),
  ].join(", ");
}

function warnNotIndexed(indexed: number): void {
  if (!indexed) warn('No documents are indexed. Run "quodix sync" first.');
}

function warnIncomplete({ unreadable, partial }: { unreadable: number; partial: number }): void {
  if (unreadable + partial) warn(`Files not searched completely: ${unreadable + partial}. Run "quodix sync" for details.`);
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
  const store = new Store(openDataDir(project.root));
  try {
    const { evidence, results, coverage, warnings } = await search(store, query, { ...project.retrieval, folder, type });
    if (results.length) print(`${EVIDENCE[evidence]}\n`);
    if (results.length) print(results.map((hit) => `${describeLocation(hit)}\n${hit.text}\n`).join("\n"));
    else console.log("No evidence found in the indexed documents.");
    warnings.forEach(warn);
    warnNotIndexed(coverage.indexed);
    if (coverage.pending) console.warn(`${coverage.pending} documents can only be found by exact words until "quodix sync" finishes.`);
    warnIncomplete(coverage);
  } finally {
    store.close();
  }
}

const QUOTE = {
  exact: "Found: the quote is exact.",
  normalized: "Found: the words are the same. Only spaces, line breaks or quotation marks differ.",
  not_found: "Not found in the indexed text. If the documents have changed, run \"quodix sync\" first.",
};

const FILE_WARNINGS = {
  changed: "The file has changed since it was indexed. Run \"quodix sync\" and check the quote again.",
  missing: "The file no longer exists.",
  unknown: "The file could not be read, so it may have changed.",
};

async function runVerify(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { file: { type: "string" } } });
  if (!positionals.length) throw new UserError('Missing quote. Example: quodix verify "thirty days"');
  const project = loadProject(process.cwd());
  const store = new Store(openDataDir(project.root));
  try {
    const file = values.file === undefined ? undefined : projectFile(project, process.cwd(), values.file);
    const { status, matches, coverage } = await verifyQuote(project, store, positionals.join(" "), file);
    print(QUOTE[status]);
    for (const match of matches) {
      print(`\n${describeLocation(match)}\n${match.passage}`);
      if (match.file !== "current") warn(`${match.path}: ${FILE_WARNINGS[match.file]}`);
    }
    if (status === "not_found") {
      warnNotIndexed(coverage.indexed);
      warnIncomplete(coverage);
      process.exitCode = 1;
    }
  } finally {
    store.close();
  }
}

async function runOpen(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, options: { file: { type: "string" }, print: { type: "boolean" } },
  });
  if (!positionals.length) throw new UserError('Missing quote. Example: quodix open "thirty days"');
  const project = loadProject(process.cwd());
  const store = new Store(openDataDir(project.root));
  try {
    const path = values.file === undefined ? undefined : projectFile(project, process.cwd(), values.file);
    const passage = await findPassage(project, store, positionals.join(" "), path);
    const file = await createView(project, passage);
    print(values.print ? file : `Opening ${passage.path}${passage.page ? `, page ${passage.page}` : ""}`);
    if (!values.print) await openFile(file);
  } finally {
    store.close();
  }
}

function runHistory(args: string[]): void {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, options: { before: { type: "string" }, all: { type: "boolean" } },
  });
  const [action, ...words] = positionals;
  if (action !== undefined && action !== "search" && action !== "purge") throw new UserError(`Unknown history command: ${action}`);
  if (action === "search" && !words.length) throw new UserError('Missing text. Example: quodix history search "notice"');
  if (action !== "purge" && (values.before !== undefined || values.all)) throw new UserError("--before and --all only work with purge");
  if (action === "purge") {
    if ((values.before === undefined) === !values.all) throw new UserError("Use either --before <YYYY-MM-DD> or --all");
    if (values.before !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(values.before) || Number.isNaN(Date.parse(values.before)))) {
      throw new UserError(`Not a date: ${values.before}. Use YYYY-MM-DD`);
    }
  }
  const project = loadProject(process.cwd());
  const history = new History(openDataDir(project.root), project.history.retentionDays);
  try {
    if (action === "purge") {
      const { deleted, erased } = history.purge(values.before);
      console.log(`${deleted} searches deleted`);
      if (!erased) warn("An agent is using the history, so some deleted text may stay on disk until it closes.");
      return;
    }
    const entries = history.list({ search: words.join(" ") || undefined, limit: 50 });
    if (!entries.length) console.log("No searches found.");
    for (const { at, client, query, evidence, latencyMs, citations } of entries) {
      print([
        `${at.slice(0, 16).replace("T", " ")} UTC, ${client ?? "unknown agent"}, ${latencyMs} ms, evidence ${evidence}`,
        query,
        ...citations.map((hit) => `  ${hit.citationId}  ${describeLocation(hit)}`),
        "",
      ].join("\n"));
    }
  } finally {
    history.close();
  }
}

function runServe(args: string[]): void {
  const { values } = parseArgs({ args, options: { project: { type: "string" } } });
  // Standard output belongs to the protocol. A stray message from a library would break it.
  console.log = console.info = console.error;
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  // Without --project, the agent may have started it in a folder that does not use Quodix.
  if (values.project !== undefined) loadProject(resolve(values.project));
  serve(new Session(realpathSync.native(resolve(values.project ?? "."))), version);
}

async function main([command, ...args]: string[]): Promise<void> {
  if (command === "init") init(args);
  else if (command === "sync") await runSync(args);
  else if (command === "search") await runSearch(args);
  else if (command === "verify") await runVerify(args);
  else if (command === "open") await runOpen(args);
  else if (command === "history") runHistory(args);
  else if (command === "serve") runServe(args);
  else if (command === "link") await runLink(args);
  else if (command === "doctor") await runDoctor(args);
  else if (command === "eval") await runEval(args);
  else if (!command || command === "--help" || command === "-h") console.log(HELP);
  else throw new UserError(`Unknown command: ${command}\n\n${HELP}`);
}

main(process.argv.slice(2)).catch((error: Error & { code?: string }) => {
  const expected = error instanceof UserError || error.code?.startsWith("ERR_PARSE_ARGS");
  if (expected) warn(error.message);
  else console.error(error);
  process.exitCode = 1;
});
