import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, extname, isAbsolute, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isNetworkPath, loadProject, UserError, type Project } from "./project.ts";
import { print } from "./terminal.ts";

export interface AgentLink {
  /** Name used in "quodix link <agent>". */
  agent: string;
  /** The entry works in every project, not only in this one. */
  global?: true;
  /** Undefined when the entry can work. Otherwise, it says how to fix it. */
  problem?: string;
}

interface Server {
  command: string;
  args: string[];
}

type Servers = Record<string, unknown>;

interface Agent {
  file: (project: Project) => string;
  /** The entry of the user for all their projects. The agent starts it in the folder of each one. */
  global?: { file: () => string; note?: string };
  /** The file is in the project, so a cloned repository may have prepared it. */
  inProject?: boolean;
  /** Settings for a new entry. The user can change them later. */
  defaults?: Record<string, string>;
  /** Without a project, reads the entries for all of them. */
  readServers: (text: string, project?: Project) => Servers;
  notes: string[];
}

const LOCAL_PATHS = "The file has paths of this computer: do not commit it, nor its backups.";

const PI: Omit<Agent, "global"> = {
  file: (project) => join(project.root, ".pi", "mcp.json"),
  inProject: true,
  readServers: readJsonServers,
  // By default, Pi hides the tools behind another one, and some models do not find them.
  defaults: { exposure: "direct" },
  notes: [
    "Pi and gentle-shell read this file only if you have marked the project as trusted.",
    "Both read the same file, so linking one also links the other.",
    LOCAL_PATHS,
  ],
};

const AGENTS: Record<string, Agent> = {
  "claude-code": {
    file: claudeFile,
    global: { file: claudeFile },
    readServers: (text, project) => {
      if (!project) return readJsonServers(text);
      const projects = asObject(parseJson(text).projects ?? {}, "projects");
      return asObject(asObject(projects[claudeKey(project.root)] ?? {}, "projects").mcpServers ?? {}, "mcpServers");
    },
    notes: ["The entry is private to you. Claude Code shares it between all the folders and worktrees of a Git repository."],
  },
  codex: {
    file: (project) => join(project.root, ".codex", "config.toml"),
    inProject: true,
    global: { file: () => join(process.env.CODEX_HOME || join(homedir(), ".codex"), "config.toml") },
    readServers: readTomlServers,
    notes: ["Codex reads this file only if you have marked the project as trusted.", LOCAL_PATHS],
  },
  pi: { ...PI, global: { file: () => join(piHome(), "mcp.json") } },
  "gentle-shell": {
    ...PI,
    global: {
      file: () => join(process.env.GENTLE_SHELL_HOME || join(homedir(), ".gentle-shell", "agent"), "mcp.json"),
      note: "This is the default folder of gentle-shell. If you chose another one, set GENTLE_SHELL_HOME and link it again.",
    },
  },
  "claude-desktop": {
    file: desktopFile,
    readServers: readJsonServers,
    notes: ["Restart Claude Desktop to apply the change."],
  },
};

const AGENT_NAMES = "claude-code, codex, pi, gentle-shell or claude-desktop";

/** Inside gentle-shell, PI_CODING_AGENT_DIR is the folder of gentle-shell and the other variable has the one of Pi. */
function piHome(): string {
  return process.env.GENTLE_SHELL_USER_PI_HOME || process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
}

function claudeFile(): string {
  return join(process.env.CLAUDE_CONFIG_DIR || homedir(), ".claude.json");
}

function desktopFile(): string {
  const dir = process.platform === "win32" ? process.env.APPDATA ?? join(homedir(), "AppData", "Roaming")
    : process.platform === "darwin" ? join(homedir(), "Library", "Application Support")
    : join(homedir(), ".config");
  return join(dir, "Claude", "claude_desktop_config.json");
}

