import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import ignore from "ignore";
import { chunkBlocks } from "./chunk.ts";
import { download, modelsDir, OCR } from "./models.ts";
import { isSupported, isUnsupportedDocument, parseDocument, UnreadableError, type LoadOcr, type UnreadableReason } from "./parse.ts";
import { DATA_FOLDER, type Project } from "./project.ts";
import type { DocumentContent, Store } from "./store.ts";

export interface SyncReport {
  added: string[];
  updated: string[];
  removed: string[];
  unchanged: number;
  /** Every indexed file whose content cannot be searched, not only the new ones. */
  unreadable: { path: string; reason: UnreadableReason }[];
  /** PDF files with some pages without text. */
  partial: { path: string; pages: number[] }[];
  /** Documents in formats that Quodix cannot read. */
  unsupported: string[];
  /** Files and folders that could not be processed. Their last indexed version is kept. */
  failed: { path: string; error: string }[];
  /** Why the pages that are images could not be read. The next sync tries again. */
  ocrError?: string;
  /** Symbolic links are never followed. */
  skippedLinks: string[];
}

export function findFiles(project: Project): { files: string[]; unsupported: string[]; links: string[]; failed: SyncReport["failed"] } {
  const ignoreFile = join(project.root, ".quodixignore");
  const rules = ignore().add(existsSync(ignoreFile) ? readFileSync(ignoreFile, "utf8") : "");
  const files = new Set<string>();
  const links = new Set<string>();
  const unsupported = new Set<string>();
  const failed = new Map<string, string>();
  const walk = (directory: string) => {
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch (error) {
      failed.set(relative(project.root, directory).replaceAll(sep, "/"), (error as Error).message);
      return;
    }
    for (const entry of entries) {
      const absolute = join(directory, entry.name);
      const path = relative(project.root, absolute).replaceAll(sep, "/");
      if (path === DATA_FOLDER) continue;
      if (rules.ignores(entry.isDirectory() ? `${path}/` : path)) continue;
      if (entry.isSymbolicLink()) links.add(path);
      else if (entry.isDirectory()) walk(absolute);
      // Word keeps a "~$name.docx" lock file next to every open document.
      else if (!entry.isFile() || entry.name.startsWith("~$")) continue;
      else if (isSupported(path)) files.add(path);
      else if (isUnsupportedDocument(path)) unsupported.add(path);
    }
  };
  project.knowledgeDirs.forEach(walk);
  return {
    files: [...files].sort(),
    unsupported: [...unsupported].sort(),
    links: [...links].sort(),
    failed: [...failed].map(([path, error]) => ({ path, error })),
  };
}

async function readContent(path: string, data: Buffer, loadOcr?: LoadOcr, onOcrError?: (message: string) => void): Promise<DocumentContent> {
  try {
    const { blocks, emptyPages, ocrError } = await parseDocument(path, data, loadOcr);
    if (ocrError) onOcrError?.(ocrError);
    return { blocks, emptyPages, chunks: chunkBlocks(blocks) };
  } catch (error) {
    if (error instanceof UnreadableError) return { unreadable: error.reason };
    throw error;
  }
}

export async function sync(project: Project, store: Store, options: { rebuild?: boolean } = {}): Promise<SyncReport> {
  const { files, unsupported, links, failed } = findFiles(project);
  const known = new Map(store.documents().map((document) => [document.path, document]));
  const report: SyncReport = {
    added: [], updated: [], removed: [], unchanged: 0, unreadable: [], partial: [], unsupported, failed, skippedLinks: links,
  };

  // Downloaded once, and only when a document needs it.
  let ocr: Promise<string | undefined> | undefined;
  const loadOcr = () => (ocr ??= download(OCR).then(() => join(modelsDir(), OCR.name), (error: Error) => {
    report.ocrError = error.message;
    return undefined;
  }));

  /** Read after all the text, because one scanned book can take minutes. */
  const scans: { path: string; state: "new" | "changed" | "pending" }[] = [];

  for (const path of files) {
    const previous = known.get(path);
    let sha256: string;
    let content: DocumentContent;
    try {
      const data = await readFile(join(project.root, path));
      sha256 = createHash("sha256").update(data).digest("hex");
      if (previous?.sha256 === sha256 && !options.rebuild) {
        if (previous.ocrPending) scans.push({ path, state: "pending" });
        else report.unchanged++;
        continue;
      }
      content = await readContent(path, data);
    } catch (error) {
      report.failed.push({ path, error: (error as Error).message });
      continue;
    }
    const hasImages = "unreadable" in content ? content.unreadable === "no_text" && /\.pdf$/i.test(path) : content.emptyPages.length > 0;
    if (hasImages && previous && !previous.unreadable) {
      // Its last version stays until the images of the new one have been read.
      scans.push({ path, state: "changed" });
      continue;
    }
    store.replaceDocument(path, sha256, content, hasImages);
    if (hasImages) scans.push({ path, state: "new" });
    (previous ? report.updated : report.added).push(path);
  }

  const present = new Set(files);
  // A folder that could not be listed says nothing about its documents.
  const isUnknown = (path: string) => failed.some((folder) => folder.path === "" || path.startsWith(`${folder.path}/`));
  for (const path of known.keys()) {
    if (present.has(path) || isUnknown(path)) continue;
    store.removeDocument(path);
    report.removed.push(path);
  }
  for (const { path, state } of scans) {
    const hasOcr = (await loadOcr()) !== undefined;
    if (!hasOcr && state === "pending") report.unchanged++;
    if (!hasOcr && state !== "changed") continue;
    let ocrFailed = false;
    let sha256: string;
    let content: DocumentContent;
    try {
      const data = await readFile(join(project.root, path));
      sha256 = createHash("sha256").update(data).digest("hex");
      content = await readContent(path, data, loadOcr, (error) => {
        report.ocrError ??= `${path}: ${error}`;
        ocrFailed = true;
      });
    } catch (error) {
      // It keeps the text that it already had.
      report.failed.push({ path, error: (error as Error).message });
      continue;
    }
    store.replaceDocument(path, sha256, content, ocrFailed || !hasOcr);
    if (state !== "new") report.updated.push(path);
  }
  report.unreadable = store.documents().flatMap(({ path, unreadable }) => (unreadable ? [{ path, reason: unreadable }] : []));
  report.partial = store.documents().flatMap(({ path, emptyPages: pages }) => (pages.length ? [{ path, pages }] : []));
  return report;
}
