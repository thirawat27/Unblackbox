// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { promises as fs } from "node:fs";
import path from "node:path";
import { CODE_EXT, ENTRY_NAMES, ENTRY_PATHS, JS_EXT, languageOf, MAIN_MARKERS, importSpecs, makeResolver } from "./languages.js";
import { internalDeps, isManifest, packageGraphMermaid, readPackages, type Pkg } from "./manifests.js";
export { CODE_EXT, JS_EXT } from "./languages.js";
import { erMermaid, parsePrisma, parsePythonModels, parseSql, type Table } from "./datamodel.js";

const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", ".next", ".nuxt", ".svelte-kit", ".turbo",
  "__pycache__", ".venv", "venv", "env", ".mypy_cache", ".pytest_cache", "target", "coverage",
  ".unblackbox", ".idea", ".vscode", ".cache", "vendor", "bin", "obj", ".gradle", "Pods",
]);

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
  "github.com/gin-gonic/gin": "Gin (Go web framework)", "github.com/labstack/echo/v4": "Echo (Go web framework)", "github.com/gofiber/fiber/v2": "Fiber (Go web framework)",
  "github.com/go-chi/chi/v5": "chi (Go router)", "gorm.io/gorm": "GORM (Go ORM)", axum: "axum (Rust web framework)", "actix-web": "actix-web (Rust web framework)",
  rocket: "Rocket (Rust web framework)", tokio: "Tokio (Rust async runtime)", diesel: "Diesel (Rust ORM)", sqlx: "SQLx (database access)",
  "org.springframework.boot:spring-boot-starter-web": "Spring Boot (Java web)", "io.ktor:ktor-server-core": "Ktor (Kotlin web)",
  rails: "Ruby on Rails", sinatra: "Sinatra (Ruby web)", "laravel/framework": "Laravel (PHP framework)", "symfony/framework-bundle": "Symfony (PHP framework)",
  phoenix: "Phoenix (Elixir web framework)", ecto: "Ecto (Elixir database)", flutter: "Flutter (mobile UI)", "Microsoft.AspNetCore.App": "ASP.NET Core",
  "Microsoft.EntityFrameworkCore": "Entity Framework (.NET ORM)", Qt5: "Qt (C++ UI)", Qt6: "Qt (C++ UI)", SDL2: "SDL2 (graphics/input)", Boost: "Boost (C++ libraries)",
  "cranelift-codegen": "Cranelift (JIT/compiler backend)", wgpu: "wgpu (GPU graphics)", winit: "winit (windows/input)",
};

export interface FileInfo { path: string; ext: string; lines: number; bytes: number; mtime?: number }

export interface ScanResult {
  root: string;
  totals: { files: number; codeFiles: number; codeLines: number; truncated: boolean };
  languages: Array<{ language: string; exts: string[]; files: number; lines: number }>;
  stack: string[];
  manifests: string[];
  scripts: Record<string, string>;
  entryPoints: string[];
  tree: string;
  hubs: Array<{ file: string; importedBy: number }>;
  largestFiles: Array<{ file: string; lines: number }>;
  dangerZones: string[];
  folderGraphMermaid: string;
  packages?: { list: Array<{ name: string; dir: string; ecosystem: string; entries: string[]; dependsOn: string[] }>; graphMermaid: string };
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
        const lines = 0; let bytes = 0;
        try {
          const st = await fs.stat(full);
          bytes = st.size;
          const info: FileInfo = { path: rel, ext, lines, bytes, mtime: st.mtimeMs };
          if (CODE_EXT.has(ext) && st.size < 2_000_000) info.lines = ((await readText(root, info)) ?? "").split("\n").length;
          files.push(info);
        } catch { files.push({ path: rel, ext, lines, bytes }); }
      }
    }
  }
  await rec(root);
  return { files, truncated };
}

