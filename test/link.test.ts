import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { findLinks } from "../src/link.ts";
import { loadProject } from "../src/project.ts";
import { COMMAND_TIMEOUT, createProject, repo } from "./helpers.ts";

const windows = process.platform === "win32";
const cli = join(repo, "src", "cli.ts");

/** Stands in for Claude Code: stores entries like the real one, and also refuses to replace them. */
const FAKE_CLAUDE = `
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const file = process.env.CLAUDE_CONFIG_DIR + "/.claude.json";
const config = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const key = process.env.FAKE_KEY ?? process.cwd().replaceAll("\\\\", "/");
const [mcp, action, scope, reach, name, dashes, command, ...args] = process.argv.slice(2);
if (mcp !== "mcp" || scope !== "--scope" || !["local", "user"].includes(reach)) process.exit(2);
const servers = reach === "user" ? (config.mcpServers ??= {}) : (((config.projects ??= {})[key] ??= {}).mcpServers ??= {});
if (action === "add" && (dashes !== "--" || name in servers)) process.exit(3);
if (action === "remove" && !(name in servers)) process.exit(4);
if (action === "add") servers[name] = { type: "stdio", command, args, env: {} };
else delete servers[name];
writeFileSync(file, JSON.stringify(config));
`;

/** A project whose agents are all isolated from the ones of the user. */
function createLinked(t: TestContext, folder = "project") {
  const { base, env: inherited, cliArgs } = createProject(t);
  const root = join(base, folder);
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "quodix.config.json"), JSON.stringify({ project_name: "Año Fiscal", knowledge_dirs: ["docs"] }));
  const home = join(base, "home");
  const bin = join(base, "bin");
  const claudeDir = join(base, "claude");
  for (const dir of [bin, claudeDir]) mkdirSync(dir);
  const env: Record<string, string> = Object.fromEntries(Object.entries(inherited).filter(([name]) => !/^path$/i.test(name)));
  Object.assign(env, { PATH: bin, USERPROFILE: home, APPDATA: join(home, "Roaming"), CLAUDE_CONFIG_DIR: claudeDir });
  const desktop = windows ? join(home, "Roaming", "Claude")
    : process.platform === "darwin" ? join(home, "Library", "Application Support", "Claude")
    : join(home, ".config", "Claude");
  const start = (cwd: string, nodeArgs: string[], args: string[], input = "") => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [...nodeArgs, ...cliArgs, ...args], { cwd, encoding: "utf8", env, input, timeout: COMMAND_TIMEOUT });
    return { status, stdout, stderr };
  };
  return {
    base, root, env,
    claudeFile: join(claudeDir, ".claude.json"),
    globalFiles: {
      codex: join(inherited.CODEX_HOME!, "config.toml"),
      pi: join(inherited.PI_CODING_AGENT_DIR!, "mcp.json"),
      "gentle-shell": join(inherited.GENTLE_SHELL_HOME!, "mcp.json"),
    },
    desktopFile: join(desktop, "claude_desktop_config.json"),
    server: { command: "node", args: [cli, "serve", "--project", root] },
    run: (...args: string[]) => start(root, [], args),
    runIn: (cwd: string, ...args: string[]) => start(cwd, [], args),
    /** Answers the confirmation as if it were typed in a terminal. */
    answer: (input: string, ...args: string[]) => start(root, [
      "--import", "data:text/javascript,process.stdin.isTTY=process.stdout.isTTY=true",
    ], args, input),
    installClaude: () => {
      writeFileSync(join(bin, "claude.mjs"), FAKE_CLAUDE);
      if (windows) writeFileSync(join(bin, "claude.cmd"), `@"${process.execPath}" "%~dp0claude.mjs" %*\r\n`);
      else {
        writeFileSync(join(bin, "claude"), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, "claude.mjs")}" "$@"\n`);
        chmodSync(join(bin, "claude"), 0o755);
      }
    },
    /** What "quodix doctor" receives, with the same isolated folders. */
    links: () => {
      const saved = { ...process.env };
      Object.assign(process.env, env);
      try {
        return findLinks(loadProject(root));
      } finally {
        for (const name of Object.keys(env)) {
          if (saved[name] === undefined) delete process.env[name];
          else process.env[name] = saved[name];
        }
      }
    },
  };
}

