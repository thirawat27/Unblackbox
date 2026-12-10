// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// follow_action: follows one thing a person does (a click, a request) through the code, in the order it runs,
// so nobody has to open ten files to find out what happens. Text-based, so it can miss dynamic calls.
import path from "node:path";
import type { Route } from "./explore.js";
import { actionFlowchart, symbolLines, type Language } from "./flowchart.js";
import { findDefinitions } from "./languages.js";
import { JS_EXT } from "./scan.js";
import { isScreenFile, mapSystems, pageCall, systemKeyNamed, systemNamed, tablesUsed, wordsOf, type SystemMap } from "./systems.js";

type Kind = "click" | "arrives" | "guard" | "calls" | "reads data" | "saves data" | "outside service" | "can stop here" | "answers";
/** system: where the work happens; from: the system whose code asked for it, when that is another one. */
export interface Step { n: number; kind: Kind; system: string; from?: string; what: string; file: string; line: number; code: string; guess?: true }

const MAX_STEPS = 40;
const MAX_DEPTH = 4;
const lineAt = (text: string, i: number) => text.slice(0, i).split("\n").length;
const codeAt = (text: string, line: number) => (text.split("\n")[line - 1] ?? "").trim().slice(0, 160);

/** Index just after the bracket that closes the one at `open`, ignoring brackets inside strings and comments. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === "/" && text[i + 1] === "/") { const e = text.indexOf("\n", i); if (e < 0) return text.length; i = e; continue; }
    if (c === "/" && text[i + 1] === "*") { const e = text.indexOf("*/", i); if (e < 0) return text.length; i = e + 1; continue; }
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && (c === "`" || text[j] !== "\n")) j += text[j] === "\\" ? 2 : 1;
      if (text[j] === c) i = j; // an unclosed quote is an apostrophe or a Rust lifetime: ignore it
      continue;
    }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c) && --depth === 0) return i + 1;
  }
  return text.length;
}

interface Span { start: number; end: number }

/** The whole function that starts at `start`: matched brackets, or indentation for Python and Ruby. */
function bodyFrom(text: string, start: number, ext: string): Span {
  if (ext === ".py" || ext === ".rb") {
    const lineStart = text.lastIndexOf("\n", start) + 1;
    const indent = text.slice(lineStart).match(/^[ \t]*/)![0].length;
    let end = text.indexOf("\n", text.indexOf(":", start) < 0 || ext === ".rb" ? start : closingParen(text, start));
    if (end < 0) return { start, end: text.length };
    while (end >= 0 && end < text.length) {
      const next = text.indexOf("\n", end + 1);
      const line = text.slice(end + 1, next < 0 ? undefined : next);
      if (line.trim() && line.match(/^[ \t]*/)![0].length <= indent) break;
      if (next < 0) return { start, end: text.length };
      end = next;
    }
    return { start, end };
  }
  // skip the parameter list first, so "{ id }" in the parameters is not taken for the body
  const paren = text.indexOf("(", start); const firstBrace = text.indexOf("{", start);
  const from = paren >= 0 && (firstBrace < 0 || paren < firstBrace) ? closing(text, paren) : start;
  const brace = text.indexOf("{", from);
  const lineEnd = text.indexOf("\n", from);
  if (brace < 0 || (lineEnd >= 0 && brace > lineEnd + 80)) return { start, end: lineEnd < 0 ? text.length : lineEnd };
  return { start, end: closing(text, brace) };
}
function closingParen(text: string, start: number) { const p = text.indexOf("(", start); return p < 0 ? start : closing(text, p); }

/** Names every language and library uses: one definition with that name proves nothing. */
const COMMON = new Set("get set run all add put post patch delete remove create update find save load init start stop open close read write send json status next map filter push pop then on emit log info warn error parse format render test exec query connect handle call apply bind toString valueOf main print append insert select count len min max key value values keys entries has clear reset check build use listen prepare transaction".split(" "));
interface Def { name: string; file: string; index: number }
const NOT_CALLS = new Set(["if", "for", "while", "switch", "catch", "return", "function", "constructor", "super", "require", "import", "await", "typeof", "new"]);

