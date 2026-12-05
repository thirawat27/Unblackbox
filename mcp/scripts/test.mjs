// Runs every compiled test file. Lists them here instead of passing a glob,
// because `node --test` only expands globs from Node 21 on and we support Node 20.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist", "test");
const files = readdirSync(dir).filter((f) => f.endsWith(".test.js")).sort().map((f) => path.join(dir, f));
if (!files.length) { console.error(`No test files in ${dir}`); process.exit(1); }
const r = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exit(r.status ?? 1);
