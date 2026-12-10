// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// What the tools promise clients: honest annotations, read-only means read-only, parallel writes lose nothing.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.resolve(here, "..", "..", "..", "examples", "shop-app");
const client = new Client({ name: "test", version: "0" });
before(() => client.connect(new StdioClientTransport({ command: process.execPath, args: [path.resolve(here, "..", "index.js")] })));
after(() => client.close());

const call = async (name: string, args: Record<string, unknown>) => {
  const r = await client.callTool({ name, arguments: args }) as any;
  return { isError: Boolean(r.isError), text: r.content[0].text as string };
};

function project() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "unblackbox-safety-"));
  cpSync(fixture, dir, { recursive: true });
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "main"); git("config", "user.email", "t@t"); git("config", "user.name", "t");
  git("add", "."); git("commit", "-qm", "init");
  return dir;
}

/** Every file (including .git) with its content and modification time. */
function snapshot(dir: string) {
  return Object.fromEntries((readdirSync(dir, { recursive: true }) as string[]).sort()
    .filter((f) => statSync(path.join(dir, f)).isFile())
    .map((f) => [f, `${statSync(path.join(dir, f)).mtimeMs} ${readFileSync(path.join(dir, f)).toString("base64")}`]));
}

test("every tool sets all four annotation hints, without contradictions", async () => {
  const { tools } = await client.listTools();
  assert.equal(tools.length, 27);
  for (const t of tools) {
    const a = t.annotations ?? {};
    for (const h of ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"] as const) assert.equal(typeof a[h], "boolean", `${t.name}.${h}`);
    if (a.readOnlyHint) assert.equal(a.destructiveHint, false, `${t.name} is read-only, so it cannot be destructive`);
  }
});

test("read-only tools change nothing in the project, even with a broken journal and a dirty tree", async () => {
  const dir = project();
  mkdirSync(path.join(dir, ".unblackbox"));
  writeFileSync(path.join(dir, ".unblackbox", "concepts.json"), "{ not json");
  appendFileSync(path.join(dir, "src/server.js"), "\n// changed\n");
  const extra: Record<string, Record<string, unknown>> = {
    get_teaching_guide: { mode: "map" }, explain_term: { term: "API" }, find_symbol: { name: "createOrder" },
    outline_file: { file: "src/server.js" }, dependency_graph: { file: "src/server.js" }, explain_changes: { base: "main" },
    follow_action: { action: "place an order" },
  };
  const start = snapshot(dir);
  const readOnly = (await client.listTools()).tools.filter((t) => t.annotations?.readOnlyHint);
  assert.equal(readOnly.length, 16);
  for (const t of readOnly) {
    const r = await call(t.name, { path: dir, ...extra[t.name] });
    assert.equal(r.isError, false, `${t.name}: ${r.text.slice(0, 200)}`);
    assert.deepEqual(snapshot(dir), start, `${t.name} must not write`);
  }
});

test("explain_changes: base is only ever a commit, never a git option", async () => {
  const dir = project();
  appendFileSync(path.join(dir, "src/server.js"), "\n// changed\n");
  const victim = path.join(mkdtempSync(path.join(os.tmpdir(), "unblackbox-victim-")), "out.txt");
  const bad = await call("explain_changes", { path: dir, base: `--output=${victim}` });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /Unknown commit or branch/);
  assert.equal(existsSync(victim), false, "no file written through a git option");
  assert.equal((await call("explain_changes", { path: dir, base: "no-such-branch" })).isError, true);
  for (const base of ["main", "HEAD"]) {
    const ok = JSON.parse((await call("explain_changes", { path: dir, base })).text);
    assert.equal(ok.files[0].file, "src/server.js");
    assert.equal(ok.comparedTo, `${base} → working tree`);
  }
});

test("parallel writes lose nothing and leave no temporary files", async () => {
  const dir = project();
  const n = 12;
  const results = await Promise.all(Array.from({ length: n }, (_, i) => [
    call("log_learning", { path: dir, concept: `Concept ${i}`, summary: "s" }),
    call("save_visual", { path: dir, title: `Diagram ${i}`, mermaid: "flowchart LR\n  A --> B", caption: "c" }),
    call("record_quiz_result", { path: dir, concept: "Shared", correct: true }),
  ]).flat());
  assert.deepEqual(results.filter((r) => r.isError), []);
  const box = path.join(dir, ".unblackbox");
  const { concepts } = JSON.parse(readFileSync(path.join(box, "concepts.json"), "utf8"));
  assert.equal(Object.keys(concepts).length, n + 1);
  assert.equal(concepts.shared.correct, n);
  assert.equal(JSON.parse(readFileSync(path.join(box, "visuals.json"), "utf8")).visuals.length, n);
  assert.deepEqual(readdirSync(box).filter((f) => /\.tmp$|broken/.test(f)), []);
});

test("a failed write does not block later ones, and a broken visuals.json is kept", async () => {
  const dir = project();
  mkdirSync(path.join(dir, ".unblackbox"));
  writeFileSync(path.join(dir, ".unblackbox", "visuals.json"), "{ not json");
  const [bad, ok] = await Promise.all([
    call("export_study_guide", { path: dir }), // nothing to export yet
    call("save_visual", { path: dir, title: "T", mermaid: "flowchart LR\n  A --> B", caption: "c" }),
  ]);
  assert.equal(bad.isError, true);
  assert.equal(ok.isError, false, ok.text);
  const kept = readdirSync(path.join(dir, ".unblackbox")).filter((f) => f.startsWith("visuals.broken-"));
  assert.equal(kept.length, 1);
});