// Small text cache so tools re-reading the same project stay fast.
const textCache = new Map<string, string>();
let cachedBytes = 0;
export async function readText(abs: string, f: FileInfo): Promise<string | null> {
  const key = `${abs}|${f.path}|${f.bytes}|${f.mtime ?? 0}`;
  const hit = textCache.get(key);
  if (hit !== undefined) return hit;
  let t: string;
  try { t = await fs.readFile(path.join(abs, f.path), "utf8"); } catch { return null; }
  if (f.mtime !== undefined && t.length < 2_000_000) {
    if (cachedBytes > 150_000_000) { textCache.clear(); cachedBytes = 0; }
    textCache.set(key, t); cachedBytes += t.length;
  }
  return t;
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

// Only the characters an import list can contain, so "export function ..." does not search the rest of the file for a "from".
const JS_IMPORT_RE = /(?:import\s+(?:[\w$*{},\s]*?\s+from\s+)?|export\s+[\w$*{},\s]*?\s+from\s+|require\(\s*|import\(\s*)['"]([^'"]+)['"]/g;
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
  if (["src", "app", "packages", "apps", "crates", "libs", "services", "modules"].includes(parts[0]) && parts.length > 2) return `${parts[0]}/${parts[1]}`;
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

/** File-level import graph for any language: file -> set of project files it imports. */
export async function buildImportGraph(abs: string, files: FileInfo[], packages?: Pkg[]): Promise<Map<string, Set<string>>> {
  const fileSet = new Set(files.map((f) => f.path));
  const aliases = await readAliases(abs);
  const pkgs = packages ?? await readPackages(abs, files.map((f) => f.path));
  const resolve = makeResolver(files.filter((f) => CODE_EXT.has(f.ext)).map((f) => f.path), pkgs.filter((p) => p.name).map((p) => ({ name: p.name, dir: p.dir, entries: p.entries })));
  const graph = new Map<string, Set<string>>();
  for (const f of files.filter((f) => CODE_EXT.has(f.ext) && f.bytes < 1_000_000)) {
    const txt = await readText(abs, f);
    if (txt === null) continue;
    const targets = new Set<string>();
    if (f.ext === ".py") {
      for (const m of txt.matchAll(PY_IMPORT_RE)) { const r = resolvePy(f.path, m[1] ?? m[2], fileSet); if (r && r !== f.path) targets.add(r); }
    } else if (JS_EXT.includes(f.ext)) {
      for (const m of txt.matchAll(JS_IMPORT_RE)) { const r = resolveJs(f.path, m[1], fileSet, aliases) ?? (m[1].startsWith(".") ? null : resolve(f.path, m[1])); if (r && r !== f.path) targets.add(r); }
    } else {
      for (const spec of importSpecs(txt)) { const r = resolve(f.path, spec); if (r && r !== f.path) targets.add(r); }
    }
    graph.set(f.path, targets);
  }
  return graph;
}

/** Entry-point candidates for any language: manifest entries, conventional names/paths, and files containing a main(). */
export async function findEntryPoints(abs: string, files: FileInfo[], packages?: Pkg[], graph?: Map<string, Set<string>>): Promise<string[]> {
  const fileSet = new Set(files.map((f) => f.path));
  const pkgs = packages ?? await readPackages(abs, files.map((f) => f.path));
  const byName = new Set<string>(); const byContent = new Set<string>();
  for (const p of pkgs) for (const e of p.entries) if (!/(^|\/)lib\.\w+$/.test(e)) byName.add(e);
  for (const f of files) {
    if (!CODE_EXT.has(f.ext) || /(^|\/)(tests?|__tests__|spec|examples?|benches|fixtures?|docs?)\//i.test(f.path) || /\.(test|spec)\./.test(f.path)) continue;
    const depth = f.path.split("/").length;
    if ((ENTRY_NAMES.includes(path.posix.basename(f.path, f.ext).toLowerCase()) && depth <= 3) || ENTRY_PATHS.test(f.path)) byName.add(f.path);
    else if (f.bytes < 500_000 && depth <= 10) { const t = await readText(abs, f); if (t && MAIN_MARKERS.test(t)) byContent.add(f.path); }
  }
  // include/import roots: big files nobody imports that pull in several others (e.g. BASIC/C programs with no main())
  const roots: string[] = [];
  if (graph) {
    const imported = new Set<string>(); for (const t of graph.values()) for (const x of t) imported.add(x);
    for (const [f, t] of graph) if (t.size >= 3 && !imported.has(f) && !/(^|\/)(tests?|examples?|benches)\//i.test(f)) roots.push(f);
    roots.sort((a, b) => (graph.get(b)!.size - graph.get(a)!.size));
  }
  return [...new Set([...byName, ...roots.slice(0, 5), ...[...byContent].sort((a, b) => a.split("/").length - b.split("/").length)])].filter((e) => fileSet.has(e));
}

export async function scanProject(root: string, opts: { maxDepth?: number; maxFiles?: number } = {}): Promise<ScanResult> {
  const abs = path.resolve(root);
  const st = await fs.stat(abs).catch(() => null);
  if (!st?.isDirectory()) throw new Error(`Not a directory: ${abs}`);
  const { files, truncated } = await walk(abs, opts.maxFiles ?? 5000);
  const fileSet = new Set(files.map((f) => f.path));
  const notes: string[] = [];

  // languages
  const langMap = new Map<string, { exts: Set<string>; files: number; lines: number }>();
  for (const f of files) {
    if (!CODE_EXT.has(f.ext)) continue;
    const name = languageOf(f.ext);
    const l = langMap.get(name) ?? { exts: new Set(), files: 0, lines: 0 };
    l.exts.add(f.ext); l.files++; l.lines += f.lines; langMap.set(name, l);
  }
  const languages = [...langMap].map(([language, v]) => ({ language, exts: [...v.exts], files: v.files, lines: v.lines })).sort((a, b) => b.lines - a.lines);

  // manifests (any ecosystem) + stack
  const manifests = files.map((f) => f.path).filter((p) => isManifest(p) || (/(^|\/)(Dockerfile|docker-compose\.ya?ml|compose\.ya?ml|schema\.prisma)$/.test(p) && p.split("/").length <= 3) || p === "README.md");
  const packages = await readPackages(abs, files.map((f) => f.path));
  const stack = new Set<string>(languages.slice(0, 4).filter((l) => l.lines > 0).map((l) => l.language));
  const scripts: Record<string, string> = packages.find((p) => p.manifest === "package.json")?.scripts ?? {};
  const ECO: Record<string, string> = { npm: "Node.js / npm", pip: "Python", python: "Python", cargo: "Rust / Cargo", go: "Go modules", maven: "Java / Maven", gradle: "JVM / Gradle", ruby: "Ruby / Bundler", composer: "PHP / Composer", dart: "Dart / Flutter", nuget: ".NET", mix: "Elixir / Mix", swiftpm: "Swift", vcpkg: "C++ / vcpkg", conan: "C++ / Conan", cmake: "C/C++ / CMake" };
  for (const p of packages) {
    stack.add(ECO[p.ecosystem] ?? p.ecosystem);
    for (const d of p.deps) { const label = KNOWN_DEPS[d.name] ?? KNOWN_DEPS[d.name.toLowerCase()]; if (label) stack.add(label); }
  }
  if (manifests.some((m) => m.endsWith("Dockerfile"))) stack.add("Docker");
  const graph = await buildImportGraph(abs, files, packages);
  const entryAll = await findEntryPoints(abs, files, packages, graph);
  const entryList = entryAll.slice(0, 25);
  if (entryAll.length > 25) notes.push(`${entryAll.length} entry-point candidates; showing 25.`);

  // import graph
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
  if (!edges.length) notes.push("No cross-folder imports detected (flat structure, or the language links files in a way Unblackbox could not follow).");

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
    languages, stack: [...stack].slice(0, 40), manifests, scripts, entryPoints: entryList,
    packages: packages.filter((p) => p.name).length ? {
      list: packages.filter((p) => p.name).slice(0, 60).map((p) => ({ name: p.name, dir: p.dir || ".", ecosystem: p.ecosystem, entries: p.entries, dependsOn: internalDeps(p, packages) })),
      graphMermaid: packageGraphMermaid(packages),
    } : undefined,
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
