import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";

export const CONFIG_FILE = "quodix.config.json";

export interface Project {
  root: string;
  name: string;
  /** Absolute, resolved and inside the root. */
  knowledgeDirs: string[];
  retrieval: { topK: number; maxTokens: number; rerank: boolean };
  history: { enabled: boolean; retentionDays: number };
}

/** An error the user can fix. The CLI prints its message without a stack trace. */
export class UserError extends Error {}

export const isInside = (root: string, path: string): boolean => {
  const rel = relative(root, path);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};

/** On Windows, opening one of these paths sends the user's credentials to its server. */
export const isNetworkPath = (path: string): boolean => process.platform === "win32" && /^[\\/]{2}/.test(path);

function resolveFolder(root: string, dir: string): string {
  const path = resolve(root, dir);
  if (isNetworkPath(path) && !isInside(root, path)) throw new UserError(`Folder is outside the project: ${dir}`);
  if (!existsSync(path) || !statSync(path).isDirectory()) throw new UserError(`Folder not found: ${dir}`);
  const real = realpathSync.native(path);
  // A link must not lead outside either. A cloned repository could index private folders with it.
  if (!isInside(root, real)) throw new UserError(`Folder is outside the project: ${dir}`);
  return real;
}

function readInteger(value: unknown, name: string, fallback: number, min: number, max: number): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    throw new UserError(`${CONFIG_FILE}: "${name}" must be a whole number from ${min} to ${max}`);
  }
  return value as number;
}

export function loadProject(directory: string): Project {
  const root = realpathSync.native(directory);
  const file = join(root, CONFIG_FILE);
  if (!existsSync(file)) throw new UserError(`${CONFIG_FILE} not found in ${root}. Run "quodix init --dir <folder>" first.`);

  let config: unknown;
  try {
    config = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new UserError(`${CONFIG_FILE} is not valid JSON: ${(error as Error).message}`);
  }
  const { project_name: name, knowledge_dirs: dirs, retrieval, history } = (config ?? {}) as Record<string, unknown>;
  if (typeof name !== "string" || !name) throw new UserError(`${CONFIG_FILE}: "project_name" must be a non-empty string`);
  if (!Array.isArray(dirs) || !dirs.length || !dirs.every((d) => typeof d === "string")) {
    throw new UserError(`${CONFIG_FILE}: "knowledge_dirs" must be a non-empty list of folders`);
  }
  const { top_k: topK, max_tokens_per_response: maxTokens, rerank = true } = (retrieval ?? {}) as Record<string, unknown>;
  if (typeof rerank !== "boolean") throw new UserError(`${CONFIG_FILE}: "retrieval.rerank" must be true or false`);
  const { enabled = true, retention_days: retentionDays } = (history ?? {}) as Record<string, unknown>;
  if (typeof enabled !== "boolean") throw new UserError(`${CONFIG_FILE}: "history.enabled" must be true or false`);
  return {
    root,
    name,
    knowledgeDirs: dirs.map((dir) => resolveFolder(root, dir)),
    retrieval: {
      topK: readInteger(topK, "retrieval.top_k", 6, 1, 50),
      // The minimum always leaves room for one complete passage.
      maxTokens: readInteger(maxTokens, "retrieval.max_tokens_per_response", 3000, 500, 100_000),
      rerank,
    },
    history: { enabled, retentionDays: readInteger(retentionDays, "history.retention_days", 90, 1, 36_500) },
  };
}

/** Relative to the project, with forward slashes. Empty for the project folder itself. */
export function projectFolder(project: Project, folder: string): string {
  return relative(project.root, resolveFolder(project.root, folder)).replaceAll(sep, "/");
}

/** Relative to the project, with forward slashes. The file does not need to exist. */
export function projectFile(project: Project, directory: string, file: string): string {
  return relative(project.root, resolve(directory, file)).replaceAll(sep, "/");
}

/** Whether a file is still the version with this hash. "unknown" means that it could not be read. */
export type FileState = "current" | "changed" | "missing" | "unknown";

export async function fileState(project: Project, path: string, sha256: string): Promise<FileState> {
  try {
    const current = createHash("sha256").update(await readFile(join(project.root, path))).digest("hex");
    return current === sha256 ? "current" : "changed";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unknown";
  }
}

export function initProject(directory: string, dirs: string[]): string {
  const root = realpathSync.native(directory);
  const file = join(root, CONFIG_FILE);
  if (existsSync(file)) throw new UserError(`${CONFIG_FILE} already exists`);
  const knowledgeDirs = dirs.map((dir) => {
    const rel = relative(root, resolveFolder(root, dir)).replaceAll(sep, "/");
    return rel ? `./${rel}` : ".";
  });
  writeFileSync(file, `${JSON.stringify({ project_name: basename(root) || "project", knowledge_dirs: knowledgeDirs }, null, 2)}\n`, { flag: "wx" });
  return file;
}

/** Lives outside the repository so document text is never committed by accident. */
export function dataDir(): string {
  return join(userDataDir(), "quodix");
}

function userDataDir(): string {
  if (process.platform === "win32") return process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support");
  return process.env.XDG_DATA_HOME || join(homedir(), ".local", "share");
}

export function projectDataDir(root: string): string {
  const id = createHash("sha256").update(root).digest("hex").slice(0, 16);
  return join(dataDir(), "projects", id);
}
