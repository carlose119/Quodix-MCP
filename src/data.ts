import { createHash, createHmac, randomBytes } from "node:crypto";
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { History } from "./history.ts";
import { DATA_FOLDER, dataDir, UserError } from "./project.ts";

/** The retention of the project is applied when its history is used. */
const KEEP_ALL_DAYS = 36_500;

const DATABASES = ["index.db", "history.db"].flatMap((name) => [name, `${name}-wal`, `${name}-shm`, `${name}-journal`]);

/** Where the index and the history of a project are. It may not exist yet. */
export const projectDataDir = (root: string): string => join(root, DATA_FOLDER);

/** The folder used until version 0.2. */
const oldDataDir = (root: string): string =>
  join(dataDir(), "projects", createHash("sha256").update(root).digest("hex").slice(0, 16));

/** Gives a finished file its name, unless another process did it first. */
function place(temporary: string, target: string): void {
  try {
    linkSync(temporary, target);
  } catch {
    // Some disks have no links.
    if (!existsSync(target)) renameSync(temporary, target);
  } finally {
    rmSync(temporary, { force: true });
  }
}

const temporaryName = (target: string): string => `${target}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;

/** Proves that this computer created a folder. Only the user can read the secret. */
function signature(create: boolean): string | undefined {
  const file = join(dataDir(), "secret");
  if (!existsSync(file)) {
    if (!create) return undefined;
    mkdirSync(dataDir(), { recursive: true });
    const temporary = temporaryName(file);
    writeFileSync(temporary, randomBytes(32), { mode: 0o600 });
    place(temporary, file);
  }
  return createHmac("sha256", readFileSync(file)).update("quodix project data").digest("hex");
}

function rejectLinks(folder: string): void {
  const paths = [folder, ...(existsSync(folder) ? readdirSync(folder).map((name) => join(folder, name)) : [])];
  const link = paths.find((path) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink());
  if (link) throw new UserError(`${link} is a symbolic link. Delete it to use Quodix in this project.`);
}

/**
 * Whether the data was created on this computer. A cloned repository could bring an index with false
 * text, and Quodix would confirm quotes that are not in the documents.
 */
export function isOwnData(root: string): boolean {
  const file = join(projectDataDir(root), "owner");
  return existsSync(file) && readFileSync(file, "utf8") === signature(false);
}

/** Every process writes the same content, so it does not matter which one wins. */
function writeOwner(root: string, folder: string): void {
  const temporary = temporaryName(join(folder, "owner"));
  writeFileSync(temporary, signature(true)!);
  try {
    renameSync(temporary, join(folder, "owner"));
  } catch (error) {
    // Windows cannot replace a file that another process is reading or has just written.
    rmSync(temporary, { force: true });
    if (!isOwnData(root)) throw error;
  }
}

/** Creates the folder of the project, or checks the existing one, before opening its databases. */
export function openDataDir(root: string): string {
  const folder = projectDataDir(root);
  rejectLinks(folder);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  // It may have come with the project, with other permissions.
  chmodSync(folder, 0o700);
  // Read before the owner: another process writes the owner first and the databases later.
  // Each path is checked as SQLite will open it: on Windows and macOS, "INDEX.DB" is also "index.db".
  const databases = DATABASES.filter((name) => existsSync(join(folder, name)));
  if (!isOwnData(root)) {
    // A new name each time: the same folder may be used from two computers.
    const prefix = `unknown-${Date.now()}-${randomBytes(4).toString("hex")}`;
    for (const name of databases) {
      const path = join(folder, name);
      // The index can be created again. The history cannot, so the user decides what to do with it.
      if (name.startsWith("index")) rmSync(path, { force: true, recursive: true });
      else renameSync(path, join(folder, `${prefix}-${name}`));
    }
    if (databases.length) console.error(`The data in ${folder} was not created on this computer, so it is not used.`);
    writeOwner(root, folder);
  }
  // The text of private documents must not be committed by accident.
  const ignoreFile = join(folder, ".gitignore");
  if (!existsSync(ignoreFile) || readFileSync(ignoreFile, "utf8") !== "*\n") writeFileSync(ignoreFile, "*\n");
  moveOldData(root, folder);
  return folder;
}

/** Keeps the history of version 0.2. The index is filled again by the next sync. */
function moveOldData(root: string, folder: string): void {
  const old = oldDataDir(root);
  if (!existsSync(old)) return;
  const source = join(old, "history.db");
  try {
    if (existsSync(source)) {
      // Merged and not replaced: there may be new searches if an earlier attempt failed.
      const history = new History(folder, KEEP_ALL_DAYS);
      try {
        history.importFrom(source);
      } finally {
        history.close();
      }
    }
    // Only reached when nothing is left to copy.
    rmSync(old, { recursive: true, force: true });
  } catch (error) {
    console.error(`The old data of this project is still in ${old}. Close the agents and try again. ${(error as Error).message}`);
  }
}