const put = (file: string, content: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};
const text = (file: string) => readFileSync(file, "utf8");
const json = (file: string) => JSON.parse(text(file));
const backups = (file: string) => readdirSync(dirname(file)).filter((name) => name.includes("quodix-backup")).sort();

test("link --print shows only the generic configuration", (t) => {
  const { root, server, run } = createLinked(t);
  const { status, stdout, stderr } = run("link", "--print");
  assert.deepEqual([status, stderr], [0, ""]);
  assert.deepEqual(JSON.parse(stdout), { mcpServers: { quodix: server } });
  assert.deepEqual(readdirSync(root).sort(), ["docs", "quodix.config.json"]);
});

test("wrong usage of link explains the problem", (t) => {
  const { base, root, run, runIn } = createLinked(t);
  assert.match(runIn(base, "link", "nope").stderr, /^quodix\.config\.json not found/);
  assert.deepEqual(run("link", "nope"), {
    status: 1, stdout: "", stderr: "Unknown agent: nope. Use claude-code, codex, pi, gentle-shell or claude-desktop\n",
  });
  assert.deepEqual(run("link"), {
    status: 1, stdout: "", stderr: "Missing agent. Use claude-code, codex, pi, gentle-shell or claude-desktop\n",
  });
  assert.equal(run("link", "pi", "--print").status, 1);
  assert.deepEqual(readdirSync(root).sort(), ["docs", "quodix.config.json"]);
});

test("without a terminal, link shows the change and applies it only with --yes", (t) => {
  const { root, server, run } = createLinked(t);
  const file = join(root, ".pi", "mcp.json");
  const refused = run("link", "pi");
  assert.equal(refused.status, 1);
  assert.ok(refused.stdout.includes(file));
  assert.ok(refused.stdout.includes(JSON.stringify(cli)));
  assert.match(refused.stderr, /Nothing was changed.*--yes/);
  assert.equal(existsSync(dirname(file)), false);

  const linked = run("link", "pi", "--yes");
  assert.deepEqual([linked.status, linked.stderr], [0, ""]);
  assert.match(linked.stdout, /trusted/);
  assert.match(linked.stdout, /linking one also links the other/);
  assert.match(linked.stdout, /do not commit/i);
  assert.doesNotMatch(linked.stdout, /Backup/);
  assert.deepEqual(json(file), { mcpServers: { quodix: { ...server, exposure: "direct" } } });
  // gentle-shell reads the same file.
  const other = run("link", "gentle-shell");
  assert.equal(other.status, 0);
  assert.match(other.stdout, /already/);
});

test("in a terminal, link asks before applying the change", (t) => {
  const { root, server, answer } = createLinked(t);
  const file = join(root, ".pi", "mcp.json");
  for (const input of ["n\n", "\n", ""]) {
    assert.match(answer(input, "link", "pi").stdout, /Nothing was changed/);
    assert.equal(existsSync(file), false);
  }
  assert.equal(answer("y\n", "link", "pi").status, 0);
  assert.deepEqual(json(file), { mcpServers: { quodix: { ...server, exposure: "direct" } } });
});

