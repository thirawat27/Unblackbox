// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { promises as fs } from "node:fs";
import path from "node:path";
import { erMermaid, parsePrisma, parsePythonModels, parseSql, type Table } from "./datamodel.js";

const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", ".next", ".nuxt", ".svelte-kit", ".turbo",
  "__pycache__", ".venv", "venv", "env", ".mypy_cache", ".pytest_cache", "target", "coverage",
  ".unblackbox", ".idea", ".vscode", ".cache", "vendor", "bin", "obj", ".gradle", "Pods",
]);

export const CODE_EXT = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go", ".rs", ".java", ".kt", ".rb",
  ".php", ".cs", ".swift", ".vue", ".svelte", ".dart", ".c", ".cpp", ".h", ".sql", ".prisma",
]);
export const JS_EXT = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte"];

const ENTRY_NAMES = [
  "main", "index", "app", "server", "manage", "wsgi", "asgi", "cli", "__main__", "program", "page", "layout", "route",
];

const MANIFESTS = [
  "package.json", "requirements.txt", "pyproject.toml", "Pipfile", "go.mod", "Cargo.toml", "pom.xml",
  "build.gradle", "build.gradle.kts", "composer.json", "Gemfile", "pubspec.yaml", "Dockerfile",
  "docker-compose.yml", "compose.yaml", "prisma/schema.prisma", "README.md",
];

// dependency name -> human label
export const KNOWN_DEPS: Record<string, string> = {
  next: "Next.js (React framework, file-based routing)", react: "React (UI library)", vue: "Vue (UI framework)",
  nuxt: "Nuxt (Vue framework)", svelte: "Svelte", "@sveltejs/kit": "SvelteKit", "@angular/core": "Angular",
  express: "Express (Node web server)", fastify: "Fastify (Node web server)", "@nestjs/core": "NestJS",
  hono: "Hono (web framework)", koa: "Koa", "@prisma/client": "Prisma (database ORM)", prisma: "Prisma (database ORM)",
  "drizzle-orm": "Drizzle (database ORM)", mongoose: "Mongoose (MongoDB)", typeorm: "TypeORM", sequelize: "Sequelize",
  "@supabase/supabase-js": "Supabase (hosted DB/auth)", firebase: "Firebase", "next-auth": "NextAuth (authentication)",
  "@clerk/nextjs": "Clerk (authentication)", stripe: "Stripe (payments)", tailwindcss: "Tailwind CSS", vite: "Vite (build tool)",
  electron: "Electron (desktop app)", "react-native": "React Native (mobile)", expo: "Expo (mobile)",
  "socket.io": "Socket.IO (realtime)", zod: "Zod (validation)", "@trpc/server": "tRPC", graphql: "GraphQL",
  openai: "OpenAI API", "@anthropic-ai/sdk": "Anthropic API", jest: "Jest (tests)", vitest: "Vitest (tests)",
  django: "Django (Python web framework)", flask: "Flask (Python web framework)", fastapi: "FastAPI (Python API framework)",
  sqlalchemy: "SQLAlchemy (database ORM)", pydantic: "Pydantic (validation)", streamlit: "Streamlit (data apps)",
  pytest: "pytest (tests)", celery: "Celery (background jobs)", pandas: "pandas (data)", langchain: "LangChain",
};

export interface FileInfo { path: string; ext: string; lines: number; bytes: number }

export interface ScanResult {
  root: string;
  totals: { files: number; codeFiles: number; codeLines: number; truncated: boolean };
  languages: Array<{ ext: string; files: number; lines: number }>;
  stack: string[];
  manifests: string[];
  scripts: Record<string, string>;
  entryPoints: string[];
  tree: string;
  hubs: Array<{ file: string; importedBy: number }>;
  largestFiles: Array<{ file: string; lines: number }>;
  dangerZones: string[];
  folderGraphMermaid: string;
  dataModel: { tables: Array<{ name: string; columns: string[]; source: string }>; erMermaid: string };
  notes: string[];
}

