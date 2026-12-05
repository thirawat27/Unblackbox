// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
//
// Language-agnostic code facts: one table + generic patterns that work for any
// programming language (definitions, imports, entry points), instead of
// per-language special cases.
import path from "node:path";

/** extension -> language name. Anything listed here counts as code. */
export const LANGUAGES: Record<string, string> = {
  ".ts": "TypeScript", ".tsx": "TypeScript", ".mts": "TypeScript", ".cts": "TypeScript", ".js": "JavaScript", ".jsx": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript",
  ".vue": "Vue", ".svelte": "Svelte", ".astro": "Astro", ".py": "Python", ".pyw": "Python", ".ipynb": "Jupyter", ".go": "Go", ".rs": "Rust",
  ".java": "Java", ".kt": "Kotlin", ".kts": "Kotlin", ".scala": "Scala", ".groovy": "Groovy", ".clj": "Clojure", ".cljs": "Clojure",
  ".rb": "Ruby", ".php": "PHP", ".cs": "C#", ".fs": "F#", ".vb": "Visual Basic", ".swift": "Swift", ".m": "Objective-C", ".mm": "Objective-C",
  ".dart": "Dart", ".c": "C", ".h": "C/C++ header", ".cpp": "C++", ".cc": "C++", ".cxx": "C++", ".hpp": "C++ header", ".hh": "C++ header", ".hxx": "C++ header",
  ".zig": "Zig", ".nim": "Nim", ".d": "D", ".v": "V/Verilog", ".sv": "SystemVerilog", ".vhd": "VHDL", ".lua": "Lua", ".pl": "Perl", ".pm": "Perl",
  ".r": "R", ".jl": "Julia", ".ex": "Elixir", ".exs": "Elixir", ".erl": "Erlang", ".hs": "Haskell", ".ml": "OCaml", ".elm": "Elm", ".cr": "Crystal",
  ".sh": "Shell", ".bash": "Shell", ".zsh": "Shell", ".ps1": "PowerShell", ".psm1": "PowerShell", ".bat": "Batch", ".cmd": "Batch",
  ".bas": "BASIC", ".bi": "BASIC", ".bm": "BASIC", ".pas": "Pascal", ".pp": "Pascal", ".f90": "Fortran", ".f": "Fortran", ".cob": "COBOL", ".cbl": "COBOL",
  ".adb": "Ada", ".ads": "Ada", ".asm": "Assembly", ".s": "Assembly", ".sol": "Solidity", ".gd": "GDScript", ".sql": "SQL", ".prisma": "Prisma",
};
export const CODE_EXT = new Set(Object.keys(LANGUAGES));
export const JS_EXT = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro"];
/** Languages whose keywords are case-insensitive. */
const CASE_INSENSITIVE = new Set([".bas", ".bi", ".bm", ".vb", ".pas", ".pp", ".sql", ".f90", ".f", ".cob", ".cbl", ".adb", ".ads", ".bat", ".cmd", ".ps1", ".psm1"]);
/** Languages where functions are written "type name(args) {" without a keyword. */
const C_STYLE = /\.(c|h|cc|cpp|cxx|hpp|hh|hxx|java|cs|m|mm|dart|d|groovy|scala|sol)$/;

export const languageOf = (ext: string) => LANGUAGES[ext.toLowerCase()] ?? ext;

const MODIFIERS = String.raw`(?:(?:export|default|public|private|protected|internal|static|final|abstract|sealed|open|override|virtual|async|unsafe|const|extern(?:\s+"C")?|inline|pub(?:\([^)]*\))?|declare|partial|data|inner|suspend|local|global|friend|mutating|@\w+(?:\([^)]*\))?)\s+)*`;
const KEYWORDS = "function|func|fun|fn|def|defp|defmodule|defn|sub|proc|procedure|method|macro_rules!|class|struct|enum|interface|trait|type|typedef|module|mod|namespace|record|object|protocol|extension|impl|union|actor|contract|library";
const KIND: Record<string, string> = {
  function: "function", func: "function", fun: "function", fn: "function", def: "function", defp: "function", defn: "function", sub: "function", proc: "function", procedure: "function", method: "function",
  class: "class", struct: "class", record: "class", object: "class", actor: "class", contract: "class",
  enum: "type", interface: "type", trait: "type", type: "type", typedef: "type", union: "type", protocol: "type",
  module: "module", mod: "module", namespace: "module", defmodule: "module", library: "module", impl: "impl", extension: "impl", "macro_rules!": "macro",
};
const NOT_NAMES = new Set(["if", "for", "while", "switch", "return", "catch", "sizeof", "else", "new", "delete", "do", "case", "throw", "using", "typeof", "when", "until", "elif"]);

export interface Definition { kind: string; name: string; index: number; exported: boolean }

