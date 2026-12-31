import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";

export const repo = fileURLToPath(new URL("../", import.meta.url));
export const corpus = join(repo, "eval", "corpus");

/** Models are downloaded once and shared by all tests. */
export const modelCache = join(repo, "node_modules", ".cache", "quodix-models");

/** Blocks reading a file or listing a folder. Returns the function that restores access. */
export function denyAccess(path: string): () => void {
  if (process.platform === "win32") {
    execFileSync("icacls", [path, "/deny", "*S-1-1-0:(RD)"]);
    return () => execFileSync("icacls", [path, "/remove:d", "*S-1-1-0"]);
  }
  chmodSync(path, 0);
  return () => chmodSync(path, 0o755);
}

/** Administrators can read everything, so tests about permissions make no sense for them. */
export const ignoresPermissions = ((): boolean => {
  const folder = mkdtempSync(join(tmpdir(), "quodix-probe-"));
  const file = join(folder, "file");
  writeFileSync(file, "");
  const restore = denyAccess(file);
  try {
    readFileSync(file);
    return true;
  } catch {
    return false;
  } finally {
    restore();
    rmSync(folder, { recursive: true, force: true });
  }
})();

/** Stops a command that hangs, so that its test fails and says which one it was. */
export const COMMAND_TIMEOUT = 120_000;

/** A project folder and a separate user data folder, both deleted after the test. */
export function createProject(t: TestContext, files: Record<string, string | Buffer> = {}) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "quodix-test-")));
  /** Runs before the folder is deleted, to close what is using it. */
  const cleanups: (() => Promise<void>)[] = [];
  t.after(async () => {
    for (const cleanup of cleanups) await cleanup();
    rmSync(base, { recursive: true, force: true, maxRetries: 5 });
  });
  const root = join(base, "project");
  const write = (path: string, content: string | Buffer) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  mkdirSync(join(root, "docs"), { recursive: true });
  for (const [path, content] of Object.entries(files)) write(path, content);

  const home = join(base, "home");
  const dataDir = join(home, ...(process.platform === "darwin" ? ["Library", "Application Support"] : []), "quodix");
  mkdirSync(modelCache, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  symlinkSync(modelCache, join(dataDir, "models"), "junction");
  const cliArgs = ["--import", import.meta.resolve("tsx"), join(repo, "src", "cli.ts")];
  // Includes the variables that lead to the configuration of the agents, so tests never touch the real one.
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, XDG_DATA_HOME: home, CLAUDE_CONFIG_DIR: home,
    CODEX_HOME: join(home, "codex"), PI_CODING_AGENT_DIR: join(home, "pi"), GENTLE_SHELL_USER_PI_HOME: "",
    GENTLE_SHELL_HOME: join(home, "gentle-shell"),
  } as Record<string, string>;
  const run = (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [...cliArgs, ...args], { cwd: root, encoding: "utf8", env, timeout: COMMAND_TIMEOUT });
    return { status, stdout, stderr };
  };
  return { base, root, dataHome: home, dataDir, cliArgs, env, cleanups, write, run };
}