function definitionsOf(map: SystemMap): Map<string, Def[]> {
  const out = new Map<string, Def[]>();
  const add = (d: Def) => { const l = out.get(d.name) ?? []; if (!l.some((x) => x.file === d.file)) l.push(d); out.set(d.name, l); };
  for (const [file, text] of map.texts) {
    const ext = path.posix.extname(file).toLowerCase();
    for (const d of findDefinitions(text, ext)) if (["function", "method"].includes(d.kind)) add({ name: d.name, file, index: d.index });
    if (JS_EXT.includes(ext)) {
      for (const m of text.matchAll(/^[ \t]*(?:module\.)?exports\.(\w+)\s*=\s*(?:async\s*)?(?:function|\(|\w+\s*=>)/gm)) add({ name: m[1], file, index: m.index! });
      for (const m of text.matchAll(/^[ \t]+(?:(?:static|async|public|private|protected)\s+)*(\w+)\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*(?::[^{;\n]+)?\{\s*$/gm)) if (!NOT_CALLS.has(m[1])) add({ name: m[1], file, index: m.index! });
    }
  }
  return out;
}

const EVENTS: Array<{ re: RegExp; kind: Kind; what: (m: RegExpMatchArray) => string }> = [
  { re: /\b(stripe|paypal|omise|openai|anthropic|resend|twilio|sendgrid|s3|firebase)\b[\w.]*\.(\w+)\(/gi, kind: "outside service", what: (m) => `asks ${m[1]} (another company's service): ${m[2]}` },
  { re: /\b(?:fetch|axios(?:\.\w+)?|requests\.\w+|http\.(?:Get|Post))\(\s*[`'"]https?:\/\/([^/`'"]+)/g, kind: "outside service", what: (m) => `asks another website: ${m[1]}` },
  { re: /\.sendMail\(/g, kind: "outside service", what: () => "sends an email" },
  { re: /\bstatus\(\s*([45]\d\d)\s*\)(?:[^;\n]*?['"`]([^'"`\n]+)['"`][^;\n]*)?/g, kind: "can stop here", what: (m) => `stops with error ${m[1]}${said(m[0])}` },
  { re: /\b(?:HTTPException|abort|http\.Error|NextResponse\.json|Response)\([^;\n]*?\b([45]\d\d)\b[^;\n]*/g, kind: "can stop here", what: (m) => `stops with error ${m[1]}${said(m[0])}` },
  { re: /\b(?:throw\s+new\s+\w+|raise\s+(?!HTTPException)\w+)\([^;\n]*/g, kind: "can stop here", what: (m) => `stops with an error${said(m[0])}` },
  { re: /\bres\.(?:json|send|render|redirect)\(|\bNextResponse\.json\((?![^;\n]*\b[45]\d\d\b)/g, kind: "answers", what: () => "sends the answer back" },
];
/** The message a person would see: the last text in the statement, since earlier ones are usually names. */
function said(code: string) {
  const t = [...code.matchAll(/(['"`])((?:(?!\1)[^\n])+)\1/g)].map((m) => m[2]).filter((s) => /[\s\p{Lu}]/u.test(s)).pop();
  return t ? `: "${t}"` : "";
}

function pickRoute(map: SystemMap, action: string): Route | undefined {
  const want = action.trim().toLowerCase();
  const m = want.match(/^(get|post|put|patch|delete|any|all)\s+(\S+)$/);
  const same = (a: string, b: string) => a.replace(/\/$/, "").toLowerCase() === b.replace(/\/$/, "");
  if (m) return map.routes.find((r) => r.method.toLowerCase() === m[1] && same(r.path, m[2]));
  if (want.startsWith("/")) return map.routes.find((r) => same(r.path, want));
  // loose words ("place an order", "login"): the action whose address or file shares the most words, changes before reads
  const words = new Set(wordsOf(want));
  const score = (r: Route) => wordsOf(r.path).filter((w) => words.has(w)).length * 2 + (wordsOf(path.posix.basename(r.file)).some((w) => words.has(w)) ? 1 : 0);
  return map.routes.filter((r) => score(r) > 0).sort((a, b) => score(b) - score(a) || Number(a.method === "GET") - Number(b.method === "GET"))[0];
}

/** Actions worth following, the ones that change something first. */
export function suggestActions(map: SystemMap, max = 8): string[] {
  const value = (r: Route) => (r.method === "GET" ? 0 : 2) + (/order|checkout|pay|book/i.test(r.path) ? 2 : /login|signin/i.test(r.path) ? 1 : 0);
  return [...new Set([...map.routes].sort((a, b) => value(b) - value(a)).map((r) => `${r.method} ${r.path}`))].slice(0, max);
}

export async function followAction(root: string, action?: string, language: Language = "en") {
  const map = await mapSystems(root);
  const actions = suggestActions(map, 12);
  if (!action?.trim()) return { actions, hint: "Offer 2 or 3 of these as things a person does ('a customer places an order'), then call again with the one they pick." };

  const defs = definitionsOf(map);
  const route = pickRoute(map, action);
  const named = route ? undefined : defs.get(action.trim().replace(/\(\)$/, ""))?.[0];
  if (!route && !named) throw new Error(`Nothing in this project matches "${action}".${actions.length ? ` Actions found: ${actions.join(", ")}` : " No web actions were found; pass the name of a function instead."}`);

  const names = new Map([...map.systems, ...map.support].map((s) => [s.key, s.name]));
  // In an app written as one big file, the file says little: the action's own address names the system.
  const sysOf = (file: string) => (file === route?.file ? names.get(map.systemOfRoute(route)) : undefined) ?? names.get(map.systemOfFile.get(file) ?? "") ?? systemNamed(file) ?? "Start-up and shared pieces";
  const steps: Step[] = [];
  // Where following the text was not certain: said out loud, so the reader of this result knows exactly which lines to open.
  const notFollowed: string[] = [];
  const unsure = (text: string) => { if (notFollowed.length < 8 && !notFollowed.includes(text)) notFollowed.push(text); };
  let cut = false;
  const push = (kind: Kind, system: string, what: string, file: string, line: number, from?: string, guess = false) => {
    if (steps.length >= MAX_STEPS) { cut = true; return; }
    if (steps.some((s) => s.file === file && s.line === line && s.kind === kind && s.what === what)) return;
    steps.push({ n: steps.length + 1, kind, system, from: from === system ? undefined : from, what, file, line, code: codeAt(map.texts.get(file)!, line), ...(guess && { guess: true as const }) });
  };
  const visited = new Set<string>();
  /** A name means the definition in this file, then in a file it imports; other languages may share a package without importing. */
  const resolve = (name: string, from: string): Def | undefined => {
    const list = defs.get(name); if (!list) return undefined;
    const ext = path.posix.extname(from);
    return list.find((d) => d.file === from) ?? list.find((d) => map.graph.get(from)?.has(d.file))
      ?? (!JS_EXT.includes(ext) && ext !== ".py" && list.length === 1 && path.posix.extname(list[0].file) === ext ? list[0] : undefined);
  };
  const enter = (d: Def, depth: number) => {
    const key = `${d.file}#${d.name}`; if (visited.has(key)) return; visited.add(key);
    const text = map.texts.get(d.file)!;
    const start = d.index + text.slice(d.index).match(/^\s*/)![0].length;
    walkSpan(d.file, bodyFrom(text, start, path.posix.extname(d.file)), depth, d.name);
  };
  const walkSpan = (file: string, span: Span, depth: number, self?: string) => {
    const text = map.texts.get(file)!;
    // same length as the code, so positions still match
    const code = text.slice(span.start, span.end).replace(/(?<!:)\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
    const raw = text.slice(span.start, span.end);
    const events: Array<{ at: number; run: () => void }> = [];
    const lineOf = (i: number) => lineAt(text, span.start + i);
    for (const t of tablesUsed(code)) events.push({ at: t.index, run: () => push(t.writes ? "saves data" : "reads data", names.get(systemKeyNamed(t.table) ?? "") ?? systemNamed(t.table) ?? sysOf(file), `${t.writes ? "changes" : "looks up"} the ${t.table} data`, file, lineOf(t.index), sysOf(file)) });
    for (const e of EVENTS) for (const m of raw.matchAll(e.re)) {
      // whatever is written inside the answer's brackets runs before the answer leaves
      const at = e.kind === "answers" ? closing(raw, m.index! + m[0].lastIndexOf("(")) : m.index!;
      events.push({ at, run: () => push(e.kind, sysOf(file), e.what(m), file, lineOf(m.index!)) });
    }
    // "order.created" is announced here and handled wherever someone listens for it
    for (const m of code.matchAll(/\.(?:emit|publish|dispatch|trigger)\(\s*['"`]([\w.:/-]+)['"`]/g)) events.push({ at: m.index!, run: () => {
      const id = `event#${m[1]}`; if (visited.has(id)) return; visited.add(id);
      const heard = [...map.texts].flatMap(([f, t]) => [...t.matchAll(/(?:\.(?:on|once|subscribe|addListener)|@OnEvent)\(\s*['"`]([\w.:/-]+)['"`]/g)].filter((x) => x[1] === m[1]).map((x) => ({ f, t, at: x.index! })));
      if (!heard.length) { unsure(`${file}:${lineOf(m.index!)} announces "${m[1]}", but nothing here listens for it`); return; }
      for (const h of heard) {
        push("calls", sysOf(h.f), `reacts to "${m[1]}"`, h.f, lineAt(h.t, h.at), sysOf(file));
        const open = h.t.indexOf("(", h.at); const end = closing(h.t, open); const args = h.t.slice(open, end);
        const ref = args.match(/,\s*(?:[\w]+\.)*(\w+)\s*\)$/)?.[1]; const d = ref && resolve(ref, h.f);
        if (h.t[h.at] === "@") { const next = [...defs.values()].flat().filter((x) => x.file === h.f && x.index >= h.at).sort((a, b) => a.index - b.index)[0]; if (next) enter(next, depth + 1); }
        else if (d) enter(d, depth + 1); else walkSpan(h.f, { start: open, end }, depth + 1);
      }
    } });
    for (const m of code.matchAll(/\b(\w+)\[\s*([a-z_]\w*(?:\.\w+)*)\s*\]\s*\(/g)) events.push({ at: m.index!, run: () => unsure(`${file}:${lineOf(m.index!)} picks what to run while the app is running (${m[1]}[${m[2]}])`) });
    for (const m of code.matchAll(/(?<!function\s)(?<!def\s)(?<!func\s)(?<!fn\s)\b([A-Za-z_]\w*)\s*\(/g)) {
      if (m[1] === self || NOT_CALLS.has(m[1])) continue;
      let d = resolve(m[1], file); let guess = false;
      if (!d) {
        // handed over without an import (a service passed in): certain enough only when one place in the project has that name
        const same = (defs.get(m[1]) ?? []).filter((x) => JS_EXT.includes(path.posix.extname(x.file)) === JS_EXT.includes(path.posix.extname(file)));
        if (!same.length || m[1].length < 4 || COMMON.has(m[1])) continue;
        if (same.length > 1) { events.push({ at: m.index!, run: () => unsure(`${file}:${lineOf(m.index!)} runs ${m[1]}, which exists in ${same.slice(0, 3).map((x) => x.file).join(" and ")}`) }); continue; }
        d = same[0]; guess = true;
      }
      const to = d;
      if (visited.has(`${to.file}#${to.name}`)) continue;
      if (depth >= MAX_DEPTH) { events.push({ at: m.index!, run: () => unsure(`${to.file}:${defLine(to)} ${to.name} goes deeper than was followed`) }); continue; }
      events.push({ at: m.index!, run: () => { push("calls", sysOf(to.file), `runs ${to.name}`, to.file, defLine(to), sysOf(file), guess); enter(to, depth + 1); } });
    }
    events.sort((a, b) => a.at - b.at).forEach((e) => e.run());
  };
  const defLine = (d: Def) => { const t = map.texts.get(d.file)!; return lineAt(t, d.index + t.slice(d.index).match(/^\s*/)![0].length); };

  if (route) {
    for (const [file, text] of map.texts) {
      if (file === route.file || !isScreenFile(file)) continue;
      const at = pageCall(text, route);
      if (at >= 0) push("click", sysOf(file), `the page sends ${route.method} ${route.path}`, file, lineAt(text, at));
    }
    const text = map.texts.get(route.file)!;
    const home = sysOf(route.file);
    for (const g of route.guards) {
      const d = defs.get(g)?.[0]; if (!d) continue;
      push("guard", sysOf(d.file), `checks first: ${g}`, d.file, defLine(d), steps[0]?.kind === "click" ? steps[0].system : undefined); enter(d, 2);
    }
    // checks named on the route run before its own code
    push("arrives", home, `the server receives ${route.method} ${route.path}`, route.file, route.line, steps[0]?.system);
    const at = text.split("\n").slice(0, route.line - 1).join("\n").length + (route.line > 1 ? 1 : 0);
    const open = text.indexOf("(", at); const call: Span = { start: open, end: open < 0 ? at : closing(text, open) };
    const inner = open < 0 ? "" : text.slice(call.start, call.end);
    const attribute = /^\s*[@[#]/.test(text.slice(at)) || /^next/.test(route.framework);
    const ref = inner.match(/,\s*(?:\w+\()?([\w.]+)\)*\s*\)$/)?.[1]?.split(".").pop();
    const target = attribute ? undefined : ref && (resolve(ref, route.file) ?? defs.get(ref)?.[0]);
    if (attribute) {
      const next = [...defs.values()].flat().filter((d) => d.file === route.file && d.index >= at - 1).sort((a, b) => a.index - b.index)[0];
      if (next) enter(next, 0);
    } else if (target) { push("calls", sysOf(target.file), `runs ${target.name}`, target.file, defLine(target), home); enter(target, 0); }
    else if (open >= 0) walkSpan(route.file, call, 0);
    // Express: whatever fails unexpectedly ends in one shared error handler, with one message for everything
    if (route.framework === "express-like") for (const [file, code] of map.texts) {
      const handler = code.match(/\(\s*(?:err|error)\w*\s*,\s*\w+\s*,\s*\w+\s*,\s*\w+\s*\)\s*=>\s*\{|function\s*\w*\(\s*(?:err|error)\w*\s*,\s*\w+\s*,\s*\w+\s*,\s*\w+\s*\)\s*\{/);
      const reply = handler && code.slice(handler.index!, closing(code, handler.index! + handler[0].length - 1)).match(/\bstatus\(\s*(5\d\d)\s*\)[^;\n]*/);
      if (!reply) continue;
      push("can stop here", home, `stops with error ${reply[1]} if anything unexpected fails${said(reply[0])}`, file, lineAt(code, handler.index! + code.slice(handler.index!).indexOf(reply[0])));
      break;
    }
  } else {
    push("calls", sysOf(named!.file), `runs ${named!.name}`, named!.file, defLine(named!)); enter(named!, 0);
  }

  const flowchart = actionFlowchart(steps, map, language);
  const gaps = [...steps.filter((s) => s.guess).map((s) => `${s.file}:${s.line} step ${s.n} was matched by name only`), ...notFollowed, ...(cut ? [`more than ${MAX_STEPS} steps: the rest is not listed`] : []),
    ...(steps.some((s) => ["reads data", "saves data", "outside service", "answers"].includes(s.kind)) ? [] : ["no saved data, outside service or answer was found: the real work may be somewhere this did not reach"])];
  const firstSave = steps.find((s) => s.kind === "saves data");
  const laterOutside = firstSave && steps.find((s) => s.n > firstSave.n && s.kind === "outside service");
  return {
    action: route ? `${route.method} ${route.path}` : named!.name,
    systems: [...new Set(steps.map((s) => s.system))], steps,
    sure: gaps.length ? "check these lines before telling the story" : "every step was found in the code", ...(gaps.length && { check: gaps }),
    whatCanGoWrong: steps.filter((s) => s.kind === "can stop here").map((s) => ({ system: s.system, what: s.what, where: `${s.file}:${s.line}` })),
    watchOut: laterOutside ? `Data is saved (${firstSave.file}:${firstSave.line}) before ${laterOutside.system} asks an outside service (${laterOutside.file}:${laterOutside.line}). If that service fails, check whether the saved data is undone or left behind.` : undefined,
    flowchart, symbols: symbolLines(flowchart, language),
    hint: "Tell this as a story between systems in plain words, 4 to 7 steps; files are addresses, not the story. Show `flowchart` as it is (pass language \"th\" for Thai labels); reword a box only to make it plainer, and put `symbols` right under it so the shapes explain themselves. Steps were found by matching text: open the lines you build the explanation on, starting with `check` when it is there, and tell the user plainly about a gap you could not close.",
  };
}