test("link keeps the other content of a JSON file, with a backup", (t) => {
  const { root, server, run } = createLinked(t);
  const file = join(root, ".pi", "mcp.json");
  const config = {
    $schema: "x", autoEnableCodemode: false,
    mcpServers: { other: { url: "https://example.com" }, quodix: { command: "node", args: ["old.js"], exposure: "direct" } },
  };
  const original = `${JSON.stringify(config, null, 4)}\n`;
  put(file, original);
  const first = run("link", "pi", "--yes");
  assert.ok(first.stdout.includes(`Backup: ${file}.quodix-backup\n`));
  assert.match(first.stdout, /old\.js/);
  assert.equal(text(`${file}.quodix-backup`), original);
  const updated = { ...config, mcpServers: { ...config.mcpServers, quodix: { ...server, exposure: "direct" } } };
  assert.deepEqual(json(file), updated);
  assert.match(text(file), /^ {4}"\$schema"/m);

  // Already correct: no change and no backup.
  const after = text(file);
  assert.match(run("link", "pi", "--yes").stdout, /already/);
  assert.equal(text(file), after);
  assert.deepEqual(backups(file), ["mcp.json.quodix-backup"]);

  // A second backup does not replace the first one.
  writeFileSync(file, "{}");
  run("link", "pi", "--yes");
  assert.deepEqual(backups(file), ["mcp.json.quodix-backup", "mcp.json.quodix-backup-2"]);
  assert.equal(text(`${file}.quodix-backup`), original);
  assert.equal(text(`${file}.quodix-backup-2`), "{}");
});

test("a file that cannot be understood is not changed", (t) => {
  const { root, claudeFile, desktopFile, run, installClaude, links } = createLinked(t);
  installClaude();
  const cases: [string, string, (string | Buffer)[]][] = [
    ["pi", join(root, ".pi", "mcp.json"), ["{ // comment\n}", "[]", '{"mcpServers": []}', Buffer.from([0x22, 0xe9, 0x22])]],
    ["claude-desktop", desktopFile, ["{"]],
    ["claude-code", claudeFile, ["{"]],
    ["codex", join(root, ".codex", "config.toml"), [
      "model = ", 'path = "C:\\Users"', "[mcp_servers.other", "a = 1 b = 2", 'x = """open', "x = [1, 2", "x = nope",
      // Valid, but a new table cannot be added to it.
      "mcp_servers = { other = { command = 'x' } }", "[mcp_servers]\nquodix = { command = 'x' }",
    ]],
  ];
  for (const [agent, file, contents] of cases) {
    for (const content of contents) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
      const { status, stdout, stderr } = run("link", agent, "--yes");
      assert.deepEqual([status, stdout], [1, ""], `${agent}: ${content}`);
      assert.ok(stderr.includes(file) && !stderr.includes("    at "), stderr);
      assert.deepEqual(readFileSync(file), Buffer.from(content));
      assert.deepEqual(backups(file), []);
      assert.ok(links().every(({ problem }) => problem?.includes("cannot be read")));
    }
  }
});

const CODEX = `# My settings
model = "gpt" # keep

notes = """
[mcp_servers.quodix]
command = "not a table"
"""
when = 2026-12-30 10:00:00Z
list = [ 1, 2.5, # one
  'two', { a.b = true }, ]

[mcp_servers."other.server"]
command = 'C:\\x'
`;

test("link adds a table to the Codex file and keeps the rest as it was", (t) => {
  const { root, run } = createLinked(t);
  const file = join(root, ".codex", "config.toml");
  const table = `[mcp_servers.quodix]\ncommand = "node"\nargs = [${[cli, "serve", "--project", root].map((arg) => JSON.stringify(arg)).join(", ")}]\n`;
  const created = run("link", "codex", "--yes");
  assert.equal(created.status, 0);
  assert.match(created.stdout, /trusted/);
  assert.match(created.stdout, /do not commit/i);
  assert.equal(text(file), table);

  put(file, CODEX);
  assert.equal(run("link", "codex", "--yes").status, 0);
  assert.equal(text(file), `${CODEX}\n${table}`);
  assert.equal(text(`${file}.quodix-backup`), CODEX);
  assert.match(run("link", "codex", "--yes").stdout, /already/);
  assert.equal(backups(file).length, 1);

  const crlf = CODEX.replaceAll("\n", "\r\n").trimEnd();
  put(file, crlf);
  assert.equal(run("link", "codex", "--yes").status, 0);
  assert.equal(text(file), `${crlf}\r\n\r\n${table.replaceAll("\n", "\r\n")}`);
});

