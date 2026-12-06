// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, writeFileSync, readFileSync, existsSync, appendFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverJs = path.resolve(here, "..", "index.js");
const fixture = path.resolve(here, "..", "..", "..", "examples", "shop-app");

function setupProject(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "unblackbox-test-"));
  cpSync(fixture, dir, { recursive: true });
  const g = (...a: string[]) => execFileSync("git", a, { cwd: dir, stdio: "pipe" });
  g("init", "-q"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  g("add", "."); g("commit", "-qm", "init");
  return dir;
}

async function connect() {
  const client = new Client({ name: "test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverJs] }));
  return client;
}

const parse = (r: any) => JSON.parse(r.content[0].text);

test("end to end", async () => {
  const dir = setupProject();
  const client = await connect();
  try {
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    for (const t of ["explain_changes", "get_learning_profile", "get_teaching_guide", "log_learning", "record_quiz_result", "save_visual", "scan_project", "set_level"]) assert.ok(tools.includes(t), t);
    const prompts = (await client.listPrompts()).prompts.map((p) => p.name).sort();
    assert.deepEqual(prompts, ["explain-changes", "learn", "quiz", "review", "tour"]);

    // scan
    const scan = parse(await client.callTool({ name: "scan_project", arguments: { path: dir } }));
    assert.ok(scan.stack.some((s: string) => s.startsWith("Express")), "detects Express");
    assert.ok(scan.stack.some((s: string) => s.startsWith("Stripe")), "detects Stripe");
    assert.ok(scan.entryPoints.includes("src/server.js"), "finds entry point");
    assert.equal(scan.hubs[0].file, "src/db/database.js", "database is most imported");
    assert.ok(scan.dangerZones.some((d: string) => d.startsWith("src/middleware/auth.js")));
    assert.match(scan.folderGraphMermaid, /flowchart LR/);
    assert.deepEqual(scan.dataModel.tables.map((t: any) => t.name).sort(), ["order_items", "orders", "products", "users"]);
    assert.match(scan.dataModel.erMermaid, /users \|\|--o\{ orders/);
    assert.match(scan.dataModel.erMermaid, /products \|\|--o\{ order_items/);

    // explain changes (clean tree → last commit; then a dirty change)
    appendFileSync(path.join(dir, "src/routes/products.js"), "\n// TODO: add search\n");
    writeFileSync(path.join(dir, "src/routes/reviews.js"), "module.exports = {};\n");
    const ch = parse(await client.callTool({ name: "explain_changes", arguments: { path: dir } }));
    assert.match(ch.comparedTo, /uncommitted/);
    assert.equal(ch.files[0].file, "src/routes/products.js");
    assert.deepEqual(ch.untracked, ["src/routes/reviews.js"]);
    assert.match(ch.diff, /TODO: add search/);

    // journal
    let p = parse(await client.callTool({ name: "get_learning_profile", arguments: { path: dir } }));
    assert.equal(p.hasJournal, false);
    await client.callTool({ name: "log_learning", arguments: { path: dir, concept: "Middleware", summary: "โค้ดที่รันก่อน route", files: ["src/middleware/auth.js"] } });
    await client.callTool({ name: "record_quiz_result", arguments: { path: dir, concept: "Middleware", correct: true, question: "ถ้าไม่มี token จะได้อะไร" } });
    await client.callTool({ name: "set_level", arguments: { path: dir, level: 2, note: "traces checkout" } });
    p = parse(await client.callTool({ name: "get_learning_profile", arguments: { path: dir } }));
    assert.equal(p.level.value, 2);
    assert.equal(p.concepts[0].key, "middleware");
    assert.equal(p.concepts[0].mastery, 1);
    assert.equal(p.recentJournal.length, 3);
    const concepts = JSON.parse(readFileSync(path.join(dir, ".unblackbox", "concepts.json"), "utf8"));
    assert.equal(concepts.concepts.middleware.correct, 1);
    assert.ok(existsSync(path.join(dir, ".unblackbox", "journal.md")));

    // visuals
    const v = parse(await client.callTool({ name: "save_visual", arguments: { path: dir, title: "ภาพรวมระบบ", kind: "architecture", mermaid: "flowchart LR\n  A[หน้าเว็บ] --> B[server]", caption: "ลูกศร = ใครเรียกใคร", files: ["src/server.js"] } }));
    assert.equal(v.count, 1);
    await client.callTool({ name: "save_visual", arguments: { path: dir, title: "ภาพรวมระบบ", mermaid: "flowchart LR\n  A --> C", caption: "v2" } });
    const html = readFileSync(path.join(dir, ".unblackbox", "learning-map.html"), "utf8");
    assert.match(html, /ภาพรวมระบบ/);
    assert.match(html, /A --&gt; C/);
    assert.doesNotMatch(html, /A\[หน้าเว็บ\]/, "same title replaces old diagram");
    assert.match(html, /Middleware/, "concepts rendered");

    // guide + prompt
    for (const mode of ["pedagogy", "visuals"]) {
      const g = await client.callTool({ name: "get_teaching_guide", arguments: { mode } });
      assert.doesNotMatch((g as any).content[0].text, /guide file .* missing/);
    }
    const guide = await client.callTool({ name: "get_teaching_guide", arguments: { mode: "quiz" } });
    assert.match((guide as any).content[0].text, /Question types/);
    // a `##` section keeps its `###` subsections: the beginner rules must reach MCP-only clients
    const mapGuide = (await client.callTool({ name: "get_teaching_guide", arguments: { mode: "map" } }) as any).content[0].text;
    for (const h of ["Plain words first", "Systems first, files last", "Read the moment first"]) assert.ok(mapGuide.includes(h), `map guide includes ${h}`);
    const prompt = await client.getPrompt({ name: "tour", arguments: { path: dir } });
    assert.match((prompt.messages[0].content as any).text, /Follow one action/);

    // error path
    const bad = await client.callTool({ name: "scan_project", arguments: { path: path.join(dir, "nope") } });
    assert.equal((bad as any).isError, true);
  } finally {
    await client.close();
  }
});
