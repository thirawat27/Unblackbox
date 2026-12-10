// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.resolve(here, "..", "..", "..", "examples", "shop-app");

test("exploration and learning tools", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "unblackbox-tools-"));
  cpSync(fixture, dir, { recursive: true });
  const g = (...a: string[]) => execFileSync("git", a, { cwd: dir, stdio: "pipe" });
  g("init", "-q"); g("config", "user.email", "t@t"); g("config", "user.name", "t"); g("add", "."); g("commit", "-qm", "init");

  const client = new Client({ name: "test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.resolve(here, "..", "index.js")] }));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r: any = await client.callTool({ name, arguments: args });
    assert.ok(!r.isError, `${name} failed: ${r.content[0].text}`);
    return JSON.parse(r.content[0].text);
  };
  try {
    assert.equal((await client.listTools()).tools.length, 27);

    const routes = await call("find_routes", { path: dir });
    const post = routes.routes.find((r: any) => r.method === "POST" && r.path === "/api/orders");
    assert.ok(post, "mounted prefix resolved");
    assert.equal(post.protected, true, "requireAuth guard detected");
    assert.ok(routes.routes.some((r: any) => r.path === "/api/auth/login" && !r.protected));
    assert.match(routes.mermaid, /🔒/);

    const outline = await call("outline_file", { path: dir, file: "src/middleware/auth.js" });
    assert.deepEqual(outline.symbols.map((s: any) => s.name), ["requireAuth", "signToken"]);
    assert.ok(outline.importedBy.includes("src/server.js"));
    assert.ok(outline.exports.includes("requireAuth"));

    const sym = await call("find_symbol", { path: dir, name: "requireAuth" });
    assert.equal(sym.definitions[0].file, "src/middleware/auth.js");
    assert.ok(sym.filesUsing.includes("src/server.js"));

    const dg = await call("dependency_graph", { path: dir, file: "src/db/database.js" });
    assert.ok(dg.importedBy.length >= 4);
    assert.match(dg.mermaid, /classDef focus/);

    const env = await call("list_env_vars", { path: dir });
    const jwt = env.variables.find((v: any) => v.name === "JWT_SECRET");
    assert.equal(jwt.kind, "secret");
    assert.match(jwt.warning, /hard-coded fallback/);
    assert.ok(env.variables.some((v: any) => v.name === "PORT" && v.kind === "config"));

    const deps = await call("explain_dependencies", { path: dir });
    assert.match(deps.dependencies.find((d: any) => d.name === "jsonwebtoken").purpose, /JWT/);
    assert.equal(deps.unknown.length, 0);

    const risks = await call("find_risks", { path: dir });
    assert.ok(risks.findings.some((f: any) => f.id === "hardcoded-secret-fallback" && f.file === "src/middleware/auth.js"));
    assert.ok(risks.findings.some((f: any) => f.id === "token-in-localstorage"));
    assert.equal(risks.findings[0].severity, "high");

    const hist = await call("git_history", { path: dir });
    assert.equal(hist.totalCommits, 1);
    assert.ok(hist.hotspots.length > 0);

    const order = await call("reading_order", { path: dir });
    assert.equal(order.order[0].file, "src/server.js");
    assert.ok(order.order.some((s: any) => s.file === "public/app.js"));

    const term = await call("explain_term", { term: "middleware" });
    assert.equal(term.matches[0].term, "Middleware");
    assert.ok((await call("explain_term", {})).count >= 45);
    assert.equal((await call("explain_term", { term: "jwt" })).matches[0].term, "JWT");

    const tb = await call("record_teachback", { path: dir, concept: "Middleware", explanation: "a guard that runs before the route", verdict: "solid" });
    assert.equal(tb.concept.mastery, 1);
    assert.match(tb.concept.summary, /in my words/);

    const sg = await call("export_study_guide", { path: dir });
    assert.ok(existsSync(sg.path));
    assert.match(readFileSync(sg.path, "utf8"), /Self-test/);

    const map = await call("open_learning_map", { path: dir });
    assert.match(readFileSync(map.path, "utf8"), /Middleware/);

    // reply length: short by default, remembered once changed
    assert.equal((await call("get_learning_profile", { path: dir })).detail, "short");
    await call("set_preferences", { path: dir, detail: "detailed" });
    const prof = await call("get_learning_profile", { path: dir });
    assert.equal(prof.detail, "detailed");
    assert.equal(prof.detailIsDefault, false);

    // learning goal + path: a step completes only when its check passes at that depth
    await call("set_preferences", { path: dir, goal: "programmer" });
    const lp = await call("save_learning_path", { path: dir, goal: "write the backend myself", target: "L4", steps: [
      { concept: "Middleware", stage: "how", title: "Trace how requireAuth lets a request through", files: ["src/middleware/auth.js"], check: "What does requireAuth do when the header is missing?" },
      { concept: "Password hashing", stage: "why", title: "Explain why passwords are hashed, not encrypted" },
    ] });
    assert.equal(lp.pathTotal, 2);
    assert.equal(lp.pathDone, 0, "earlier teach-back had no stage, so nothing counts yet");
    assert.match(readFileSync(lp.path, "utf8"), /Trace how requireAuth/);
    const q = await call("record_quiz_result", { path: dir, concept: "Middleware", correct: true, stage: "why" });
    assert.equal(q.concept.depth, "why");
    assert.equal(q.pathDone, 1, "passing deeper than the step's stage completes it");
    const p2 = await call("get_learning_profile", { path: dir });
    assert.equal(p2.goal, "programmer");
    assert.equal(p2.detail, "detailed", "setting the goal keeps the stored detail");
    assert.equal(p2.path.nextStep.concept, "Password hashing");
    assert.match(readFileSync(path.join(dir, ".unblackbox", "learning-map.html"), "utf8"), /Learning path/);
    assert.match((await client.getPrompt({ name: "learn", arguments: { path: dir } }) as any).messages[0].content.text, /depth ladder|what → how → why/);

    const sm = await call("save_system_map", { path: dir, markdown: "# Shop: how it works\n\n## Run, debug, release\n...", summary: "first tour" });
    assert.match(readFileSync(sm.path, "utf8"), /Run, debug, release/);
    assert.match(readFileSync(path.join(dir, ".unblackbox", "journal.md"), "utf8"), /system map saved/);
  } finally {
    await client.close();
  }
});