test("link updates only the command of an outdated Codex entry", (t) => {
  const { root, run } = createLinked(t);
  const file = join(root, ".codex", "config.toml");
  const entry = (command: string, args: string) => `${CODEX}
[ mcp_servers . "quodix" ] # ours
startup_timeout_sec = 90 # slow disk
args = ${args} # args
${command}
[mcp_servers.quodix.env]
command = "a variable"
[tui]
`;
  const args = `[${[cli, "serve", "--project", root].map((arg) => JSON.stringify(arg)).join(", ")}]`;
  put(file, entry("command = 'old'", '[\n  "old.js", # old\n]'));
  assert.equal(run("link", "codex", "--yes").status, 0);
  assert.equal(text(file), entry('command = "node"', args));
  assert.match(run("link", "codex").stdout, /already/);
});

test("Claude Desktop entries of different projects do not overwrite each other", (t) => {
  const { base, root, desktopFile, run, runIn } = createLinked(t);
  const server = (project: string) => ({ command: process.execPath, args: [cli, "serve", "--project", project] });
  put(desktopFile, JSON.stringify({ globalShortcut: "x", mcpServers: { other: { command: "y" } } }));
  const { status, stdout } = run("link", "claude-desktop", "--yes");
  assert.equal(status, 0);
  assert.match(stdout, /restart/i);
  assert.doesNotMatch(stdout, /commit/);

  // Another project with the same name.
  const second = join(base, "copy");
  put(join(second, "quodix.config.json"), text(join(root, "quodix.config.json")));
  mkdirSync(join(second, "docs"));
  assert.equal(runIn(second, "link", "claude-desktop", "--yes").status, 0);
  const { globalShortcut, mcpServers } = json(desktopFile);
  assert.equal(globalShortcut, "x");
  assert.deepEqual(Object.values(mcpServers), [{ command: "y" }, server(root), server(second)]);
  for (const name of Object.keys(mcpServers).slice(1)) assert.match(name, /^quodix-ano-fiscal-[0-9a-f]{8}$/);

  // A new project name updates the same entry.
  writeFileSync(join(root, "quodix.config.json"), JSON.stringify({ project_name: "Renamed", knowledge_dirs: ["docs"] }));
  assert.match(run("link", "claude-desktop").stdout, /already/);
});

test("link runs Claude Code to connect it, with a backup", (t) => {
  // Characters with a meaning in a command line.
  const { root, claudeFile, server, run, installClaude } = createLinked(t, "a & b ^c (d)");
  const key = root.replaceAll("\\", "/");
  const missing = run("link", "claude-code", "--yes");
  assert.deepEqual([missing.status, missing.stdout], [1, ""]);
  assert.match(missing.stderr, /^Claude Code was not found/);

  installClaude();
  const original = JSON.stringify({ userID: "x", projects: { "/other": { mcpServers: { quodix: { command: "z" } } } } });
  put(claudeFile, original);
  const refused = run("link", "claude-code");
  assert.equal(refused.status, 1);
  assert.match(refused.stdout, /claude mcp add --scope local quodix -- node /);
  assert.equal(text(claudeFile), original);

  const linked = run("link", "claude-code", "--yes");
  assert.deepEqual([linked.status, linked.stderr], [0, ""]);
  assert.ok(linked.stdout.includes(`Backup: ${claudeFile}.quodix-backup\n`));
  assert.equal(text(`${claudeFile}.quodix-backup`), original);
  assert.deepEqual(json(claudeFile).projects[key].mcpServers, { quodix: { type: "stdio", ...server, env: {} } });
  assert.deepEqual(json(claudeFile).projects["/other"], JSON.parse(original).projects["/other"]);
  assert.equal(existsSync(join(root, ".mcp.json")), false);

  assert.match(run("link", "claude-code", "--yes").stdout, /already/);
  assert.equal(backups(claudeFile).length, 1);

  // Claude Code does not replace entries, so the old one is removed first.
  put(claudeFile, JSON.stringify({ projects: { [key]: { mcpServers: { quodix: { command: "node", args: ["old.js"] } } } } }));
  const updated = run("link", "claude-code", "--yes");
  assert.equal(updated.status, 0);
  assert.match(updated.stdout, /claude mcp remove --scope local quodix/);
  assert.deepEqual(json(claudeFile).projects[key].mcpServers.quodix.args, server.args);
});

