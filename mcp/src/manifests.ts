// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
//
// Reads dependency manifests of any ecosystem (npm, pip/poetry, Cargo, Go, Maven,
// Gradle, Bundler, Composer, pub, NuGet, Mix, SwiftPM, vcpkg/conan, CMake) into one shape,
// and draws how the packages of one repository depend on each other.
import { promises as fs } from "node:fs";
import path from "node:path";

export interface Dep { name: string; version: string; dev: boolean }
export interface Pkg { name: string; dir: string; manifest: string; ecosystem: string; deps: Dep[]; entries: string[]; scripts?: Record<string, string> }

const MANIFEST_RE = /(^|\/)(package\.json|requirements[\w-]*\.txt|pyproject\.toml|Pipfile|setup\.py|Cargo\.toml|go\.mod|pom\.xml|build\.gradle(\.kts)?|Gemfile|composer\.json|pubspec\.yaml|[^/]+\.csproj|[^/]+\.fsproj|mix\.exs|Package\.swift|vcpkg\.json|conanfile\.txt|CMakeLists\.txt|deno\.json)$/;
export const isManifest = (p: string) => MANIFEST_RE.test(p) && p.split("/").length <= 5;

/** Minimal TOML reader: { section: { key: rawValue } } (multi-line arrays/tables joined). */
function readToml(text: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = { "": {} };
  let section = ""; let pendingKey = ""; let pendingVal = ""; let depth = 0;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\s+#.*$/, "").trimEnd();
    if (depth > 0) { pendingVal += " " + line.trim(); depth += (line.match(/[[{]/g) ?? []).length - (line.match(/[\]}]/g) ?? []).length; if (depth <= 0) { out[section][pendingKey] = pendingVal; depth = 0; } continue; }
    const sec = line.match(/^\s*\[\[?([^\]]+)\]\]?\s*$/);
    if (sec) { section = sec[1].trim(); out[section] ??= {}; continue; }
    const kv = line.match(/^\s*([\w.\-"]+)\s*=\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].replace(/"/g, ""); const val = kv[2].trim();
    const open = (val.match(/[[{]/g) ?? []).length - (val.match(/[\]}]/g) ?? []).length;
    if (open > 0) { pendingKey = key; pendingVal = val; depth = open; continue; }
    out[section][key] = val;
  }
  return out;
}
const q = (v?: string) => v?.match(/^["']([^"']*)/)?.[1] ?? "";
const tomlDeps = (sec: Record<string, string> | undefined, dev: boolean): Dep[] => Object.entries(sec ?? {}).filter(([n]) => n !== "python").map(([name, v]) => ({
  name: name.replace(/\.workspace$/, ""), dev,
  version: /^["']/.test(v) ? q(v) : v.match(/version\s*=\s*"([^"]*)"/)?.[1] ?? (/workspace\s*=\s*true/.test(v) ? "workspace" : /path\s*=/.test(v) ? "local" : "*"),
}));
const pep508 = (s: string, dev = false): Dep | null => { const m = s.trim().match(/^([A-Za-z0-9_.\-]+)(?:\[[^\]]*\])?\s*(.*)$/); return m && !s.trim().startsWith("#") && !s.trim().startsWith("-") ? { name: m[1].toLowerCase(), version: m[2].replace(/;.*/, "").trim() || "*", dev } : null; };

async function parse(abs: string, m: string): Promise<Pkg | null> {
  let t: string;
  try { t = await fs.readFile(path.join(abs, m), "utf8"); } catch { return null; }
  const file = path.posix.basename(m);
  const dir = path.posix.dirname(m) === "." ? "" : path.posix.dirname(m);
  const at = (p: string) => path.posix.normalize(dir ? `${dir}/${p}` : p);
  const pkg = (ecosystem: string, name: string, deps: Dep[], entries: string[] = [], scripts?: Record<string, string>): Pkg => ({ name: name || path.posix.basename(dir || abs), dir, manifest: m, ecosystem, deps, entries, scripts });

  if (file === "package.json" || file === "deno.json") {
    try {
      const j = JSON.parse(t);
      const deps = [...Object.entries(j.dependencies ?? {}).map(([n, v]) => ({ name: n, version: String(v), dev: false })), ...Object.entries(j.devDependencies ?? {}).map(([n, v]) => ({ name: n, version: String(v), dev: true }))];
      const entries = [j.main, j.module, ...(typeof j.bin === "string" ? [j.bin] : Object.values(j.bin ?? {}))].filter((e): e is string => typeof e === "string").map(at);
      return pkg("npm", j.name, deps, entries, j.scripts ?? {});
    } catch { return null; }
  }
  if (/^requirements/.test(file)) return pkg("pip", "", t.split("\n").map((l) => pep508(l, /dev|test/.test(file))).filter((d): d is Dep => !!d));
  if (file === "pyproject.toml" || file === "Pipfile") {
    const toml = readToml(t);
    const arr = (v?: string) => [...(v ?? "").matchAll(/["']([^"']+)["']/g)].map((x) => x[1]);
    const deps = [...arr(toml["project"]?.dependencies).map((s) => pep508(s)), ...tomlDeps(toml["tool.poetry.dependencies"], false), ...tomlDeps(toml["tool.poetry.group.dev.dependencies"], true), ...tomlDeps(toml["packages"], false), ...tomlDeps(toml["dev-packages"], true)].filter((d): d is Dep => !!d);
    return pkg("python", q(toml["project"]?.name) || q(toml["tool.poetry"]?.name), deps);
  }
  if (file === "setup.py") return pkg("python", t.match(/name\s*=\s*['"]([^'"]+)/)?.[1] ?? "", [...(t.match(/install_requires\s*=\s*\[([^\]]*)\]/)?.[1] ?? "").matchAll(/['"]([^'"]+)['"]/g)].map((x) => pep508(x[1])).filter((d): d is Dep => !!d));
  if (file === "Cargo.toml") {
    const toml = readToml(t);
    if (!toml["package"]) return null; // workspace-only manifest
    const bins = [...t.matchAll(/\[\[bin\]\][^[]*?path\s*=\s*"([^"]+)"/g)].map((x) => at(x[1]));
    return pkg("cargo", q(toml["package"].name), [...tomlDeps(toml["dependencies"], false), ...tomlDeps(toml["dev-dependencies"], true), ...tomlDeps(toml["build-dependencies"], true)], [at("src/main.rs"), at("src/lib.rs"), ...bins]);
  }
  if (file === "go.mod") {
    const deps: Dep[] = [];
    for (const x of t.matchAll(/^\s*(?:require\s+)?([\w.\-]+\.[\w.\-/]+)\s+(v[\w.\-+]+)(\s*\/\/\s*indirect)?/gm)) if (!x[3]) deps.push({ name: x[1], version: x[2], dev: false });
    return pkg("go", t.match(/^module\s+(\S+)/m)?.[1] ?? "", deps);
  }
  if (file === "pom.xml") {
    const deps = [...t.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)].map((x) => ({ name: `${x[1].match(/<groupId>([^<]+)/)?.[1] ?? ""}:${x[1].match(/<artifactId>([^<]+)/)?.[1] ?? ""}`, version: x[1].match(/<version>([^<]+)/)?.[1] ?? "*", dev: /<scope>test/.test(x[1]) }));
    return pkg("maven", t.replace(/<parent>[\s\S]*?<\/parent>|<dependencies>[\s\S]*<\/dependencies>/g, "").match(/<artifactId>([^<]+)/)?.[1] ?? "", deps);
  }
  if (/^build\.gradle/.test(file)) {
    const deps: Dep[] = [];
    for (const x of t.matchAll(/(\w+)\s*\(?\s*['"]([^:'"\s]+):([^:'"\s]+)(?::([^'"\s]+))?['"]/g)) if (/implementation|api|compile|runtime|kapt|ksp/i.test(x[1])) deps.push({ name: `${x[2]}:${x[3]}`, version: x[4] ?? "*", dev: /^test/i.test(x[1]) });
    for (const x of t.matchAll(/project\(\s*['"]:?([^'"]+)['"]\s*\)/g)) deps.push({ name: x[1].split(":").pop()!, version: "local", dev: false });
    return pkg("gradle", "", deps);
  }
  if (file === "Gemfile") return pkg("ruby", "", [...t.matchAll(/^\s*gem\s+['"]([^'"]+)['"](?:\s*,\s*['"]([^'"]+)['"])?/gm)].map((x) => ({ name: x[1], version: x[2] ?? "*", dev: false })));
  if (file === "composer.json") {
    try { const j = JSON.parse(t); return pkg("composer", j.name, [...Object.entries(j.require ?? {}).map(([n, v]) => ({ name: n, version: String(v), dev: false })), ...Object.entries(j["require-dev"] ?? {}).map(([n, v]) => ({ name: n, version: String(v), dev: true }))].filter((d) => d.name !== "php")); } catch { return null; }
  }
  if (file === "pubspec.yaml") {
    const deps: Dep[] = []; let dev: boolean | null = null;
    for (const l of t.split("\n")) {
      if (/^dependencies:/.test(l)) dev = false; else if (/^dev_dependencies:/.test(l)) dev = true; else if (/^\S/.test(l)) dev = null;
      const x = l.match(/^ {2}([\w-]+):\s*(.*)$/); if (dev !== null && x && x[1] !== "flutter") deps.push({ name: x[1], version: x[2].trim() || "*", dev });
    }
    return pkg("dart", t.match(/^name:\s*(\S+)/m)?.[1] ?? "", deps);
  }
  if (/\.(cs|fs)proj$/.test(file)) {
    const deps = [...t.matchAll(/<PackageReference\s+Include="([^"]+)"(?:\s+Version="([^"]+)")?/g)].map((x) => ({ name: x[1], version: x[2] ?? "*", dev: /test|xunit|nunit|moq/i.test(x[1]) }));
    for (const x of t.matchAll(/<ProjectReference\s+Include="([^"]+)"/g)) deps.push({ name: path.basename(x[1].replace(/\\/g, "/")).replace(/\.\w+proj$/, ""), version: "local", dev: false });
    return pkg("nuget", file.replace(/\.\w+proj$/, ""), deps);
  }
  if (file === "mix.exs") return pkg("mix", t.match(/app:\s*:(\w+)/)?.[1] ?? "", [...t.matchAll(/\{:(\w+),\s*(?:"([^"]+)")?/g)].map((x) => ({ name: x[1], version: x[2] ?? "*", dev: false })));
  if (file === "Package.swift") return pkg("swiftpm", t.match(/name:\s*"([^"]+)"/)?.[1] ?? "", [...t.matchAll(/\.package\(\s*(?:name:\s*"[^"]*",\s*)?(?:url|path):\s*"([^"]+)"[^)]*?(?:from:\s*"([^"]+)")?/g)].map((x) => ({ name: path.basename(x[1]).replace(/\.git$/, ""), version: x[2] ?? "*", dev: false })));
  if (file === "vcpkg.json") { try { const j = JSON.parse(t); return pkg("vcpkg", j.name, (j.dependencies ?? []).map((d: string | { name: string }) => ({ name: typeof d === "string" ? d : d.name, version: "*", dev: false }))); } catch { return null; } }
  if (file === "conanfile.txt") return pkg("conan", "", [...(t.split(/\[requires\]/)[1]?.split(/\n\[/)[0] ?? "").matchAll(/^\s*([\w.\-]+)\/([\w.\-]+)/gm)].map((x) => ({ name: x[1], version: x[2], dev: false })));
  if (file === "CMakeLists.txt") return pkg("cmake", t.match(/project\s*\(\s*([\w-]+)/i)?.[1] ?? "", [...t.matchAll(/find_package\s*\(\s*([\w-]+)/gi)].map((x) => ({ name: x[1], version: "*", dev: false })));
  return null;
}

/** Every package/project manifest in the repo (depth <= 5). */
export async function readPackages(abs: string, filePaths: string[]): Promise<Pkg[]> {
  const fileSet = new Set(filePaths);
  const out: Pkg[] = [];
  for (const m of filePaths.filter(isManifest)) {
    const p = await parse(abs, m);
    if (p) { p.entries = p.entries.filter((e) => fileSet.has(e)); out.push(p); }
  }
  return out;
}

/** Mermaid graph of how the repo's own packages depend on each other (monorepos, workspaces). */
export function packageGraphMermaid(pkgs: Pkg[]): string {
  const named = pkgs.filter((p) => p.name && p.ecosystem !== "pip");
  if (named.length < 2) return "";
  const key = (n: string) => n.toLowerCase().replace(/_/g, "-");
  const names = new Set(named.map((p) => key(p.name)));
  const id = (n: string) => "p_" + key(n).replace(/[^\w]/g, "_");
  const lines = ["flowchart TD"];
  for (const p of named.slice(0, 40)) lines.push(`  ${id(p.name)}["${p.name}<br/>${p.dir || "."}"]`);
  let edges = 0;
  for (const p of named) for (const d of p.deps) if (!d.dev && names.has(key(d.name)) && key(d.name) !== key(p.name)) { lines.push(`  ${id(p.name)} --> ${id(d.name)}`); edges++; }
  return lines.join("\n") + (edges ? "" : "\n  %% no dependencies between the repo's own packages");
}

export function internalDeps(p: Pkg, pkgs: Pkg[]): string[] {
  const names = new Set(pkgs.map((x) => x.name.toLowerCase().replace(/_/g, "-")));
  return p.deps.filter((d) => !d.dev && names.has(d.name.toLowerCase().replace(/_/g, "-")) && d.name !== p.name).map((d) => d.name);
}

/** Plain-language purpose of common libraries across ecosystems. */
export const DEP_INFO: Record<string, string> = {
  tokio: "async runtime (runs many tasks concurrently)", "async-std": "async runtime", serde: "serialization (convert structs to/from JSON, TOML...)",
  serde_json: "JSON support for serde", toml: "TOML parsing", clap: "command-line argument parsing", anyhow: "easy error handling for apps",
  thiserror: "custom error types", log: "logging facade", "env_logger": "logging to stderr", tracing: "structured logging/tracing", "tracing-subscriber": "tracing output",
  reqwest: "HTTP client", hyper: "low-level HTTP", axum: "web framework (HTTP server)", "actix-web": "web framework (HTTP server)", rocket: "web framework (HTTP server)",
  warp: "web framework", tonic: "gRPC", sqlx: "async SQL database access", diesel: "SQL ORM", rusqlite: "SQLite database", "sea-orm": "async ORM",
  rand: "random numbers", regex: "regular expressions", chrono: "dates and times", time: "dates and times", uuid: "unique ids", once_cell: "lazy global values",
  "lazy_static": "lazy global values", rayon: "parallel loops on all CPU cores", crossbeam: "concurrency tools", parking_lot: "faster locks", itertools: "iterator helpers",
  bytes: "byte buffers", futures: "async building blocks", "async-trait": "async functions in traits", tempfile: "temporary files in tests", criterion: "benchmarks",
  proptest: "property-based tests", insta: "snapshot tests", pretty_assertions: "readable test diffs", walkdir: "walk directories", glob: "file patterns",
  dirs: "user directories (home, config)", directories: "user directories", notify: "watch files for changes", crossterm: "terminal control (colors, keys)",
  ratatui: "terminal UI", "termcolor": "colored terminal output", colored: "colored terminal output", indicatif: "progress bars", winit: "windows/events for graphics",
  wgpu: "GPU graphics", pixels: "pixel framebuffer", sdl2: "SDL2 graphics/audio/input", minifb: "simple window framebuffer", cpal: "audio output", rodio: "audio playback",
  "tower-lsp": "Language Server Protocol server (editor integration)", "lsp-types": "LSP data types", "wasm-bindgen": "Rust ↔ JavaScript bridge for WebAssembly",
  "web-sys": "browser APIs from WebAssembly", "js-sys": "JavaScript APIs from WebAssembly", cranelift: "code generator (JIT/AOT compiler backend)",
  "cranelift-codegen": "compiler backend: generates machine code", inkwell: "LLVM bindings (compiler backend)", logos: "lexer generator", nom: "parser combinators",
  pest: "parser generator", lalrpop: "parser generator", chumsky: "parser combinators", ariadne: "pretty compiler error messages", "codespan-reporting": "compiler error messages",
  miette: "pretty error reports", libc: "raw OS functions", "windows-sys": "Windows API bindings", windows: "Windows API bindings", sha2: "SHA-256 hashing",
  zip: "zip archives", flate2: "gzip compression", "self_update": "self-update from releases", semver: "version numbers", ureq: "simple HTTP client",

  "github.com/spf13/cobra": "command-line apps (Go)", "github.com/stretchr/testify": "test assertions (Go)", "github.com/joho/godotenv": "loads .env (Go)",
  "github.com/golang-jwt/jwt/v5": "JWT login tokens (Go)", "github.com/lib/pq": "PostgreSQL driver (Go)", "github.com/jackc/pgx/v5": "PostgreSQL driver (Go)",
  "junit:junit": "unit tests (Java)", "org.junit.jupiter:junit-jupiter": "unit tests (Java)", "org.projectlombok:lombok": "less boilerplate code (Java)",
  "com.fasterxml.jackson.core:jackson-databind": "JSON (Java)", "org.postgresql:postgresql": "PostgreSQL driver (Java)", "com.google.code.gson:gson": "JSON (Java)",
  devise: "login/authentication (Rails)", puma: "web server (Ruby)", rspec: "tests (Ruby)", sidekiq: "background jobs (Ruby)", pg: "PostgreSQL driver",
  "guzzlehttp/guzzle": "HTTP client (PHP)", "phpunit/phpunit": "tests (PHP)", "Newtonsoft.Json": "JSON (.NET)", xunit: "tests (.NET)", Serilog: "logging (.NET)",
  provider: "state management (Flutter)", http: "HTTP client", dio: "HTTP client (Dart)", ecto_sql: "SQL database (Elixir)", jason: "JSON (Elixir)",
  memchr: "fast byte search", smallvec: "small arrays without heap allocation", "rustc-hash": "fast hash maps", bytemuck: "safe casting between byte buffers and structs",
  base64: "base64 encoding", hex: "hex encoding", image: "load/save images", png: "PNG images", rustls: "TLS/HTTPS encryption (Rust)", getrandom: "OS random numbers",
  glam: "3D math (vectors, matrices)", naga: "shader translator (GPU)", pollster: "run one async task to completion", eframe: "desktop GUI (egui)", egui: "immediate-mode GUI",
  rfd: "native file open/save dialogs", object: "read/write executable files (ELF, PE, Mach-O)", crc32fast: "CRC32 checksums", "md-5": "MD5 hashing", sha1: "SHA-1 hashing",
  brotli: "Brotli compression", "brotli-decompressor": "Brotli decompression", "zlib-rs": "zlib compression", jiff: "dates and times", symphonia: "audio decoding",
  gltf: "3D model files (glTF)", "unicode-normalization": "Unicode text normalization", "lsp-server": "Language Server Protocol plumbing", "vscode-languageclient": "VS Code language client",
  "@vscode/vsce": "packages VS Code extensions", skrifa: "font reading", "zune-jpeg": "JPEG decoding",
  fmt: "text formatting (C++)", spdlog: "logging (C++)", gtest: "tests (C++)", GTest: "tests (C++)", nlohmann_json: "JSON (C++)", OpenSSL: "encryption/TLS", ZLIB: "compression",
};