/** Claude Code stores local entries under the main folder of the Git repository, or the project folder without one. */
function claudeKey(root: string): string {
  let folder = root;
  while (!existsSync(join(folder, ".git"))) {
    if (dirname(folder) === folder) return root.replaceAll("\\", "/");
    folder = dirname(folder);
  }
  const git = join(folder, ".git");
  if (statSync(git).isFile()) {
    const gitDir = resolve(folder, readFileSync(git, "utf8").replace("gitdir:", "").trim());
    // Only worktrees have this file. A submodule is a repository of its own.
    if (!isNetworkPath(gitDir) && existsSync(join(gitDir, "commondir"))) {
      const common = resolve(gitDir, readFileSync(join(gitDir, "commondir"), "utf8").trim());
      folder = basename(common) === ".git" ? dirname(common) : common;
    }
  }
  return folder.replaceAll("\\", "/");
}

/** Otherwise a cloned repository could make Quodix copy or change a private file of the user. */
function rejectLinks(file: string): void {
  for (const path of [dirname(file), file]) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${path} is a symbolic link`);
  }
}

function readText(file: string): string | undefined {
  if (!existsSync(file)) return undefined;
  // Other encodings would be damaged when the file is written again.
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(file));
}

function asObject(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${name} must be an object`);
  return value as Record<string, unknown>;
}

const parseJson = (text: string) => asObject(JSON.parse(text), "the content");

function readJsonServers(text: string): Servers {
  return asObject(parseJson(text).mcpServers ?? {}, "mcpServers");
}

function editJson(text: string, name: string, server: Server, defaults: object = {}): string {
  const config = parseJson(text);
  const servers = readJsonServers(text);
  config.mcpServers = { ...servers, [name]: { ...(servers[name] as object | undefined ?? defaults), ...server } };
  return `${JSON.stringify(config, null, /^[ \t]+/m.exec(text)?.[0] ?? 2)}\n`;
}

interface TomlLine {
  /** Of the last header. */
  table: string[];
  /** Undefined for a header. */
  key?: string[];
  /** Only for texts and lists. */
  value?: unknown;
  valueStart: number;
  end: number;
}

const TOML_ESCAPES: Record<string, string> = { b: "\b", t: "\t", n: "\n", f: "\f", r: "\r", '"': '"', "\\": "\\" };