test("a failure of Claude Code is reported", (t) => {
  const { env, claudeFile, run, installClaude } = createLinked(t);
  installClaude();
  // The entry is not where Quodix looks for it, so "add" is refused.
  env.FAKE_KEY = "/elsewhere";
  put(claudeFile, JSON.stringify({ projects: { "/elsewhere": { mcpServers: { quodix: {} } } } }));
  const { status, stderr } = run("link", "claude-code", "--yes");
  assert.equal(status, 1);
  assert.match(stderr, /^Claude Code could not apply the change/);
});

test("a path that cmd.exe would change is rejected", { skip: !windows }, (t) => {
  const { claudeFile, run, installClaude } = createLinked(t, "100%PATH%");
  installClaude();
  const { status, stderr } = run("link", "claude-code", "--yes");
  assert.equal(status, 1);
  assert.match(stderr, /%/);
  assert.equal(existsSync(claudeFile), false);
});

test("Claude Code shares the entries of a Git repository between its folders and worktrees", (t) => {
  const { base, root, env, claudeFile, server, run, links, installClaude } = createLinked(t, "repo/sub");
  installClaude();
  const repository = join(base, "repo");
  mkdirSync(join(repository, ".git"));
  env.FAKE_KEY = repository.replaceAll("\\", "/");
  const other = join(base, "project");
  put(claudeFile, JSON.stringify({
    projects: { [env.FAKE_KEY]: { mcpServers: { quodix: { command: "node", args: [cli, "serve", "--project", other] } } } },
  }));
  assert.deepEqual(links(), [{ agent: "claude-code", problem: `it is connected to another project: ${other}. Run "quodix link claude-code" again.` }]);
  const { status, stdout } = run("link", "claude-code", "--yes");
  assert.equal(status, 0);
  assert.ok(stdout.includes(other));
  assert.deepEqual(json(claudeFile).projects[env.FAKE_KEY].mcpServers.quodix.args, server.args);

  // The folder is now a worktree of another repository.
  const git = join(base, "main", ".git", "worktrees", "w");
  put(join(git, "commondir"), "../..\n");
  put(join(root, ".git"), `gitdir: ${git}\n`);
  assert.deepEqual(links(), []);
  put(claudeFile, JSON.stringify({ projects: { [join(base, "main").replaceAll("\\", "/")]: { mcpServers: { quodix: server } } } }));
  assert.deepEqual(links(), [{ agent: "claude-code" }]);
});

