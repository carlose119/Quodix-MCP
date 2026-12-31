import { createHash } from "node:crypto";
import { createReadStream, existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { isOwnData, projectDataDir } from "./data.ts";
import { History } from "./history.ts";
import { findLinks } from "./link.ts";
import { EMBEDDER, modelsDir, OCR, RERANKER } from "./models.ts";
import type { UnreadableReason } from "./parse.ts";
import { fileState, loadProject, type Project } from "./project.ts";
import { DamagedIndexError, Store } from "./store.ts";
import { findFiles } from "./sync.ts";
import { describeUnsupported, pageRanges, print } from "./terminal.ts";

const UNREADABLE: Record<UnreadableReason, string> = {
  encrypted: "It is password-protected. Replace it with a copy without a password.",
  corrupt: "It is damaged or not a valid file. Replace it with a good copy.",
  no_text: "No text was found in it, not even in its images.",
  too_large: "It is too large. Split it into smaller files.",
  not_utf8: "It is not UTF-8 text. Save it as UTF-8.",
};

/** One line per result. A line break in a file name could otherwise imitate another result. */
function report(level: "ok" | "warning" | "problem", text: string): void {
  print(`${level.padEnd(7)} ${text.replaceAll("\n", " ")}`);
  if (level === "problem") process.exitCode = 1;
}

const message = (error: unknown): string => (error as Error).message;

function checkDataFolder(dataDir: string): void {
  // The first sync creates the missing folders.
  let folder = dataDir;
  while (!existsSync(folder) && dirname(folder) !== folder) folder = dirname(folder);
  // Windows only tells whether a folder can be written when something is written in it.
  const file = join(folder, `doctor-${process.pid}.tmp`);
  try {
    writeFileSync(file, "", { flag: "wx" });
    rmSync(file);
    report("ok", `Data folder: ${folder} can be written`);
  } catch (error) {
    report("problem", `Data folder: ${message(error)}. Give your user permission to write in it.`);
  }
}

async function checkIndex(project: Project, dataDir: string): Promise<void> {
  // Opening it would create it.
  if (!existsSync(join(dataDir, "index.db"))) return report("warning", 'Index: not created yet. Run "quodix sync".');
  if (!isOwnData(project.root)) {
    return report("warning", 'Index: not created on this computer, so it is not used. Run "quodix sync" to create it.');
  }
  let store: Store | undefined;
  try {
    if (Store.isOutdated(dataDir)) {
      return report("warning", 'Index: created by an older version. Run "quodix sync" to fill it again.');
    }
    store = new Store(dataDir);
    if (!store.isHealthy()) throw new DamagedIndexError();
    const { indexed, unreadable, pending, partial } = store.coverage();
    const summary = `Index: ${indexed} searchable${partial ? ` (${partial} only in part)` : ""}, ${unreadable} unreadable`;
    if (!indexed) {
      report("warning", 'Index: no document can be searched. Add documents to the folders of the project and run "quodix sync".');
    } else if (pending) {
      report("warning", `${summary}, ${pending} found only by exact words. Run "quodix sync" to finish it.`);
    } else report("ok", summary);
    await checkFiles(project, store);
  } catch (error) {
    report("problem", `Index: ${message(error)}`);
  } finally {
    store?.close();
  }
}

async function checkFiles(project: Project, store: Store): Promise<void> {
  const documents = store.documents();
  for (const { path, unreadable, emptyPages } of documents) {
    if (unreadable) report("warning", `Unreadable: ${path}. ${UNREADABLE[unreadable]}`);
    if (emptyPages.length) {
      report("warning", `Pages without text: ${path} (${pageRanges(emptyPages)}). They may be blank, or have images without readable text.`);
    }
  }
  const images = documents.filter((document) => document.ocrPending).length;
  if (images) report("warning", `Images: ${images} files have pages that were not read yet. Run "quodix sync".`);
  let changed = 0;
  const closed: string[] = [];
  for (const { path, sha256 } of documents) {
    const state = await fileState(project, path, sha256);
    if (state === "changed" || state === "missing") changed++;
    if (state === "unknown") closed.push(path);
  }
  if (changed) report("warning", `Files: ${changed} changed or deleted since the last sync. Run "quodix sync".`);
  else if (documents.length && !closed.length) report("ok", "Files: no changes since the last sync");
  for (const path of closed) {
    report("warning", `Cannot be opened: ${path}. Check its permissions and that no other program is using it.`);
  }
}

async function checkModel({ name, files }: typeof EMBEDDER): Promise<void> {
  let missing = false;
  let failed = false;
  for (const [file, sha256] of Object.entries(files)) {
    const path = join(modelsDir(), name, file);
    if (!existsSync(path)) {
      missing = true;
      continue;
    }
    try {
      const hash = createHash("sha256");
      await pipeline(createReadStream(path), hash);
      if (hash.digest("hex") === sha256) continue;
      report("problem", `Model ${name}: damaged. Delete ${path} and run "quodix sync" to download it again.`);
    } catch (error) {
      report("problem", `Model ${name}: ${message(error)}. Give your user permission to read it.`);
    }
    failed = true;
  }
  if (missing) report("warning", `Model ${name}: not downloaded completely. Run "quodix sync" to download it.`);
  else if (!failed) report("ok", `Model ${name}: complete`);
}

function checkHistory(project: Project, dataDir: string): void {
  const { enabled, retentionDays } = project.history;
  if (!enabled) return report("ok", "History: turned off");
  // Opening it would create it.
  if (!History.exists(dataDir) || !isOwnData(project.root)) return report("ok", "History: no searches yet");
  try {
    new History(dataDir, retentionDays).close();
    report("ok", "History: can be opened");
  } catch (error) {
    report("warning", `History: ${message(error)}. Searches still work, but they are not saved. ` +
      `If it is damaged, move ${join(dataDir, "history.db")} to another folder to start a new one.`);
  }
}

function checkAgents(project: Project): void {
  const links = findLinks(project);
  if (!links.length) report("warning", 'No agent is connected to this project. Run "quodix link <agent>".');
  for (const { agent, global, problem } of links) {
    if (problem) report("problem", `Agent ${agent}: ${problem}`);
    else report("ok", `Agent ${agent}: connected${global ? " to all your projects" : ""}`);
  }
}

export async function runDoctor(args: string[]): Promise<void> {
  parseArgs({ args });
  let project: Project;
  try {
    project = loadProject(process.cwd());
  } catch (error) {
    return report("problem", `Configuration: ${message(error)}`);
  }
  report("ok", `Configuration: ${project.knowledgeDirs.length} ${project.knowledgeDirs.length === 1 ? "folder" : "folders"}`);
  const dataDir = projectDataDir(project.root);
  checkDataFolder(dataDir);
  for (const text of describeUnsupported(findFiles(project).unsupported)) report("warning", text);
  await checkIndex(project, dataDir);
  await checkModel(EMBEDDER);
  if (project.retrieval.rerank) await checkModel(RERANKER);
  // Only downloaded when a document has images.
  if (existsSync(join(modelsDir(), OCR.name))) await checkModel(OCR);
  checkHistory(project, dataDir);
  checkAgents(project);
}
