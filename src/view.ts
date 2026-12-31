import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { LiteParse } from "@llamaindex/liteparse";
import { projectDataDir } from "./data.ts";
import { fileState, UserError, type Project } from "./project.ts";
import type { Box, Store } from "./store.ts";
import { verifyQuote } from "./verify.ts";

export interface Passage {
  path: string;
  sha256: string;
  page?: number;
  ocr?: true;
  /** Where the passage is in its page. */
  boxes: Box[];
}

/** Accepts the id of a citation or a quote. */
export async function findPassage(project: Project, store: Store, target: string, path?: string): Promise<Passage> {
  if (/^c_[0-9a-f]{12}$/.test(target)) {
    const found = store.citation(target);
    if (!found) throw new UserError(`Unknown citation: ${target}. Its document may have changed. Search again.`);
    const { hit, documentId, firstBlock, lastBlock } = found;
    if (path !== undefined && path !== hit.path) throw new UserError(`The citation ${target} is from ${hit.path}, not from ${path}.`);
    return { ...hit, boxes: store.boxes(documentId, firstBlock, lastBlock) };
  }
  const { matches } = await verifyQuote(project, store, target, path);
  if (!matches.length) throw new UserError("The quote is not in the indexed text.");
  return matches.find(({ file }) => file === "current") ?? matches[0]!;
}

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** The page as an image, because scans have no text to highlight. The names of files are untrusted. */
function pageHtml(file: string, { path, page, ocr, boxes }: Passage, size: { width: number; height: number }, png: Buffer): string {
  const percent = (value: number, total: number) => `${((100 * value) / total).toFixed(2)}%`;
  const marks = boxes.map(([x, y, width, height]) => `<div class="mark" style="left:${percent(x, size.width)};top:${
    percent(y, size.height)};width:${percent(width, size.width)};height:${percent(height, size.height)}"></div>`).join("");
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${escapeHtml(path)}, page ${page}</title>
<style>
body { margin: 0; background: #e8e8e8; color: #222; font: 16px system-ui, sans-serif; }
header { padding: 12px 16px; background: #fff; border-bottom: 1px solid #ccc; }
main { position: relative; max-width: 900px; margin: 16px auto; box-shadow: 0 1px 6px #0004; }
img { display: block; width: 100%; }
.mark { position: absolute; background: #ffe60066; outline: 2px solid #e0a800; }
</style>
<header><strong>${escapeHtml(path)}</strong>, page ${page}. <a href="${escapeHtml(`${pathToFileURL(file).href}#page=${page}`)}">Open the complete file</a>${
  ocr ? "<br>This page was read from an image. Compare the quoted text with it." : ""}</header>
<main><img alt="Page ${page}" src="data:image/png;base64,${png.toString("base64")}">${marks}</main>
</html>
`;
}

/** Returns the file to open: the page with the passage highlighted, or the document when it has no pages. */
export async function createView(project: Project, passage: Passage): Promise<string> {
  const { path, page, sha256 } = passage;
  const state = await fileState(project, path, sha256);
  if (state !== "current") {
    throw new UserError(`${path} ${state === "changed" ? "has changed since it was indexed. Run \"quodix sync\"" : "cannot be read"}.`);
  }
  const file = join(project.root, path);
  if (extname(path).toLowerCase() !== ".pdf") return file;
  const parser = new LiteParse({ ocrEnabled: false, quiet: true, extractScreenshots: true, targetPages: String(page), dpi: 130 });
  const { pages, screenshots } = await parser.parse(readFileSync(file));
  // Replaced each time, because it has a page of a private document.
  const view = join(projectDataDir(project.root), "view.html");
  writeFileSync(view, pageHtml(file, passage, pages[0]!, screenshots![0]!.imageBuffer), { mode: 0o600 });
  return view;
}

/** Opens a file with the default program of the user. */
export function openFile(file: string): Promise<void> {
  const [command, ...args] = process.platform === "win32"
    ? [join(process.env.SystemRoot ?? "C:\\Windows", "System32", "rundll32.exe"), "url.dll,FileProtocolHandler", file]
    : [process.platform === "darwin" ? "open" : "xdg-open", file];
  return new Promise((resolve, reject) => {
    const child = spawn(command!, args, { detached: true, stdio: "ignore" });
    child.once("error", (error) => reject(new UserError(`Could not open ${file}: ${error.message}`)));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
