import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { COMMAND_TIMEOUT, createProject } from "./helpers.ts";

const script = fileURLToPath(new URL("open-database.ts", import.meta.url));

test("several agents can open a new project at the same moment", async (t) => {
  const { base, env } = createProject(t);
  const open = (dataDir: string, at: number) => new Promise<string>((resolve) => {
    const child = spawn(process.execPath, ["--import", import.meta.resolve("tsx"), script, dataDir, String(at)], { env, timeout: COMMAND_TIMEOUT });
    let error = "";
    child.stderr.on("data", (chunk) => (error += chunk));
    child.on("close", (code) => resolve(code === 0 ? "" : error || `exit ${code}`));
  });
  // Without waiting for each other, one of every ten to twenty processes failed.
  for (let round = 0; round < 6; round++) {
    const at = Date.now() + 2000;
    mkdirSync(join(base, String(round)));
    const errors = await Promise.all(Array.from({ length: 6 }, () => open(join(base, String(round)), at)));
    assert.deepEqual(errors.filter(Boolean), []);
  }
});