/** Functions, classes, types, modules... for any language. */
export function findDefinitions(text: string, ext: string): Definition[] {
  ext = ext.toLowerCase();
  const flags = CASE_INSENSITIVE.has(ext) ? "gmi" : "gm";
  const out: Definition[] = [];
  const seen = new Set<number>();
  const kw = new RegExp(String.raw`^([ \t]*)(${MODIFIERS})(${KEYWORDS})\b[ \t]*(?:<[^>\n]*>[ \t]*)?(?:\([^)\n]*\)[ \t]*)?\*?[ \t]*([A-Za-z_$][\w$.!?]*)`, flags);
  for (const m of text.matchAll(kw)) {
    const k = m[3].toLowerCase();
    if (m[4] === "$" || NOT_NAMES.has(m[4].toLowerCase()) || (/\bdeclare\b/i.test(m[2]) && CASE_INSENSITIVE.has(ext))) continue;
    const kind = KIND[k] === "function" && m[1].length > 0 ? "method" : KIND[k] ?? k;
    out.push({ kind, name: m[4], index: m.index!, exported: /export|pub|public/.test(m[2]) });
    seen.add(lineStart(text, m.index!));
  }
  if (JS_EXT.includes(ext)) {
    for (const m of text.matchAll(/^([ \t]*)(export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>/gm)) out.push({ kind: "function", name: m[3], index: m.index!, exported: !!m[2] });
  }
  if (C_STYLE.test(ext)) {
    const re = /^([ \t]*)((?:[\w:<>,\[\]*&~]+[ \t]+)+)[*&]*(~?[A-Za-z_]\w*(?:::~?\w+)?)[ \t]*\([^;{}()]*(?:\([^)]*\)[^;{}()]*)*\)[ \t]*(?:const|noexcept|override|throws[\w ,.]+)?[ \t]*(?:\{.*|=>.*)?$/gm;
    for (const m of text.matchAll(re)) {
      if (seen.has(lineStart(text, m.index!))) continue;
      const words = m[2].trim().split(/\s+/);
      if (NOT_NAMES.has(m[3]) || words.some((w) => NOT_NAMES.has(w) || w === "=" )) continue;
      out.push({ kind: m[1].length > 0 ? "method" : "function", name: m[3], index: m.index!, exported: /public|export/.test(m[2]) });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

function lineStart(text: string, i: number) { return text.lastIndexOf("\n", i) + 1; }

/** Import / include / use specifiers for any language (raw, unresolved). */
export function importSpecs(text: string): string[] {
  const out: string[] = [];
  const quoted = /(?:\bimport\s+(?:[^'"\n;]*?\s+from\s+)?|\bexport\s+[^'"\n;]*?\s+from\s+|\brequire(?:_relative|_once)?\s*\(?\s*|\binclude(?:_once)?\s*\(?\s*|#\s*include\s*|@import\s*\(?\s*|\bload\s*\(?\s*|^\s*source\s+|\$INCLUDE\s*:?\s*|\bimport\(\s*|\bdofile\s*\(?\s*|\buse\s+)['"<]([^'"<>\n]+)['">]/gim;
  for (const m of text.matchAll(quoted)) out.push(m[1]);
  for (const m of text.matchAll(/\bimport\s*\(([^)]*)\)/g)) for (const q of m[1].matchAll(/"([^"]+)"/g)) out.push(q[1]); // Go import blocks
  const bare = /^[ \t]*(?:pub(?:\([^)]*\))?\s+)?(?:import|use|from|using|mod|open|extern\s+crate|alias|require)\s+(?:static\s+|type\s+)?(\.*[A-Za-z_][\w.:\\/]*|\.+)/gm;
  for (const m of text.matchAll(bare)) out.push(m[1].replace(/(::|\.)\*$|::$|;$/, ""));
  return [...new Set(out)];
}

export interface PackageRoot { name: string; dir: string; entries: string[] }

/**
 * Resolves an import specifier to a project file, for any language: relative paths,
 * module paths (a.b.c, a::b::c, A\B\C), Rust-like `mod x` / crate::/self::/super::,
 * Go-like package directories, and imports of other packages in the same repo.
 */
export function makeResolver(paths: string[], packages: PackageRoot[] = []) {
  const lower = new Map<string, string>();
  for (const p of paths) if (!lower.has(p.toLowerCase())) lower.set(p.toLowerCase(), p);
  const dirFiles = new Map<string, string[]>();
  for (const p of paths) { const d = path.posix.dirname(p); (dirFiles.get(d) ?? dirFiles.set(d, []).get(d)!).push(p); }
  const pkgs = packages.map((p) => ({ ...p, key: p.name.toLowerCase().replace(/-/g, "_") })).sort((a, b) => b.key.length - a.key.length);
  const ROOTS = ["", "src", "lib", "app", "source", "include", "src/main/java", "src/main/kotlin", "src/main/scala", "Sources", "pkg", "internal"];
  const find = (p: string) => lower.get(path.posix.normalize(p).replace(/^\.\//, "").replace(/^\/+/, "").toLowerCase());

  return (from: string, raw: string): string | null => {
    const ext = path.posix.extname(from).toLowerCase();
    const dir = path.posix.dirname(from) === "." ? "" : path.posix.dirname(from);
    const base = path.posix.basename(from, path.posix.extname(from));
    const modDir = ["mod", "lib", "main", "index", "__init__"].includes(base) ? dir : path.posix.join(dir, base);
    const srcRoot = from.match(/^(.*?\bsrc)\//)?.[1] ?? "";
    const exts = [ext, ...(/\.(c|h|cc|cpp|cxx|hpp|hh)$/.test(ext) ? [".h", ".hpp", ".c", ".cpp"] : []), ...(ext === ".bas" ? [".bi", ".bm", ".bas"] : [])];
    const tryAt = (p: string): string | null => {
      if (!p || p === ".") return null;
      for (const c of [p, ...exts.map((e) => p + e), ...exts.flatMap((e) => [`${p}/mod${e}`, `${p}/index${e}`, `${p}/__init__${e}`, `${p}/lib${e}`])]) { const hit = find(c); if (hit && hit !== from) return hit; }
      const files = dirFiles.get(path.posix.normalize(p))?.filter((f) => path.posix.extname(f) === ext && !/_test\./.test(f));
      return files?.length ? files[0] : null; // a package = a directory (Go, Java packages...)
    };
    let spec = raw.trim().replace(/::\{.*$/, "").replace(/\{.*$/, "").replace(/;$/, "");
    if (!spec) return null;
    // other packages of this repo (workspaces, crates, Go modules, ...)
    const norm = spec.replace(/-/g, "_").toLowerCase();
    for (const p of pkgs) {
      if (norm === p.key || norm.startsWith(p.key + "/") || norm.startsWith(p.key + "::") || norm.startsWith(p.key + ".")) {
        const rest = spec.slice(p.name.length).replace(/^(::|\/|\.)/, "").split(/::|\./).join("/");
        if (!rest) { const e = p.entries.find((x) => x !== from); if (e) return e; }
        for (const r of [path.posix.join(p.dir, rest), path.posix.join(p.dir, "src", rest)]) { const hit = tryAt(r); if (hit) return hit; }
      }
    }
    // path-like: ./x, ../x, a/b/c.h, "x.bi"
    if (/^\.{1,2}\/|\//.test(spec) || /\.\w{1,5}$/.test(spec) && !/::/.test(spec)) {
      for (const b of [dir, "", ...ROOTS]) { const hit = tryAt(path.posix.join(b, spec)); if (hit) return hit; }
    }
    // module paths: a.b.c | a::b::c | A\B\C
    let parts = spec.split(/::|\\|\.|\//).filter(Boolean);
    const ancestors: string[] = []; for (let d = dir; d && d !== "."; d = path.posix.dirname(d)) ancestors.push(d);
    let bases = [modDir, dir, srcRoot, ...ROOTS, ...ancestors, ...ancestors.flatMap((d) => ["src/main/java", "src/main/kotlin", "src"].map((r) => `${d}/${r}`))];
    if (/^\.+/.test(spec)) { // Python-style relative
      let d = dir; for (let i = 1; i < (spec.match(/^\.+/)![0].length); i++) d = path.posix.dirname(d);
      bases = [d];
    } else if (parts[0] === "crate") { parts = parts.slice(1); bases = [srcRoot]; }
    else if (parts[0] === "self") { parts = parts.slice(1); bases = [modDir]; }
    else if (parts[0] === "super") { let d = modDir; while (parts[0] === "super") { d = path.posix.dirname(d); parts = parts.slice(1); } bases = [d]; }
    for (let n = parts.length; n >= 1; n--) {
      const rel = parts.slice(0, n).join("/");
      for (const b of bases) { const hit = tryAt(path.posix.join(b, rel)); if (hit) return hit; }
    }
    return null;
  };
}

/** Files whose content shows a program starts here (any language). */
export const MAIN_MARKERS = /\bfn\s+main\s*\(|\bfunc\s+main\s*\(\s*\)|^\s*(?:int|void)\s+main\s*\(|static\s+(?:async\s+)?(?:void|int|Task(?:<int>)?)\s+Main\s*\(|public\s+static\s+void\s+main\s*\(|if\s+__name__\s*==\s*['"]__main__['"]|^\s*@main\b|^\s*fun\s+main\s*\(|^\s*\[STAThread\]|^\s*app\.listen\(|^\s*(?:createServer|serve)\(|^\s*main\s*=\s*do\b/m;
export const ENTRY_NAMES = ["main", "index", "app", "server", "manage", "wsgi", "asgi", "cli", "__main__", "program", "page", "layout", "route", "application", "startup"];
export const ENTRY_PATHS = /(^|\/)src\/bin\/[^/]+$|(^|\/)cmd\/[^/]+\/main\.\w+$|(^|\/)bin\/[^/]+$/;
