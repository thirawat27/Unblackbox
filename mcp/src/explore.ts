// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// Code-exploration tools: facts a teacher needs before explaining a system.
// All heuristics are regex-based and language-agnostic enough for typical
// vibe-coded projects (JS/TS, Python). They report file:line so the assistant
// can read the real code before teaching.
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { buildImportGraph, CODE_EXT, findEntryPoints, JS_EXT, KNOWN_DEPS, walk, type FileInfo } from "./scan.js";

const exec = promisify(execFile);

interface Loaded { abs: string; files: FileInfo[]; texts: Map<string, string> }

async function load(root: string, filter: (f: FileInfo) => boolean = (f) => CODE_EXT.has(f.ext)): Promise<Loaded> {
  const abs = path.resolve(root);
  const st = await fs.stat(abs).catch(() => null);
  if (!st?.isDirectory()) throw new Error(`Not a directory: ${abs}`);
  const { files } = await walk(abs, 5000);
  const texts = new Map<string, string>();
  for (const f of files) {
    if (!filter(f) || f.bytes > 1_000_000) continue;
    try { texts.set(f.path, await fs.readFile(path.join(abs, f.path), "utf8")); } catch { /* skip */ }
  }
  return { abs, files, texts };
}

function lineOf(text: string, index: number): number {
  let n = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

const norm = (p: string) => p.split(path.sep).join("/");

// ---------------------------------------------------------------- outline_file

export async function outlineFile(root: string, file: string) {
  const abs = path.resolve(root);
  const rel = norm(path.isAbsolute(file) ? path.relative(abs, file) : file);
  const text = await fs.readFile(path.join(abs, rel), "utf8").catch(() => { throw new Error(`File not found: ${rel}`); });
  const lines = text.split("\n");
  const ext = path.extname(rel).toLowerCase();
  const symbols: Array<{ kind: string; name: string; line: number }> = [];
  const imports: string[] = [];
  const exports: string[] = [];
  const add = (kind: string, name: string, idx: number) => symbols.push({ kind, name, line: lineOf(text, idx) });
  if (ext === ".py") {
    for (const m of text.matchAll(/^(\s*)(async\s+)?def\s+(\w+)/gm)) add(m[1] ? "method" : "function", m[3], m.index!);
    for (const m of text.matchAll(/^class\s+(\w+)/gm)) add("class", m[1], m.index!);
    for (const m of text.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm)) imports.push(m[1] ?? m[2]);
    for (const m of text.matchAll(/^@(?:\w+\.)?(get|post|put|patch|delete|route)\(\s*['"]([^'"]+)/gm)) add("route", `${m[1].toUpperCase()} ${m[2]}`, m.index!);
  } else {
    for (const m of text.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*(\w+)/g)) add("function", m[1], m.index! + 1);
    for (const m of text.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>/g)) add("function", m[1], m.index! + 1);
    for (const m of text.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:default\s+)?class\s+(\w+)/g)) add("class", m[1], m.index! + 1);
    for (const m of text.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:interface|type)\s+(\w+)/g)) add("type", m[1], m.index! + 1);
    for (const m of text.matchAll(/\b(?:app|router|server)\.(get|post|put|patch|delete|all)\(\s*['"`]([^'"`]+)/g)) add("route", `${m[1].toUpperCase()} ${m[2]}`, m.index!);
    for (const m of text.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) add("route", `${m[1]} (Next.js route handler)`, m.index!);
    for (const m of text.matchAll(/(?:import\s+(?:[^'"]*?\s+from\s+)?|require\(\s*)['"]([^'"]+)['"]/g)) imports.push(m[1]);
    for (const m of text.matchAll(/export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var|interface|type)\s+(\w+)/g)) exports.push(m[1]);
    const cjs = text.match(/module\.exports\s*=\s*\{([^}]*)\}/);
    if (cjs) exports.push(...cjs[1].split(",").map((s) => s.split(":")[0].trim()).filter(Boolean));
    else if (/module\.exports\s*=\s*(\w+)/.test(text)) exports.push(text.match(/module\.exports\s*=\s*(\w+)/)![1] + " (default)");
  }
  symbols.sort((a, b) => a.line - b.line);
  const { files } = await walk(abs, 5000);
  const graph = await buildImportGraph(abs, files);
  const importedBy = [...graph].filter(([, t]) => t.has(rel)).map(([f]) => f);
  const importsProject = [...(graph.get(rel) ?? [])];
  return {
    file: rel, lines: lines.length, symbols, imports: [...new Set(imports)], exports: [...new Set(exports)],
    projectImports: importsProject, importedBy,
    role: importedBy.length >= 3 ? `hub: used by ${importedBy.length} files — changes here ripple widely` : importedBy.length === 0 ? "leaf/entry: nothing imports this file (entry point, page, script, or dead code)" : "regular module",
  };
}

// ---------------------------------------------------------------- find_symbol

export async function findSymbol(root: string, name: string, maxUsages = 60) {
  if (!/^[\w$.-]+$/.test(name)) throw new Error("Symbol name should be an identifier like createOrder or JWT_SECRET");
  const { texts } = await load(root);
  const esc = name.replace(/[.$]/g, "\\$&");
  const defRe = new RegExp(`(?:function\\s*\\*?\\s*${esc}\\b|(?:const|let|var|class|interface|type)\\s+${esc}\\b|def\\s+${esc}\\b|^\\s*${esc}\\s*=|\\b${esc}\\s*:\\s*(?:async\\s*)?(?:function|\\())`, "m");
  const useRe = new RegExp(`\\b${esc}\\b`, "g");
  const definitions: Array<{ file: string; line: number; code: string }> = [];
  const usages: Array<{ file: string; line: number; code: string }> = [];
  for (const [file, text] of texts) {
    const lines = text.split("\n");
    lines.forEach((l, i) => {
      if (!useRe.test(l)) return;
      useRe.lastIndex = 0;
      const entry = { file, line: i + 1, code: l.trim().slice(0, 160) };
      if (defRe.test(l)) definitions.push(entry); else if (usages.length < maxUsages) usages.push(entry);
    });
  }
  const filesUsing = [...new Set(usages.map((u) => u.file))];
  return {
    name, definitions, usageCount: usages.length, filesUsing, usages,
    hint: definitions.length === 0 ? "No definition found: it may come from a library, an environment variable, or be generated." : undefined,
  };
}

// ---------------------------------------------------------------- find_routes

export interface Route { method: string; path: string; file: string; line: number; guards: string[]; framework: string }

export async function findRoutes(root: string) {
  const { files, texts } = await load(root);
  const fileSet = new Set(files.map((f) => f.path));
  const routes: Route[] = [];
  // Express-style mounts: app.use('/api/x', mw1, mw2, routerVar) + const routerVar = require('./routes/x')
  const mounts = new Map<string, { prefix: string; guards: string[] }>();
  for (const [file, text] of texts) {
    if (!JS_EXT.includes(path.extname(file))) continue;
    const varToFile = new Map<string, string>();
    for (const m of text.matchAll(/(?:const|let|var|import)\s+(\w+)\s*(?:=\s*require\(\s*|from\s+)['"](\.[^'"]+)['"]/g)) {
      const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[2]));
      const hit = [base, ...JS_EXT.map((e) => base + e), ...JS_EXT.map((e) => `${base}/index${e}`)].find((c) => fileSet.has(c));
      if (hit) varToFile.set(m[1], hit);
    }
    for (const m of text.matchAll(/\b(?:app|router|server)\.use\(\s*['"`]([^'"`]+)['"`]\s*,([^)]*)\)/g)) {
      const args = m[2].split(",").map((s) => s.trim()).filter(Boolean);
      const target = args[args.length - 1];
      const f = varToFile.get(target);
      if (f) mounts.set(f, { prefix: m[1], guards: args.slice(0, -1) });
    }
  }
  for (const [file, text] of texts) {
    const ext = path.extname(file);
    if (JS_EXT.includes(ext)) {
      const mount = mounts.get(file);
      for (const m of text.matchAll(/\b(app|router|server|\w+Router)\.(get|post|put|patch|delete|all)\(\s*['"`]([^'"`]+)['"`]\s*,([^\n]*)/g)) {
        const inlineGuards = m[4].split(",").map((s) => s.trim()).filter((s) => /^[a-zA-Z_]\w*$/.test(s));
        const p = mount ? (mount.prefix.replace(/\/$/, "") + (m[3] === "/" ? "" : m[3])) || "/" : m[3];
        routes.push({ method: m[2].toUpperCase(), path: p, file, line: lineOf(text, m.index!), guards: [...(mount?.guards ?? []), ...inlineGuards], framework: "express-like" });
      }
      const next = file.match(/^(?:src\/)?app\/(.*)\/route\.(?:t|j)sx?$/);
      if (next) for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) {
        routes.push({ method: m[1], path: "/" + next[1].replace(/\(.*?\)\//g, ""), file, line: lineOf(text, m.index!), guards: [], framework: "next-app-router" });
      }
      const pagesApi = file.match(/^(?:src\/)?pages\/(api\/.*)\.(?:t|j)sx?$/);
      if (pagesApi) routes.push({ method: "ANY", path: "/" + pagesApi[1].replace(/\/index$/, ""), file, line: 1, guards: [], framework: "next-pages-api" });
    } else if (ext === ".py") {
      for (const m of text.matchAll(/^@(\w+)\.(get|post|put|patch|delete|route)\(\s*['"]([^'"]+)['"]([^)]*)\)/gm)) {
        const methods = m[2] === "route" ? (m[4].match(/methods\s*=\s*\[([^\]]*)\]/)?.[1].replace(/['"\s]/g, "") || "GET") : m[2].toUpperCase();
        const deps = [...m[4].matchAll(/Depends\((\w+)\)/g)].map((d) => d[1]);
        const after = text.slice(m.index!, m.index! + 400);
        if (/@login_required|current_user|Depends\(get_current_user/.test(after)) deps.push("auth-check");
        routes.push({ method: methods.toUpperCase(), path: m[3], file, line: lineOf(text, m.index!), guards: deps, framework: m[1] === "app" || m[1] === "router" ? "fastapi/flask" : m[1] });
      }
      for (const m of text.matchAll(/\bpath\(\s*['"]([^'"]*)['"]\s*,\s*([\w.]+)/g)) {
        routes.push({ method: "ANY", path: "/" + m[1], file, line: lineOf(text, m.index!), guards: [], framework: "django" });
      }
    }
  }
  const AUTH = /auth|login|session|protect|guard|jwt|token|verify/i;
  const enriched = routes.map((r) => ({ ...r, protected: r.guards.some((g) => AUTH.test(g)) }));
  const lines = ["flowchart LR", '  C(["Client"])'];
  enriched.slice(0, 25).forEach((r, i) => {
    const label = `${r.method} ${r.path}`.replace(/"/g, "'");
    lines.push(`  C -->|"${label}"| R${i}["${path.posix.basename(r.file)}:${r.line}${r.protected ? " 🔒" : ""}"]`);
  });
  return {
    count: enriched.length,
    routes: enriched,
    unprotectedWrites: enriched.filter((r) => !r.protected && ["POST", "PUT", "PATCH", "DELETE"].includes(r.method)).map((r) => `${r.method} ${r.path} (${r.file}:${r.line})`),
    mermaid: enriched.length ? lines.join("\n") : "",
    note: "🔒 = a guard/middleware whose name looks like auth was found. Detection is heuristic; read the route to confirm.",
  };
}

// ---------------------------------------------------------------- list_env_vars

export async function listEnvVars(root: string) {
  const { texts, abs, files } = await load(root);
  const vars = new Map<string, { name: string; uses: Array<{ file: string; line: number }>; defaults: string[] }>();
  const add = (name: string, file: string, line: number, def?: string) => {
    const v = vars.get(name) ?? { name, uses: [], defaults: [] };
    v.uses.push({ file, line });
    if (def !== undefined && !v.defaults.includes(def)) v.defaults.push(def);
    vars.set(name, v);
  };
  for (const [file, text] of texts) {
    for (const m of text.matchAll(/process\.env\.(\w+)(?:\s*(?:\|\||\?\?)\s*(['"`][^'"`]*['"`]|[\w.]+))?/g)) add(m[1], file, lineOf(text, m.index!), m[2]);
    for (const m of text.matchAll(/process\.env\[\s*['"](\w+)['"]\s*\]/g)) add(m[1], file, lineOf(text, m.index!));
    for (const m of text.matchAll(/import\.meta\.env\.(\w+)/g)) add(m[1], file, lineOf(text, m.index!));
    for (const m of text.matchAll(/os\.(?:environ\.get|getenv)\(\s*['"](\w+)['"](?:\s*,\s*([^)]+))?\)/g)) add(m[1], file, lineOf(text, m.index!), m[2]?.trim());
    for (const m of text.matchAll(/os\.environ\[\s*['"](\w+)['"]\s*\]/g)) add(m[1], file, lineOf(text, m.index!));
  }
  const documented = new Set<string>();
  for (const f of files.filter((f) => /(^|\/)\.env\.(example|sample|template)$|(^|\/)env\.example$/.test(f.path))) {
    try { for (const m of (await fs.readFile(path.join(abs, f.path), "utf8")).matchAll(/^\s*([A-Z_][A-Z0-9_]*)\s*=/gm)) documented.add(m[1]); } catch { /* skip */ }
  }
  const SECRET = /SECRET|KEY|TOKEN|PASSWORD|PASS|PRIVATE|CREDENTIAL/i;
  const list = [...vars.values()].map((v) => {
    const secret = SECRET.test(v.name);
    const hardcodedDefault = v.defaults.find((d) => /^['"`]/.test(d) && d.length > 2);
    return {
      ...v, kind: secret ? "secret" : "config", documentedInEnvExample: documented.has(v.name),
      warning: secret && hardcodedDefault ? `Secret has a hard-coded fallback ${hardcodedDefault}: if the variable is not set in production, anyone reading the code knows the secret.` : undefined,
    };
  }).sort((a, b) => Number(b.kind === "secret") - Number(a.kind === "secret") || a.name.localeCompare(b.name));
  return {
    count: list.length, variables: list,
    undocumented: list.filter((v) => !v.documentedInEnvExample).map((v) => v.name),
    hint: "Environment variables are settings passed in from outside the code (passwords, API keys, ports). Missing ones are a top cause of 'works on my machine, breaks on the server'.",
  };
}

// ---------------------------------------------------------------- explain_dependencies

const MORE_DEPS: Record<string, string> = {
  jsonwebtoken: "JWT: creates/verifies signed login tokens", bcrypt: "password hashing", bcryptjs: "password hashing (pure JS)",
  "better-sqlite3": "SQLite database driver (file-based DB)", sqlite3: "SQLite database driver", pg: "PostgreSQL driver", mysql2: "MySQL driver",
  axios: "HTTP client (call other APIs)", dotenv: "loads .env file into process.env", cors: "allows browsers from other sites to call this API",
  helmet: "security HTTP headers", morgan: "request logging", "express-session": "server-side sessions", "cookie-parser": "reads cookies",
  multer: "file uploads", nodemailer: "sends email", lodash: "utility functions", dayjs: "dates", "date-fns": "dates", moment: "dates (legacy)",
  uuid: "unique ids", nanoid: "short unique ids", "@tanstack/react-query": "server-state fetching/caching for React", swr: "data fetching for React",
  zustand: "React state store", redux: "state store", "@reduxjs/toolkit": "Redux state store", "react-router-dom": "page routing in React",
  "react-hook-form": "forms in React", yup: "validation", joi: "validation", typescript: "TypeScript compiler", eslint: "linter (code style/bug checks)",
  prettier: "code formatter", nodemon: "auto-restart server on save", "ts-node": "run TypeScript directly", tsx: "run TypeScript directly",
  playwright: "browser end-to-end tests", "@playwright/test": "browser end-to-end tests", cypress: "browser end-to-end tests",
  supertest: "HTTP API tests", "@testing-library/react": "React component tests", requests: "HTTP client (Python)", uvicorn: "ASGI server that runs FastAPI",
  gunicorn: "production Python web server", alembic: "database migrations for SQLAlchemy", psycopg2: "PostgreSQL driver (Python)", "python-dotenv": "loads .env (Python)",
  numpy: "numerical arrays", "scikit-learn": "machine learning", matplotlib: "charts", httpx: "HTTP client (Python)", redis: "Redis cache/queue client", ioredis: "Redis client",
  bullmq: "background job queue", "node-cron": "scheduled jobs", "socket.io-client": "realtime client", resend: "email API", twilio: "SMS/phone API",
};

export async function explainDependencies(root: string) {
  const abs = path.resolve(root);
  const out: Array<{ name: string; version: string; dev: boolean; purpose: string; manifest: string }> = [];
  const { files } = await walk(abs, 5000);
  for (const m of files.filter((f) => /(^|\/)package\.json$/.test(f.path) && f.path.split("/").length <= 3)) {
    try {
      const pkg = JSON.parse(await fs.readFile(path.join(abs, m.path), "utf8"));
      for (const [dev, deps] of [[false, pkg.dependencies], [true, pkg.devDependencies]] as const) {
        for (const [name, version] of Object.entries(deps ?? {})) out.push({ name, version: String(version), dev, purpose: KNOWN_DEPS[name] ?? MORE_DEPS[name] ?? (name.startsWith("@types/") ? "TypeScript type definitions" : "?"), manifest: m.path });
      }
    } catch { /* skip */ }
  }
  for (const m of files.filter((f) => /(^|\/)requirements[\w-]*\.txt$/.test(f.path))) {
    const txt = await fs.readFile(path.join(abs, m.path), "utf8").catch(() => "");
    for (const line of txt.split("\n")) {
      const d = line.trim().match(/^([A-Za-z0-9_.\-\[\]]+)\s*([=<>~!].*)?$/);
      if (!d || line.trim().startsWith("#")) continue;
      const name = d[1].replace(/\[.*\]/, "").toLowerCase();
      out.push({ name, version: d[2]?.trim() ?? "*", dev: false, purpose: KNOWN_DEPS[name] ?? MORE_DEPS[name] ?? "?", manifest: m.path });
    }
  }
  return {
    count: out.length, dependencies: out,
    unknown: out.filter((d) => d.purpose === "?").map((d) => d.name),
    hint: "A dependency is code someone else wrote that this project uses. '?' = not in Unblackbox's list; read its README before explaining it.",
  };
}

// ---------------------------------------------------------------- find_risks

const RISK_RULES: Array<{ id: string; re: RegExp; severity: "high" | "medium" | "low"; why: string; ext?: RegExp }> = [
  { id: "hardcoded-secret-fallback", re: /process\.env\.\w*(?:SECRET|KEY|TOKEN|PASSWORD)\w*\s*(?:\|\||\?\?)\s*['"`][^'"`]{3,}['"`]/i, severity: "high", why: "A secret falls back to a value written in the code. If the env var is missing in production, attackers who read the code can forge logins or call paid APIs." },
  { id: "hardcoded-credential", re: /(?:api[_-]?key|secret|password|passwd|token)\s*[:=]\s*['"`](?!\s*['"`])[A-Za-z0-9_\-]{12,}['"`]/i, severity: "high", why: "Looks like a credential written directly in code; it ends up in git history and anyone with the repo can use it." },
  { id: "known-key-format", re: /\b(?:sk_live_[0-9a-zA-Z]{10,}|AKIA[0-9A-Z]{16}|ghp_[0-9A-Za-z]{30,}|xox[bap]-[0-9A-Za-z-]{10,}|AIza[0-9A-Za-z\-_]{30,})/, severity: "high", why: "A real-looking live API key (Stripe/AWS/GitHub/Slack/Google). Rotate it and move it to an env var." },
  { id: "sql-string-building", re: /(?:query|execute|exec|prepare|raw)\s*\(\s*(?:`[^`]*\$\{|['"][^'"]*['"]\s*\+\s*\w)|f["'](?:SELECT|INSERT|UPDATE|DELETE)\b[^"']*\{/i, severity: "high", why: "SQL built by pasting values into the string. User input there allows SQL injection; use placeholders (?, $1) instead." },
  { id: "eval", re: /\beval\s*\(|new Function\s*\(/, severity: "high", why: "eval/new Function runs text as code; with user input it lets attackers run anything." },
  { id: "html-injection", re: /dangerouslySetInnerHTML|\.innerHTML\s*=\s*(?!['"`]\s*['"`])|v-html=/, severity: "medium", why: "Inserts raw HTML. If any part comes from users it allows XSS (running scripts in other users' browsers). Prefer textContent or escaping.", ext: /\.(t|j)sx?$|\.vue$|\.html$/ },
  { id: "cors-wildcard", re: /cors\(\s*\)|origin\s*:\s*['"]\*['"]|Access-Control-Allow-Origin['"],\s*['"]\*/, severity: "medium", why: "Any website can call this API from a browser. Fine for public data, risky with cookies or private data." },
  { id: "token-in-localstorage", re: /localStorage\.setItem\(\s*['"][^'"]*(?:token|jwt|auth)[^'"]*['"]/i, severity: "low", why: "Login token stored in localStorage can be read by any script on the page (e.g. via XSS). A trade-off worth understanding." },
  { id: "unvalidated-body", re: /req\.body\.\w+|request\.(?:json|form)\[/, severity: "low", why: "Request data used directly. Check that types and ranges are validated (e.g. quantity > 0, strings not empty)." },
  { id: "error-details-leak", re: /res\.(?:status\(\s*500\s*\)\.)?(?:send|json)\(\s*(?:err|error)(?:\.stack|\.message)?\s*\)/, severity: "medium", why: "Sends internal error details to the user; can leak paths, SQL, or secrets." },
  { id: "debug-mode", re: /DEBUG\s*=\s*True|app\.run\([^)]*debug\s*=\s*True/, severity: "medium", why: "Debug mode in production shows internals and may allow code execution (Flask debugger)." },
  { id: "disabled-tls-check", re: /rejectUnauthorized\s*:\s*false|verify\s*=\s*False|NODE_TLS_REJECT_UNAUTHORIZED/, severity: "high", why: "TLS certificate checks are turned off, so traffic can be intercepted." },
  { id: "todo", re: /\b(?:TODO|FIXME|HACK|XXX)\b/, severity: "low", why: "Unfinished work the AI or a developer left behind; worth knowing what is incomplete." },
];

export async function findRisks(root: string, maxPerRule = 8) {
  const { texts } = await load(root, (f) => CODE_EXT.has(f.ext) || f.ext === ".html" || /\.env/.test(f.path));
  const findings: Array<{ id: string; severity: string; file: string; line: number; code: string; why: string }> = [];
  const counts = new Map<string, number>();
  for (const [file, text] of texts) {
    if (/\.(test|spec)\.|__tests__|(^|\/)tests?\//.test(file)) continue;
    const lines = text.split("\n");
    lines.forEach((l, i) => {
      for (const r of RISK_RULES) {
        if (r.ext && !r.ext.test(file)) continue;
        if (!r.re.test(l)) continue;
        const c = counts.get(r.id) ?? 0;
        counts.set(r.id, c + 1);
        if (c < maxPerRule) findings.push({ id: r.id, severity: r.severity, file, line: i + 1, code: l.trim().slice(0, 160), why: r.why });
      }
    });
  }
  const order = { high: 0, medium: 1, low: 2 } as Record<string, number>;
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  return {
    summary: Object.fromEntries(["high", "medium", "low"].map((s) => [s, findings.filter((f) => f.severity === s).length])),
    totalsPerRule: Object.fromEntries(counts),
    findings,
    disclaimer: "Pattern-based learning hints, not a security audit. Read each line in context; logic bugs (missing checks, wrong business rules) are not detected here.",
  };
}

// ---------------------------------------------------------------- git_history

export async function gitHistory(root: string, opts: { file?: string; limit?: number } = {}) {
  const abs = path.resolve(root);
  const git = async (args: string[]) => (await exec("git", args, { cwd: abs, maxBuffer: 20 * 1024 * 1024, windowsHide: true })).stdout;
  try { await git(["rev-parse", "HEAD"]); } catch { throw new Error(`No git history in ${abs} (not a repo, or no commits yet).`); }
  const limit = opts.limit ?? 20;
  const fileArgs = opts.file ? ["--follow", "--", opts.file] : [];
  const log = await git(["log", `-n${limit}`, "--date=short", "--pretty=format:%h\t%ad\t%an\t%s", "--shortstat", ...fileArgs]);
  const commits: Array<{ hash: string; date: string; author: string; subject: string; changes?: string }> = [];
  for (const line of log.split("\n")) {
    if (!line.trim()) continue;
    const parts = line.split("\t");
    if (parts.length >= 4) commits.push({ hash: parts[0], date: parts[1], author: parts[2], subject: parts.slice(3).join("\t") });
    else if (commits.length) commits[commits.length - 1].changes = line.trim();
  }
  const total = Number((await git(["rev-list", "--count", "HEAD"])).trim());
  const first = (await git(["log", "--reverse", "--date=short", "--pretty=format:%ad", "-n1"]).catch(() => "")).trim();
  const names = await git(["log", "-n300", "--name-only", "--pretty=format:"]);
  const churn = new Map<string, number>();
  for (const n of names.split("\n").map((s) => s.trim()).filter(Boolean)) churn.set(n, (churn.get(n) ?? 0) + 1);
  const hotspots = [...churn].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([file, changes]) => ({ file, changes }));
  return {
    totalCommits: total, firstCommit: first, commits, hotspots: opts.file ? undefined : hotspots,
    hint: "Hotspots = files changed most often. They are usually the heart of the app (or the most fragile part) and worth understanding first.",
  };
}

// ---------------------------------------------------------------- reading_order

export async function readingOrder(root: string, max = 15) {
  const abs = path.resolve(root);
  const { files } = await walk(abs, 5000);
  const graph = await buildImportGraph(abs, files);
  const entries = await findEntryPoints(abs, files);
  const inDeg = new Map<string, number>();
  for (const t of graph.values()) for (const f of t) inDeg.set(f, (inDeg.get(f) ?? 0) + 1);
  // Entry points whose imports reach the most files first
  const reach = (start: string) => { const seen = new Set([start]); const q = [start]; while (q.length) for (const n of graph.get(q.shift()!) ?? []) if (!seen.has(n)) { seen.add(n); q.push(n); } return seen.size; };
  entries.sort((a, b) => reach(b) - reach(a));
  const order: Array<{ step: number; file: string; why: string }> = [];
  const seen = new Set<string>();
  const push = (file: string, why: string) => { if (!seen.has(file) && order.length < max) { seen.add(file); order.push({ step: order.length + 1, file, why }); } };
  const queue: Array<{ file: string; from?: string }> = entries.map((e) => ({ file: e }));
  while (queue.length && order.length < max) {
    const { file, from } = queue.shift()!;
    if (seen.has(file)) continue;
    const used = inDeg.get(file) ?? 0;
    push(file, !from ? "entry point: where the program starts" : used >= 3 ? `shared building block used by ${used} files (read early)` : `used by ${from}`);
    const next = [...(graph.get(file) ?? [])].sort((a, b) => (inDeg.get(b) ?? 0) - (inDeg.get(a) ?? 0));
    for (const n of next) queue.push({ file: n, from: file });
  }
  // Frontend/static files not reached through imports (e.g. public/*.js loaded by HTML)
  for (const f of files) {
    if (order.length >= max) break;
    if (/\.(html|vue|svelte)$/.test(f.path) || (/^(public|static)\//.test(f.path) && JS_EXT.includes(f.ext))) push(f.path, "frontend file loaded by the browser, not imported by the server");
  }
  return { entries, order, hint: "Read in this order; for each file ask 'what does it receive, what does it do, what does it hand on?'" };
}

// ---------------------------------------------------------------- dependency_graph

export async function dependencyGraph(root: string, file: string, depth = 1) {
  const abs = path.resolve(root);
  const rel = norm(path.isAbsolute(file) ? path.relative(abs, file) : file);
  const { files } = await walk(abs, 5000);
  const graph = await buildImportGraph(abs, files);
  if (!files.some((f) => f.path === rel)) throw new Error(`File not found in project: ${rel}`);
  const reverse = new Map<string, Set<string>>();
  for (const [a, ts] of graph) for (const t of ts) { if (!reverse.has(t)) reverse.set(t, new Set()); reverse.get(t)!.add(a); }
  const edges = new Set<string>();
  const walkDir = (start: string, g: Map<string, Set<string>>, forward: boolean) => {
    let frontier = [start]; const seen = new Set([start]);
    for (let d = 0; d < depth; d++) {
      const next: string[] = [];
      for (const n of frontier) for (const m of g.get(n) ?? []) { edges.add(forward ? `${n}|${m}` : `${m}|${n}`); if (!seen.has(m)) { seen.add(m); next.push(m); } }
      frontier = next;
    }
  };
  walkDir(rel, graph, true); walkDir(rel, reverse, false);
  const ids = new Map<string, string>(); const id = (n: string) => { if (!ids.has(n)) ids.set(n, `f${ids.size}`); return ids.get(n)!; };
  const lines = ["flowchart LR"];
  for (const e of [...edges].slice(0, 40)) { const [a, b] = e.split("|"); lines.push(`  ${id(a)}["${a}"] --> ${id(b)}["${b}"]`); }
  lines.push(`  classDef focus fill:#ffe4b5,stroke:#d08a00,stroke-width:2px`, `  class ${id(rel)} focus`);
  return {
    file: rel, imports: [...(graph.get(rel) ?? [])], importedBy: [...(reverse.get(rel) ?? [])],
    mermaid: edges.size ? lines.join("\n") : "", hint: "Arrows point from a file to what it imports. Highlighted box = the file you asked about. Anything pointing INTO it can break if you change it.",
  };
}