export async function walk(root: string, maxFiles: number): Promise<{ files: FileInfo[]; truncated: boolean }> {
  const files: FileInfo[] = [];
  let truncated = false;
  async function rec(dir: string): Promise<void> {
    if (files.length >= maxFiles) { truncated = true; return; }
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (files.length >= maxFiles) { truncated = true; return; }
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (IGNORE_DIRS.has(e.name) || (e.name.startsWith(".") && e.name !== ".github")) continue;
        await rec(full);
      } else if (e.isFile()) {
        const rel = path.relative(root, full).split(path.sep).join("/");
        const ext = path.extname(e.name).toLowerCase();
        let lines = 0; let bytes = 0;
        try {
          const st = await fs.stat(full);
          bytes = st.size;
          if (CODE_EXT.has(ext) && st.size < 2_000_000) {
            const txt = await fs.readFile(full, "utf8");
            lines = txt.split("\n").length;
          }
        } catch { /* unreadable */ }
        files.push({ path: rel, ext, lines, bytes });
      }
    }
  }
  await rec(root);
  return { files, truncated };
}

function buildTree(files: FileInfo[], maxDepth: number): string {
  interface Node { children: Map<string, Node>; files: number }
  const rootNode: Node = { children: new Map(), files: 0 };
  for (const f of files) {
    const parts = f.path.split("/");
    let node = rootNode;
    node.files++;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!node.children.has(p)) node.children.set(p, { children: new Map(), files: 0 });
      node = node.children.get(p)!;
      node.files++;
    }
  }
  const lines: string[] = [];
  const topFiles = files.filter((f) => !f.path.includes("/")).map((f) => f.path);
  function rec(node: Node, prefix: string, depth: number) {
    for (const [name, child] of node.children) {
      lines.push(`${prefix}${name}/  (${child.files} files)`);
      if (depth < maxDepth) rec(child, prefix + "  ", depth + 1);
    }
  }
  rec(rootNode, "", 1);
  for (const f of topFiles) lines.push(f);
  return lines.join("\n");
}