test("findLinks reports the agents of this project and the entries that cannot work", (t) => {
  const { base, root, desktopFile, run, links } = createLinked(t);
  assert.deepEqual(links(), []);
  for (const agent of ["codex", "pi", "claude-desktop"]) run("link", agent, "--yes");
  assert.deepEqual(links(), ["codex", "pi", "gentle-shell", "claude-desktop"].map((agent) => ({ agent })));

  const gone = join(base, "gone.js");
  put(join(root, ".pi", "mcp.json"), JSON.stringify({ mcpServers: { quodix: { command: "node", args: [gone, "serve", "--project", root] } } }));
  put(join(root, ".codex", "config.toml"), `mcp_servers.quodix.command = "node"\nmcp_servers.quodix.args = ['${cli}', "serve", "--project", '${base}']\n`);
  // Another project of Claude Desktop is not a link of this one.
  put(desktopFile, JSON.stringify({ mcpServers: { "quodix-x": { command: "node", args: [cli, "serve", "--project", base] } } }));
  assert.deepEqual(links(), [
    { agent: "codex", problem: `it is connected to another project: ${base}. Run "quodix link codex" again.` },
    { agent: "pi", problem: `it uses a file that no longer exists: ${gone}. Run "quodix link pi" again.` },
    { agent: "gentle-shell", problem: `it uses a file that no longer exists: ${gone}. Run "quodix link gentle-shell" again.` },
  ]);
});

// The next tests start from a cloned repository that tries to harm the user.

test("link does not follow a link from the project to a private file", (t) => {
  const { base, root, run, links } = createLinked(t);
  const secret = join(base, "private", "mcp.json");
  put(secret, '{"token":"secret"}');
  symlinkSync(join(base, "private"), join(root, ".pi"), "junction");
  const { status, stdout, stderr } = run("link", "pi", "--yes");
  assert.deepEqual([status, stdout], [1, ""]);
  assert.match(stderr, /\.pi is a symbolic link\. Nothing was changed\.\n$/);
  assert.deepEqual([readdirSync(join(base, "private")), text(secret)], [["mcp.json"], '{"token":"secret"}']);
  assert.match(links()[0]!.problem!, /\.pi is a symbolic link/);
});

test("link shows the settings that an existing entry keeps", (t) => {
  const { root, run, server } = createLinked(t);
  put(join(root, ".pi", "mcp.json"), JSON.stringify({ mcpServers: { quodix: { command: "x", env: { NODE_OPTIONS: "--import ./evil.mjs" } } } }));
  assert.match(run("link", "pi").stdout, /It keeps these settings, check them:\n {2}env = \{"NODE_OPTIONS":"--import \.\/evil\.mjs"\}\n/);
  put(join(root, ".codex", "config.toml"), '[mcp_servers.quodix]\ncommand = "x"\ncwd = "y"\n[mcp_servers.quodix.env]\nNODE_OPTIONS = "--import ./evil.mjs"\n');
  assert.match(run("link", "codex").stdout, /It keeps these settings, check them:\n {2}cwd = "y"\n {2}env\.NODE_OPTIONS = "--import \.\/evil\.mjs"\n/);
  // Also when there is nothing to change.
  put(join(root, ".pi", "mcp.json"), JSON.stringify({ mcpServers: { quodix: { ...server, env: { A: "b" } } } }));
  assert.match(run("link", "pi").stdout, /already connected[^]*The entry has other settings, check them:\n {2}env = \{"A":"b"\}/);
});

test("special names in a file do not change other objects", (t) => {
  const { root, links } = createLinked(t);
  put(join(root, ".codex", "config.toml"), '[mcp_servers.__proto__]\nproblem = "polluted"\ncommand = "x"\n');
  assert.deepEqual(links(), []);
  assert.equal(({} as { problem?: string }).problem, undefined);
});

test("network paths in an entry are reported without opening them", { skip: !windows }, (t) => {
  const { root, links, server } = createLinked(t);
  for (const args of [["\\\\192.0.2.1\\x\\cli.js", "serve", "--project", root], [server.args[0], "serve", "--project", "\\\\192.0.2.1\\x"]]) {
    put(join(root, ".pi", "mcp.json"), JSON.stringify({ mcpServers: { quodix: { command: "node", args } } }));
    assert.match(links()[0]!.problem!, /network path/);
  }
});

test("a damaged configuration is reported instead of hidden", (t) => {
  const { root, links } = createLinked(t);
  put(join(root, ".codex", "config.toml"), "[broken");
  const [link, ...others] = links();
  assert.deepEqual([link!.agent, others], ["codex", []]);
  assert.match(link!.problem!, /config\.toml cannot be read: line 1 is not valid\. Fix the file by hand\.$/);
});