/** Finds where each entry is, so that the file can be edited without touching the rest. Rejects what it does not understand. */
function parseToml(text: string): TomlLine[] {
  let at = 0;
  const take = (pattern: RegExp): string | undefined => {
    pattern.lastIndex = at;
    const found = pattern.exec(text)?.[0];
    if (found !== undefined) at = pattern.lastIndex;
    return found;
  };
  const need = (pattern: RegExp): string => {
    const found = take(pattern);
    if (found === undefined) throw new Error(`line ${text.slice(0, at).split("\n").length} is not valid`);
    return found;
  };
  const unescape = (value: string) => value.replace(/\\(?:u(.{4})|U(.{8})|(.))/g, (_, short, long, char) =>
    char ? TOML_ESCAPES[char]! : String.fromCodePoint(parseInt(short ?? long, 16)));
  const readLine = (): string | undefined => {
    const literal = take(/'[^'\n]*'/y);
    if (literal !== undefined) return literal.slice(1, -1);
    const basic = take(/"(?:[^"\\\n]|\\(?:["\\bfnrt]|u[\da-fA-F]{4}|U[\da-fA-F]{8}))*"/y);
    return basic === undefined ? undefined : unescape(basic.slice(1, -1));
  };
  const readKey = (): string[] => {
    const key: string[] = [];
    do key.push(readLine() ?? need(/[\w-]+/y)); while (take(/[ \t]*\.[ \t]*/y) !== undefined);
    return key;
  };
  const blank = /(?:[ \t\r\n]|#[^\n]*)*/y;
  const readValue = (): unknown => {
    // Quodix does not need the value of a text with several lines.
    if (take(/"""(?:[^"\\]|\\(?:["\\bfnrt]|u[\da-fA-F]{4}|U[\da-fA-F]{8}|[ \t]*\r?\n)|"{1,2}(?!"))*"{3,5}/y) !== undefined) return undefined;
    if (take(/'''(?:[^']|'{1,2}(?!'))*'{3,5}/y) !== undefined) return undefined;
    const line = readLine();
    if (line !== undefined) return line;
    if (take(/\[/y) !== undefined) {
      const list: unknown[] = [];
      for (take(blank); take(/\]/y) === undefined; take(blank)) {
        list.push(readValue());
        take(blank);
        if (take(/,/y) === undefined) {
          need(/\]/y);
          break;
        }
      }
      return list;
    }
    if (take(/\{/y) !== undefined) {
      for (take(blank); take(/\}/y) === undefined; take(blank)) {
        readKey();
        need(/[ \t]*=[ \t]*/y);
        readValue();
        take(blank);
        if (take(/,/y) === undefined) {
          need(/\}/y);
          break;
        }
      }
      return undefined;
    }
    need(/(?:true|false|[+-]?(?:inf|nan)|[+-]?\d[\w.:+-]*(?: \d\d:[\w.:+-]+)?)(?![\w.:+-])/y);
    return undefined;
  };

  const lines: TomlLine[] = [];
  let table: string[] = [];
  for (take(blank); at < text.length; take(blank)) {
    const bracket = take(/\[\[?[ \t]*/y);
    if (bracket !== undefined) {
      table = readKey();
      need(bracket.startsWith("[[") ? /[ \t]*\]\]/y : /[ \t]*\]/y);
      lines.push({ table, valueStart: at, end: at });
    } else {
      const key = readKey();
      need(/[ \t]*=[ \t]*/y);
      const valueStart = at;
      lines.push({ table, key, value: readValue(), valueStart, end: at });
    }
    need(/[ \t]*(?:#[^\n]*)?(?:\r?\n|$)/y);
  }
  return lines;
}

function readTomlServers(text: string): Servers {
  // Without a prototype, because the names come from a file and could be "__proto__".
  const servers: Record<string, Record<string, unknown>> = Object.create(null);
  for (const { table, key, value } of parseToml(text)) {
    const [section, name, field, ...rest] = [...table, ...(key ?? [])];
    if (section === "mcp_servers" && name !== undefined && key && field !== undefined && !rest.length) (servers[name] ??= Object.create(null))[field] = value;
  }
  return servers;
}

function editToml(text: string, name: string, server: Server): string {
  const lines = parseToml(text);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const fields = {
    command: JSON.stringify(server.command),
    args: `[${server.args.map((arg) => JSON.stringify(arg)).join(", ")}]`,
  };
  const isOurs = ({ table }: TomlLine) => table.length === 2 && table[0] === "mcp_servers" && table[1] === name;
  // TOML does not allow adding a table to a value, or defining it twice.
  if (lines.some(({ table, key }) => {
    const path = [...table, ...(key ?? [])];
    return key && table.length < 2 && path[0] === "mcp_servers" && (path.length === 1 || path[1] === name);
  })) throw new Error(`write "mcp_servers" as tables, such as [mcp_servers.${name}]`);

  const header = lines.find((line) => !line.key && isOurs(line));
  if (!header) {
    const gap = !text ? "" : text.endsWith("\n") ? eol : eol + eol;
    return `${text}${gap}[mcp_servers.${name}]${eol}command = ${fields.command}${eol}args = ${fields.args}${eol}`;
  }
  const edits = Object.entries(fields).map(([field, value]) => {
    const line = lines.find((line) => isOurs(line) && line.key?.length === 1 && line.key[0] === field);
    return line ? { start: line.valueStart, end: line.end, value } : { start: header.end, end: header.end, value: `${eol}${field} = ${value}` };
  });
  // From the end, so that the positions of the others are still valid.
  return edits.sort((a, b) => b.start - a.start)
    .reduce((result, { start, end, value }) => result.slice(0, start) + value + result.slice(end), text);
}

/** The settings of an entry that Quodix does not write, such as the environment. They stay active after a change. */
function otherSettings(agent: string, text: string, name: string): string[] {
  if (agent !== "codex") {
    const server = asObject(readJsonServers(text)[name] ?? {}, name);
    return Object.entries(server).flatMap(([key, value]) =>
      key === "command" || key === "args" ? [] : [`${key} = ${JSON.stringify(value)}`]);
  }
  return parseToml(text).flatMap(({ table, key, valueStart, end }) => {
    const [section, server, ...setting] = [...table, ...(key ?? [])];
    const path = setting.join(".");
    if (!key || section !== "mcp_servers" || server !== name || path === "command" || path === "args") return [];
    return [`${path} = ${text.slice(valueStart, end)}`];
  });
}

function serverFor(project: Project | undefined, command = "node"): Server {
  // Not the npm command: on Windows it is a .cmd file, which some agents cannot start.
  const cli = join(dirname(fileURLToPath(import.meta.url)), `cli${extname(import.meta.url)}`);
  return { command, args: [cli, "serve", ...(project ? ["--project", project.root] : [])] };
}

function asServer(value: unknown): Server | undefined {
  const { command, args = [] } = (value ?? {}) as Partial<Server>;
  if (typeof command !== "string" || !Array.isArray(args) || !args.every((arg) => typeof arg === "string")) return undefined;
  return { command, args };
}

/** Undefined when the entry does not say it, and then the agent uses its own folder. */
function linkedProject({ args }: Server): string | undefined {
  const option = args.indexOf("--project");
  return option < 0 ? undefined : args[option + 1];
}

function isFor(project: Project, server: Server): boolean {
  const path = linkedProject(server);
  if (path === undefined || path === project.root) return true;
  if (isNetworkPath(path)) return false;
  try {
    return realpathSync.native(path) === project.root;
  } catch {
    return false;
  }
}

/** Claude Desktop has one list for all projects, so the name must be different in each one. */
function serverName(agent: string, project: Project | undefined, servers: Servers): string {
  if (agent !== "claude-desktop" || !project) return "quodix";
  const current = Object.keys(servers).find((name) => {
    const server = name.startsWith("quodix-") && asServer(servers[name]);
    return server && linkedProject(server) !== undefined && isFor(project, server);
  });
  if (current) return current;
  const slug = project.name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32).replace(/^-|-$/g, "");
  return ["quodix", ...(slug ? [slug] : []), createHash("sha256").update(project.root).digest("hex").slice(0, 8)].join("-");
}

function findEntry(project: Project, agent: string, isGlobal: boolean): AgentLink | undefined {
  const { file: locate, readServers, inProject, global } = AGENTS[agent]!;
  if (isGlobal && !global) return undefined;
  const file = isGlobal ? global!.file() : locate(project);
  const link: AgentLink = isGlobal ? { agent, global: true } : { agent };
  const again = `Run "quodix link ${agent}${isGlobal ? " --global" : ""}" again.`;
  try {
    if (inProject && !isGlobal) rejectLinks(file);
    const text = readText(file);
    const servers = text === undefined ? {} : readServers(text, isGlobal ? undefined : project);
    const server = asServer(servers[serverName(agent, project, servers)]);
    if (!server) return undefined;
    const linked = linkedProject(server);
    // An entry written by hand for all the projects, which always opens another one.
    if (isGlobal && linked !== undefined && linked !== project.root) return undefined;
    const paths = [server.command, ...server.args.slice(0, Math.max(0, server.args.indexOf("serve")))];
    const network = [...paths, linked ?? ""]
      .find((path) => path !== project.root && path !== serverFor(project).args[0] && isNetworkPath(path));
    if (network) return { ...link, problem: `it uses a network path, which was not opened: ${network}. ${again}` };
    if (!isFor(project, server)) return { ...link, problem: `it is connected to another project: ${linked}. ${again}` };
    const missing = paths.find((path) => isAbsolute(path) && !existsSync(path));
    return missing === undefined ? link : { ...link, problem: `it uses a file that no longer exists: ${missing}. ${again}` };
  } catch (error) {
    return { ...link, problem: `${file} cannot be read: ${(error as Error).message}. Fix the file by hand.` };
  }
}

/** Agents connected to this project. "problem" explains an entry that cannot work. */
export function findLinks(project: Project): AgentLink[] {
  // The agents use the entry of the project instead of the global one.
  return Object.keys(AGENTS).flatMap((agent) => findEntry(project, agent, false) ?? findEntry(project, agent, true) ?? []);
}

const commandLine = (words: string[]) => words.map((word) => (/^[\w@%+=:,./\\-]+$/.test(word) ? word : `"${word}"`)).join(" ");

function findClaude(): string {
  const names = process.platform === "win32" ? ["claude.exe", "claude.cmd"] : ["claude"];
  // Windows would also look in the current folder, where a cloned repository could have its own "claude".
  const found = (process.env.PATH ?? "").split(delimiter).filter(isAbsolute)
    .flatMap((dir) => names.map((name) => join(dir, name))).find((path) => existsSync(path));
  if (!found) throw new UserError('Claude Code was not found. Install it, or check that "claude" works in this terminal.');
  return found;
}

/** cmd.exe would change these paths, even between quotes. */
function checkClaudeCommands(claude: string, commands: string[][]): void {
  if (claude.endsWith(".cmd") && [claude, ...commands.flat()].some((word) => word.includes("%"))) {
    throw new UserError("Claude Code cannot be run from here because a path contains %. Run the commands shown above yourself.");
  }
}

function runClaude(claude: string, args: string[], cwd: string): void {
  // Otherwise claude.cmd could run a "node" prepared in the folder of the project.
  const env = { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" };
  let result;
  if (claude.endsWith(".cmd")) {
    // Node cannot run .cmd files without cmd.exe. Between quotes, it only gives a meaning to %, and paths cannot have quotes.
    const line = [claude, ...args].map((word) => `"${word}"`).join(" ");
    result = spawnSync(process.env.ComSpec ?? "C:\\Windows\\System32\\cmd.exe", ["/d", "/v:off", "/s", "/c", `"${line}"`], {
      cwd, env, stdio: "inherit", windowsVerbatimArguments: true,
    });
  } else {
    result = spawnSync(claude, args, { cwd, env, stdio: "inherit" });
  }
  if (result.status !== 0) {
    throw new UserError(`Claude Code could not apply the change: ${result.error?.message ?? `"claude ${args.slice(0, 2).join(" ")}" failed`}`);
  }
}

/** Never replaces an older backup. */
function backUp(file: string): string {
  for (let number = 1; ; number++) {
    const backup = `${file}.quodix-backup${number === 1 ? "" : `-${number}`}`;
    try {
      copyFileSync(file, backup, constants.COPYFILE_EXCL);
      print(`Backup: ${backup}`);
      return backup;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

/** An interrupted write must not leave the agent with half a file. */
function replaceFile(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  // The file of the user may be a link to the folder where they keep their settings.
  const target = existsSync(file) ? realpathSync(file) : file;
  const temporary = `${target}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, content, { flag: "wx", mode: existsSync(target) ? statSync(target).mode : 0o600 });
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

function confirm(): Promise<boolean> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise<boolean>((done) => {
    terminal.once("close", () => done(false));
    terminal.question("Apply this change? [y/N] ", (answer) => {
      done(/^y(es)?$/i.test(answer.trim()));
      terminal.close();
    });
  });
}

export async function runLink(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, options: { yes: { type: "boolean" }, print: { type: "boolean" }, global: { type: "boolean" } },
  });
  const project = values.global ? undefined : loadProject(process.cwd());
  const [name, ...rest] = positionals;
  if (values.print) {
    if (name !== undefined) throw new UserError("--print shows the configuration for any agent. Use it without an agent name");
    console.log(JSON.stringify({ mcpServers: { quodix: serverFor(project) } }, null, 2));
    return;
  }
  if (name === undefined) throw new UserError(`Missing agent. Use ${AGENT_NAMES}`);
  if (rest.length) throw new UserError("Link one agent at a time");
  if (!Object.hasOwn(AGENTS, name)) throw new UserError(`Unknown agent: ${name}. Use ${AGENT_NAMES}`);

  const { file: locate, global, readServers, notes, inProject, defaults } = AGENTS[name]!;
  if (!project && !global) {
    throw new UserError(`${name} does not work in project folders, so it cannot have a global connection. Run "quodix link ${name}" in each project.`);
  }
  const file = project ? locate(project) : global!.file();
  const reach = project ? "this project" : "all your projects";
  const server = serverFor(project, name === "claude-desktop" ? process.execPath : undefined);
  let before: string | undefined;
  let after = "";
  let entry: string;
  let current: unknown;
  let kept: string[] = [];
  try {
    if (inProject && project) rejectLinks(file);
    before = readText(file);
    const servers = before === undefined ? {} : readServers(before, project);
    entry = serverName(name, project, servers);
    current = servers[entry];
    // Claude Code replaces the complete entry.
    if (before !== undefined && name !== "claude-code") kept = otherSettings(name, before, entry);
    const { command, args } = asServer(current) ?? {};
    if (JSON.stringify({ command, args }) === JSON.stringify(server)) {
      print(`${name} is already connected to ${reach} in ${file}`);
      if (kept.length) print(`The entry has other settings, check them:\n  ${kept.join("\n  ")}`);
      return;
    }
    if (name === "codex") after = editToml(before ?? "", entry, server);
    else if (name !== "claude-code") after = editJson(before ?? "{}", entry, server, defaults);
  } catch (error) {
    throw new UserError(`${file} cannot be changed: ${(error as Error).message}. Nothing was changed.`);
  }

  const claude = name === "claude-code" ? findClaude() : undefined;
  const scope = ["--scope", project ? "local" : "user", entry];
  const commands = [
    // Claude Code does not replace an entry with the same name.
    ...(current === undefined ? [] : [["mcp", "remove", ...scope]]),
    ["mcp", "add", ...scope, "--", server.command, ...server.args],
  ];
  if (claude) {
    print(`These commands will change ${file}:\n\n${commands.map((words) => `  ${commandLine(["claude", ...words])}`).join("\n")}\n`);
  } else {
    const block = name === "codex" ? editToml("", entry, server) : editJson("{}", entry, server, current === undefined ? defaults : {});
    print(`This entry will be ${current === undefined ? "added to" : "updated in"} ${file}:\n\n${block}`);
  }
  const old = asServer(current);
  if (old) print(`It replaces: ${commandLine([old.command, ...old.args])}`);
  if (kept.length) print(`It keeps these settings, check them:\n  ${kept.join("\n  ")}`);
  if (claude) checkClaudeCommands(claude, commands);
  if (project) notes.forEach(print);
  else {
    print("Each project only sees its own documents. Where Quodix is not set up, ask the agent to do it or run \"quodix init\".");
    if (global!.note) print(global!.note);
  }

  if (!values.yes) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      throw new UserError("Nothing was changed. Add --yes to apply the change without a terminal to confirm it.");
    }
    if (!(await confirm())) return print("Nothing was changed.");
  }

  try {
    // The agent may have written to it during the question.
    if (readText(file) !== before) throw new UserError(`${file} has just changed. Nothing was changed. Run the command again.`);
    const backup = before === undefined ? undefined : backUp(file);
    if (claude) {
      commands.forEach((words, index) => {
        try {
          runClaude(claude, words, project?.root ?? homedir());
        } catch (error) {
          if (!index) throw error;
          throw new UserError(`${(error as Error).message}. The previous entry was removed. You can recover it from ${backup}`);
        }
      });
    } else replaceFile(file, after);
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError(`${file} could not be changed: ${(error as Error).message}`);
  }
  print(`${name} is now connected to ${reach}.`);
}