const JS_IMPORT_RE = /(?:import\s+(?:[^'"]*?\s+from\s+)?|export\s+[^'"]*?\s+from\s+|require\(\s*|import\(\s*)['"]([^'"]+)['"]/g;
const PY_IMPORT_RE = /^\s*(?:from\s+(\.*[\w.]*)\s+import|import\s+([\w.]+))/gm;

function resolveJs(fromFile: string, spec: string, fileSet: Set<string>, aliases: Array<[string, string]>): string | null {
  let base: string | null = null;
  if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  else {
    for (const [prefix, target] of aliases) {
      if (spec.startsWith(prefix)) { base = path.posix.normalize(target + spec.slice(prefix.length)); break; }
    }
  }
  if (base === null) return null;
  base = base.replace(/^\.\//, "");
  const stripped = base.replace(/\.(js|mjs|cjs|jsx)$/, "");
  const candidates = [base, ...JS_EXT.map((e) => stripped + e), ...JS_EXT.map((e) => `${base}/index${e}`)];
  for (const c of candidates) if (fileSet.has(c)) return c;
  return null;
}

function resolvePy(fromFile: string, mod: string, fileSet: Set<string>): string | null {
  let baseDir = "";
  let name = mod;
  if (mod.startsWith(".")) {
    const dots = mod.match(/^\.+/)![0].length;
    baseDir = path.posix.dirname(fromFile);
    for (let i = 1; i < dots; i++) baseDir = path.posix.dirname(baseDir);
    name = mod.slice(dots);
  }
  const rel = name.split(".").filter(Boolean).join("/");
  const roots = baseDir ? [baseDir] : ["", "src", "app"];
  for (const r of roots) {
    const b = path.posix.join(r, rel);
    for (const c of [`${b}.py`, `${b}/__init__.py`]) {
      const n = c.replace(/^\.?\//, "");
      if (fileSet.has(n)) return n;
    }
  }
  return null;
}

async function readAliases(root: string): Promise<Array<[string, string]>> {
  const out: Array<[string, string]> = [];
  for (const name of ["tsconfig.json", "jsconfig.json"]) {
    try {
      const raw = await fs.readFile(path.join(root, name), "utf8");
      const json = JSON.parse(raw.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"));
      const baseUrl: string = json.compilerOptions?.baseUrl ?? ".";
      const paths: Record<string, string[]> = json.compilerOptions?.paths ?? {};
      for (const [k, v] of Object.entries(paths)) {
        if (!v?.[0]) continue;
        const prefix = k.replace(/\*$/, "");
        const target = path.posix.join(baseUrl, v[0].replace(/\*$/, ""));
        out.push([prefix, target.endsWith("/") || prefix.endsWith("/") ? target.replace(/\/?$/, "/") : target]);
      }
    } catch { /* none */ }
  }
  if (!out.some(([p]) => p === "@/")) out.push(["@/", "src/"], ["~/", "src/"]);
  return out;
}

function topFolder(p: string): string {
  const parts = p.split("/");
  if (parts.length === 1) return "(root)";
  if ((parts[0] === "src" || parts[0] === "app" || parts[0] === "packages" || parts[0] === "apps") && parts.length > 2) return `${parts[0]}/${parts[1]}`;
  return parts[0];
}

const DANGER_PATTERNS: Array<[RegExp, string]> = [
  [/(^|\/)middleware\.(t|j)sx?$/, "runs on every request (access control/redirects)"],
  [/auth|session|login|jwt|oauth|passport/i, "authentication / who can access what"],
  [/payment|stripe|checkout|billing|invoice/i, "money / payments"],
  [/migrations?\//i, "database migrations (changing history breaks databases)"],
  [/schema\.prisma$|models?\.py$|schema\.(t|j)s$/i, "data model (changes need migrations)"],
  [/(^|\/)\.env(\.|$)|secrets?|credentials?/i, "secrets / configuration"],
  [/webhook/i, "webhooks called by external services"],
  [/cron|queue|worker|jobs?\//i, "background jobs (run without a user watching)"],
];

/** File-level import graph for JS/TS and Python: file -> set of project files it imports. */
export async function buildImportGraph(abs: string, files: FileInfo[]): Promise<Map<string, Set<string>>> {
  const fileSet = new Set(files.map((f) => f.path));
  const aliases = await readAliases(abs);
  const graph = new Map<string, Set<string>>();
  const codeFiles = files.filter((f) => (JS_EXT.includes(f.ext) || f.ext === ".py") && f.bytes < 1_000_000);
  for (const f of codeFiles) {
    let txt: string;
    try { txt = await fs.readFile(path.join(abs, f.path), "utf8"); } catch { continue; }
    const targets = new Set<string>();
    if (f.ext === ".py") {
      for (const m of txt.matchAll(PY_IMPORT_RE)) {
        const r = resolvePy(f.path, m[1] ?? m[2], fileSet);
        if (r && r !== f.path) targets.add(r);
      }
    } else {
      for (const m of txt.matchAll(JS_IMPORT_RE)) {
        const r = resolveJs(f.path, m[1], fileSet, aliases);
        if (r && r !== f.path) targets.add(r);
      }
    }
    graph.set(f.path, targets);
  }
  return graph;
}

/** Entry-point candidates: package.json main/bin plus conventional file names near the root. */
export async function findEntryPoints(abs: string, files: FileInfo[]): Promise<string[]> {
  const fileSet = new Set(files.map((f) => f.path));
  const out = new Set<string>();
  try {
    const pkg = JSON.parse(await fs.readFile(path.join(abs, "package.json"), "utf8"));
    for (const e of [pkg.main, ...(typeof pkg.bin === "string" ? [pkg.bin] : Object.values(pkg.bin ?? {}))]) {
      if (typeof e === "string") out.add(path.posix.normalize(e));
    }
  } catch { /* no package.json */ }
  for (const f of files) {
    if (!CODE_EXT.has(f.ext)) continue;
    if (ENTRY_NAMES.includes(path.posix.basename(f.path, f.ext)) && f.path.split("/").length <= 3) out.add(f.path);
  }
  return [...out].filter((e) => fileSet.has(e));
}

export async function scanProject(root: string, opts: { maxDepth?: number; maxFiles?: number } = {}): Promise<ScanResult> {
  const abs = path.resolve(root);
  const st = await fs.stat(abs).catch(() => null);
  if (!st?.isDirectory()) throw new Error(`Not a directory: ${abs}`);
  const { files, truncated } = await walk(abs, opts.maxFiles ?? 5000);
  const fileSet = new Set(files.map((f) => f.path));
  const notes: string[] = [];

  // languages
  const langMap = new Map<string, { files: number; lines: number }>();
  for (const f of files) {
    if (!CODE_EXT.has(f.ext)) continue;
    const l = langMap.get(f.ext) ?? { files: 0, lines: 0 };
    l.files++; l.lines += f.lines; langMap.set(f.ext, l);
  }
  const languages = [...langMap].map(([ext, v]) => ({ ext, ...v })).sort((a, b) => b.lines - a.lines);

  // manifests + stack
  const manifests = files.map((f) => f.path).filter((p) => MANIFESTS.some((m) => p === m || p.endsWith("/" + m)) && p.split("/").length <= 3);
  const stack = new Set<string>();
  let scripts: Record<string, string> = {};
  const entryPoints = new Set<string>();
  for (const m of manifests.filter((p) => p.endsWith("package.json"))) {
    try {
      const pkg = JSON.parse(await fs.readFile(path.join(abs, m), "utf8"));
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      for (const d of Object.keys(deps)) if (KNOWN_DEPS[d]) stack.add(KNOWN_DEPS[d]);
      if (m === "package.json") scripts = pkg.scripts ?? {};
      const dir = path.posix.dirname(m) === "." ? "" : path.posix.dirname(m) + "/";
      for (const e of [pkg.main, ...(typeof pkg.bin === "string" ? [pkg.bin] : Object.values(pkg.bin ?? {}))]) {
        if (typeof e === "string") entryPoints.add(path.posix.normalize(dir + e));
      }
    } catch { notes.push(`Could not parse ${m}`); }
  }
  for (const m of manifests.filter((p) => /requirements\.txt$|pyproject\.toml$|Pipfile$/.test(p))) {
    try {
      const txt = (await fs.readFile(path.join(abs, m), "utf8")).toLowerCase();
      for (const [d, label] of Object.entries(KNOWN_DEPS)) if (new RegExp(`(^|[\\s"'\\[])${d}([\\s=<>~!"'\\[,]|$)`, "m").test(txt)) stack.add(label);
    } catch { /* ignore */ }
  }
  if (manifests.some((m) => m.endsWith("go.mod"))) stack.add("Go");
  if (manifests.some((m) => m.endsWith("Cargo.toml"))) stack.add("Rust");
  if (manifests.some((m) => m.endsWith("Dockerfile"))) stack.add("Docker");

  for (const f of files) {
    const base = path.posix.basename(f.path, f.ext);
    if (!CODE_EXT.has(f.ext)) continue;
    const depth = f.path.split("/").length;
    if (ENTRY_NAMES.includes(base) && depth <= 3) entryPoints.add(f.path);
  }
  // Next.js app router: pages and routes are entry points; keep it short
  const entryList = [...entryPoints].filter((e) => fileSet.has(e) || !e.includes("/")).slice(0, 25);
  if (entryPoints.size > 25) notes.push(`${entryPoints.size} entry-point candidates; showing 25.`);

  // import graph
  const graph = await buildImportGraph(abs, files);
  const inDegree = new Map<string, number>();
  const folderEdges = new Map<string, number>();
  for (const [from, targets] of graph) {
    const f = { path: from };
    for (const t of targets) {
      inDegree.set(t, (inDegree.get(t) ?? 0) + 1);
      const a = topFolder(f.path); const b = topFolder(t);
      if (a !== b) folderEdges.set(`${a}|${b}`, (folderEdges.get(`${a}|${b}`) ?? 0) + 1);
    }
  }
  const hubs = [...inDegree].map(([file, importedBy]) => ({ file, importedBy }))
    .sort((a, b) => b.importedBy - a.importedBy).slice(0, 12);

  const edges = [...folderEdges].sort((a, b) => b[1] - a[1]).slice(0, 20);
  const ids = new Map<string, string>();
  const id = (n: string) => { if (!ids.has(n)) ids.set(n, `n${ids.size}`); return ids.get(n)!; };
  const mermaid = edges.length
    ? ["flowchart LR", ...edges.map(([k, n]) => { const [a, b] = k.split("|"); return `  ${id(a)}["${a}"] -->|${n}| ${id(b)}["${b}"]`; })].join("\n")
    : "";
  if (!edges.length) notes.push("No cross-folder imports detected (non-JS/Python project, or a flat structure).");

  const largestFiles = files.filter((f) => CODE_EXT.has(f.ext)).sort((a, b) => b.lines - a.lines).slice(0, 8)
    .map((f) => ({ file: f.path, lines: f.lines }));

  const danger = new Map<string, string>();
  for (const f of files) {
    if (danger.size >= 20) break;
    for (const [re, why] of DANGER_PATTERNS) if (re.test(f.path)) { danger.set(f.path, why); break; }
  }

  // data model → ER diagram
  const tables: Table[] = [];
  for (const f of files) {
    if (f.bytes > 1_000_000) continue;
    const isPrisma = f.ext === ".prisma";
    const isPy = f.ext === ".py" && /models?|schema|tables?|db/i.test(f.path);
    const maybeSql = f.ext === ".sql" || JS_EXT.includes(f.ext) || f.ext === ".py" || f.ext === ".go";
    if (!isPrisma && !maybeSql) continue;
    let txt: string;
    try { txt = await fs.readFile(path.join(abs, f.path), "utf8"); } catch { continue; }
    if (isPrisma) tables.push(...parsePrisma(txt, f.path));
    else if (/CREATE\s+TABLE/i.test(txt)) tables.push(...parseSql(txt, f.path));
    else if (isPy) tables.push(...parsePythonModels(txt, f.path));
  }
  const seen = new Set<string>();
  const uniqTables = tables.filter((t) => !seen.has(t.name.toLowerCase()) && seen.add(t.name.toLowerCase())).slice(0, 30);
  if (!uniqTables.length) notes.push("No data model found (no CREATE TABLE, Prisma schema or ORM models detected).");

  return {
    root: abs,
    totals: { files: files.length, codeFiles: files.filter((f) => CODE_EXT.has(f.ext)).length, codeLines: languages.reduce((s, l) => s + l.lines, 0), truncated },
    languages, stack: [...stack], manifests, scripts, entryPoints: entryList,
    tree: buildTree(files, opts.maxDepth ?? 2), hubs, largestFiles,
    dangerZones: [...danger].map(([f, why]) => `${f}: ${why}`),
    folderGraphMermaid: mermaid,
    dataModel: {
      tables: uniqTables.map((t) => ({ name: t.name, source: t.source, columns: t.columns.map((c) => c.name + (c.pk ? " (PK)" : c.fk ? ` (FK→${c.fk})` : "")) })),
      erMermaid: erMermaid(uniqTables),
    },
    notes,
  };
}
