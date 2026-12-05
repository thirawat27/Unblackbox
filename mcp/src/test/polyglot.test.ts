// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// The tools must work for any programming language, not only JS/Python.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanProject } from "../scan.js";
import { explainDependencies, findRisks, findRoutes, findSymbol, listEnvVars, outlineFile, readingOrder } from "../explore.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const R = path.resolve(here, "..", "..", "..", "examples", "polyglot");

test("scan: languages, ecosystems, entry points, cross-language import graph", async () => {
  const s = await scanProject(R);
  const langs = s.languages.map((l) => l.language);
  for (const l of ["Go", "Rust", "Java", "C", "C#", "PHP", "Ruby", "BASIC"]) assert.ok(langs.includes(l), `language ${l}`);
  for (const st of ["Gin (Go web framework)", "Spring Boot (Java web)", "Laravel (PHP framework)", "Ruby on Rails", "Rust / Cargo", ".NET"]) assert.ok(s.stack.includes(st), `stack ${st}`);
  for (const e of ["go-api/main.go", "rust-cli/src/main.rs", "c-tool/src/main.c", "dotnet-api/Program.cs", "java-app/src/main/java/com/acme/app/Application.java"]) assert.ok(s.entryPoints.includes(e), `entry ${e}`);
  assert.equal(s.packages?.list.length, 7);
  const hubs = s.hubs.map((h) => h.file);
  for (const h of ["c-tool/src/util.h", "go-api/internal/store/store.go", "rust-cli/src/net/mod.rs", "basic-game/gfx.bi", "java-app/src/main/java/com/acme/app/UserController.java"]) assert.ok(hubs.includes(h), `import resolved to ${h}`);
});

test("routes in Go, Java, C#, PHP, Ruby", async () => {
  const r = await findRoutes(R);
  const has = (m: string, p: string) => r.routes.find((x) => x.method === m && x.path === p);
  for (const [m, p] of [["GET", "/items"], ["POST", "/items"], ["GET", "/users"], ["POST", "/users"], ["GET", "/ping"], ["GET", "/dashboard"], ["POST", "/login"], ["GET", "/health"], ["ANY", "/orders"]]) assert.ok(has(m, p), `${m} ${p}`);
  assert.equal(has("GET", "/dashboard")!.protected, true, "laravel ->middleware('auth')");
  assert.equal(has("POST", "/login")!.protected, false, "guard on another line must not leak");
});

test("outline and symbols in many languages", async () => {
  const names = async (f: string) => (await outlineFile(R, f)).symbols.map((s) => s.name);
  assert.deepEqual(await names("go-api/main.go"), ["main", "GET /items", "POST /items", "listItems", "createItem"]);
  assert.deepEqual(await names("rust-cli/src/net/mod.rs"), ["Client", "fetch", "do_raw"]);
  assert.deepEqual(await names("c-tool/src/util.c"), ["add"]);
  assert.deepEqual(await names("basic-game/game.bas"), ["DrawBoard", "Score"]);
  assert.ok((await names("java-app/src/main/java/com/acme/app/UserController.java")).includes("createUser"));
  assert.ok((await names("dotnet-api/Program.cs")).includes("PingService"));
  const sym = await findSymbol(R, "fetch");
  assert.ok(sym.definitions.some((d) => d.file === "rust-cli/src/net/mod.rs"));
});

test("env vars, dependencies and risks in many languages", async () => {
  const env = await listEnvVars(R);
  for (const v of ["API_KEY", "JWT_SECRET", "STRIPE_KEY", "DB_CONN", "PORT"]) assert.ok(env.variables.some((x) => x.name === v), `env ${v}`);
  assert.ok(env.variables.find((x) => x.name === "API_KEY")!.warning, "Rust unwrap_or secret fallback flagged");
  const deps = await explainDependencies(R);
  for (const d of ["github.com/gin-gonic/gin", "tokio", "rails", "laravel/framework", "Newtonsoft.Json", "org.springframework.boot:spring-boot-starter-web"]) {
    const hit = deps.dependencies.find((x) => x.name === d);
    assert.ok(hit && hit.purpose !== "?", `dependency ${d} explained`);
  }
  const ids = (await findRisks(R)).findings.map((f) => f.id);
  for (const id of ["sql-format-string", "c-unsafe-function", "unsafe-block", "crash-on-error"]) assert.ok(ids.includes(id), `risk ${id}`);
});

test("reading order starts at real entry points and follows imports", async () => {
  const o = (await readingOrder(R)).order.map((x) => x.file);
  assert.ok(o.indexOf("go-api/main.go") < o.indexOf("go-api/internal/store/store.go"));
  assert.ok(o.includes("rust-cli/src/net/mod.rs"));
});