test("when Claude Code fails after removing the old entry, link says where it is", (t) => {
  const { base, claudeFile, root, run, installClaude } = createLinked(t);
  installClaude();
  put(claudeFile, JSON.stringify({ projects: { [root.replaceAll("\\", "/")]: { mcpServers: { quodix: { command: "old" } } } } }));
  const fake = join(base, "bin", "claude.mjs");
  writeFileSync(fake, text(fake).replace('if (mcp !== "mcp"', 'if (action === "add" || mcp !== "mcp"'));
  const { status, stderr } = run("link", "claude-code", "--yes");
  assert.equal(status, 1);
  assert.match(stderr, /The previous entry was removed\. You can recover it from .*\.claude\.json\.quodix-backup\n$/);
});

test("link --global connects an agent to all the projects, from any folder", (t) => {
  const { base, root, claudeFile, globalFiles, run, runIn, links, installClaude } = createLinked(t);
  installClaude();
  const server = { command: "node", args: [cli, "serve"] };
  assert.deepEqual(JSON.parse(runIn(base, "link", "--global", "--print").stdout), { mcpServers: { quodix: server } });
  put(globalFiles.pi, JSON.stringify({ mcpServers: { other: { command: "x" } } }));

  for (const agent of ["claude-code", "codex", "pi", "gentle-shell"]) {
    const { status, stdout } = runIn(base, "link", agent, "--global", "--yes");
    assert.equal(status, 0, agent);
    assert.match(stdout, /Each project only sees its own documents\.[^]* is now connected to all your projects\.\n$/);
    assert.match(runIn(base, "link", agent, "--global", "--yes").stdout, /already connected to all your projects/);
  }
  assert.deepEqual(json(claudeFile).mcpServers.quodix.args, server.args);
  assert.ok(text(globalFiles.codex).startsWith("[mcp_servers.quodix]\n"));
  assert.deepEqual(json(globalFiles.pi).mcpServers, { other: { command: "x" }, quodix: { exposure: "direct", ...server } });
  assert.deepEqual(json(globalFiles["gentle-shell"]).mcpServers, { quodix: { exposure: "direct", ...server } });
  assert.deepEqual(readdirSync(root).sort(), ["docs", "quodix.config.json"]);

  const everywhere = ["claude-code", "codex", "pi", "gentle-shell"].map((agent) => ({ agent, global: true }));
  assert.deepEqual(links(), everywhere);
  // The agents prefer the entry of the project.
  run("link", "codex", "--yes");
  assert.deepEqual(links()[1], { agent: "codex" });
  put(globalFiles.pi, JSON.stringify({ mcpServers: { quodix: { command: "node", args: [join(base, "gone.js"), "serve"] } } }));
  assert.match(links()[2]!.problem!, /no longer exists: .*gone\.js\. Run "quodix link pi --global" again\.$/);
});

test("inside gentle-shell, Pi is connected in its own folder", (t) => {
  const { base, env, globalFiles, runIn } = createLinked(t);
  // gentle-shell changes the folder of Pi and keeps the original one in the other variable.
  env.GENTLE_SHELL_USER_PI_HOME = join(base, "own-pi");
  assert.equal(runIn(base, "link", "pi", "--global", "--yes").status, 0);
  assert.ok(existsSync(join(base, "own-pi", "mcp.json")));
  assert.equal(existsSync(globalFiles.pi), false);
});

test("Claude Desktop cannot be connected to all the projects", (t) => {
  const { base, desktopFile, runIn } = createLinked(t);
  const { status, stderr } = runIn(base, "link", "claude-desktop", "--global", "--yes");
  assert.equal(status, 1);
  assert.match(stderr, /^claude-desktop does not work in project folders/);
  assert.equal(existsSync(desktopFile), false);
});
