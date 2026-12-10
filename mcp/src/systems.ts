// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// Sees a codebase the way its owner does: as systems (members, orders, payments), not as a list of files.
// Names are first guessed from several clues (file names, web addresses, saved data, what the code does) and say how sure
// they are. Once someone has read the code, save_systems keeps the right answer and every later look starts from it.
import { promises as fs } from "node:fs";
import path from "node:path";
import { findRoutes, type Route } from "./explore.js";
import { ownFiles } from "./git.js";
import { findDefinitions } from "./languages.js";
import { buildImportGraph, CODE_EXT, findEntryPoints, JS_EXT, readText, walk, type FileInfo } from "./scan.js";
import { backupIfBroken, writeAtomic } from "./store.js";

/** web: only an app with pages or web addresses has it; in a game or a tool, "order" and "role" mean something else. */
interface Known { key: string; name: string; does: string; words: string[]; support?: boolean; web?: boolean; th: [name: string, does: string] }

/** Systems most apps have, in the order a customer meets them. */
const KNOWN: Known[] = [
  { key: "screens", name: "Screens", does: "what people see and click", th: ["หน้าจอ", "สิ่งที่คนเห็นและกดใช้งาน"], words: ["screen", "frontend", "layout", "widget"] },
  { key: "members", web: true, name: "Members", does: "sign up, log in, and check who is allowed to do what", th: ["สมาชิก", "สมัคร เข้าสู่ระบบ และตรวจว่าใครทำอะไรได้บ้าง"], words: ["auth", "login", "signin", "signup", "register", "session", "user", "account", "profile", "member", "jwt", "oauth", "passport", "password", "permission", "role"] },
  { key: "products", web: true, name: "Products", does: "the things on offer, with their prices and stock", th: ["สินค้า", "ของที่มีให้เลือก พร้อมราคาและจำนวนคงเหลือ"], words: ["product", "catalog", "catalogue", "inventory", "stock"] },
  { key: "bookings", web: true, name: "Bookings", does: "reserve a time or a place", th: ["การจอง", "จองเวลาหรือสถานที่"], words: ["booking", "reservation", "appointment", "schedule", "calendar"] },
  { key: "orders", web: true, name: "Orders", does: "the cart and the purchases people make", th: ["คำสั่งซื้อ", "ตะกร้าและรายการที่คนสั่งซื้อ"], words: ["order", "cart", "basket"] },
  { key: "payments", name: "Payments", does: "take money and confirm it arrived", th: ["การชำระเงิน", "รับเงินและยืนยันว่าเงินเข้าแล้ว"], words: ["payment", "stripe", "checkout", "billing", "invoice", "subscription", "paypal", "omise", "promptpay"] },
  { key: "content", web: true, name: "Content", does: "posts, articles and comments", th: ["เนื้อหา", "โพสต์ บทความ และความคิดเห็น"], words: ["post", "article", "blog", "comment", "content", "cms"] },
  { key: "messages", name: "Messages", does: "people talking to each other", th: ["ข้อความ", "การพูดคุยโต้ตอบกัน"], words: ["chat", "message", "conversation", "inbox"] },
  { key: "notifications", name: "Notifications", does: "tell people something happened (email, SMS, push)", th: ["การแจ้งเตือน", "บอกให้รู้ว่ามีอะไรเกิดขึ้น (อีเมล, SMS, แจ้งเตือน)"], words: ["email", "mail", "mailer", "notification", "notify", "sms", "newsletter"] },
  { key: "files", name: "Files", does: "upload and keep pictures and documents", th: ["ไฟล์", "อัปโหลดและเก็บรูปกับเอกสาร"], words: ["upload", "attachment", "media", "image", "photo", "gallery"] },
  { key: "ai", name: "AI features", does: "ask an AI model and use its answer", th: ["ความสามารถ AI", "ถาม AI แล้วนำคำตอบมาใช้"], words: ["openai", "anthropic", "llm", "gpt", "prompt", "embedding", "completion"] },
  { key: "search", name: "Search", does: "find things by typing", th: ["การค้นหา", "หาสิ่งที่ต้องการด้วยการพิมพ์"], words: ["search"] },
  { key: "reports", name: "Reports", does: "numbers and charts about what happened", th: ["รายงาน", "ตัวเลขและกราฟสรุปสิ่งที่เกิดขึ้น"], words: ["report", "analytic", "dashboard", "statistic", "metric", "chart"] },
  { key: "admin", name: "Admin", does: "what only the owner or staff can do", th: ["ผู้ดูแล", "สิ่งที่เจ้าของหรือทีมงานเท่านั้นที่ทำได้"], words: ["admin", "backoffice"] },
  { key: "jobs", name: "Background jobs", does: "work that runs on its own, with nobody watching", th: ["งานเบื้องหลัง", "งานที่ทำเองโดยไม่มีคนเฝ้าดู"], words: ["cron", "job", "queue", "worker", "scheduler"] },
  { key: "storage", name: "Data storage", does: "keeps everything the app must remember", th: ["ที่เก็บข้อมูล", "เก็บทุกอย่างที่แอปต้องจำ"], words: ["db", "database", "schema", "migration", "prisma", "seed", "repository", "store", "dao"], support: true },
  { key: "startup", name: "Start-up and shared pieces", does: "turns the app on, connects the systems, and holds helpers they share", th: ["ส่วนเริ่มต้นและของใช้ร่วม", "เปิดแอป เชื่อมระบบต่างๆ และเก็บตัวช่วยที่ใช้ร่วมกัน"], words: ["config", "setting", "env", "bootstrap"], support: true },
];
const BY_KEY = new Map(KNOWN.map((k) => [k.key, k]));
const BY_WORD = new Map(KNOWN.flatMap((k) => k.words.map((w) => [w, k.key] as const)));

/** Words that say what kind of file it is, not which system it belongs to. */
const GENERIC = new Set(("src app lib api route router controller service handler model view resource index main server util helper common shared component page core base type interface "
  + "middleware hook module feature package web client backend public static asset style script java kotlin com org net io internal pkg cmd include source new edit list detail form button card "
  + "get set test spec mod init request response http rest v1 v2 ts js py").split(" "));
/** The name inside one of these folders is the name of a system: routes/reviews.js, features/wishlist/... */
const ROLE_DIR = /(?:^|\/)(?:routes?|routers?|controllers?|services?|handlers?|features?|modules?|models?|resources|domains?|pages\/api|app\/api)\/([^/.]+)/i;
const NOT_APP = /(^|\/)(tests?|__tests__|specs?|e2e|examples?|fixtures?|docs?|scripts?|benches|evals)\/|\.(test|spec|stories|config|d)\.\w+$|_test\.\w+$|(^|\/)test_[^/]+$|(^|\/)(conftest|setup)\.py$/i;
const UI_FILE = /\.(html|vue|svelte|astro|jsx|tsx)$|(^|\/)(public|static|components?|views|templates|pages|frontend|ui)\//i;

const singular = (w: string) => (/(ss|us|is)$/.test(w) ? w : w.replace(/ies$/, "y").replace(/(?<=ch|sh|x)es$/, "").replace(/s$/, ""));
export const wordsOf = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => singular(w.toLowerCase()));
const knownIn = (s: string, web = true) => wordsOf(s).map((w) => BY_WORD.get(w)).find((k) => k && (web || !BY_KEY.get(k)!.web));

/** Which system a file belongs to. The file name counts more than its folder, the nearest folder more than the far ones. */
function systemOf(file: string, entries: Set<string>, web: boolean): { key: string; named: boolean } {
  const parts = file.replace(/\.\w+$/, "").split("/");
  for (let i = parts.length - 1; i >= 0; i--) { const hit = knownIn(parts[i], web); if (hit) return { key: hit, named: true }; }
  const named = file.match(ROLE_DIR)?.[1];
  const word = named && wordsOf(named).find((w) => !GENERIC.has(w) && w.length > 2);
  if (word) return { key: `own:${word}`, named: true };
  if (UI_FILE.test(file)) return { key: "screens", named: true };
  if (entries.has(file)) return { key: "startup", named: true };
  const folder = parts.slice(0, -1).reverse().find((p) => wordsOf(p).some((w) => !GENERIC.has(w) && w.length > 2));
  return { key: folder ? `own:${folder.toLowerCase()}` : "startup", named: false };
}

/** Which system the code itself is about, whatever the file is called: the data it uses, the addresses it answers, the names of its functions. */
function aboutOf(file: string, text: string, ext: string, routes: Route[], web: boolean): { key: string; score: number; rest: number; strong: boolean } | null {
  const votes = new Map<string, number>();
  const vote = (words: Iterable<string>, points: number) => { for (const w of new Set(words)) { const k = knownIn(w, web); if (k && !BY_KEY.get(k)!.support && k !== "screens") votes.set(k, (votes.get(k) ?? 0) + points); } };
  vote(tablesUsed(text).map((t) => t.table), 3);
  vote(routes.map((r) => r.path), 4);
  // Function names only back up the rest: every chess program has a "search". One named after its file is the same clue twice.
  const strong = new Set(votes.keys());
  const own = wordsOf(path.posix.basename(file, ext)).join(" ");
  vote(findDefinitions(text, ext).map((d) => d.name).filter((n) => wordsOf(n).join(" ") !== own), 2);
  const [top, ...others] = [...votes].sort((a, b) => b[1] - a[1]);
  return top ? { key: top[0], score: top[1], rest: others.reduce((n, o) => n + o[1], 0), strong: strong.has(top[0]) } : null;
}

/** What someone confirmed after reading the code. Wins over every guess. */
export interface SavedSystem { key: string; name: string; does: string; files: string[]; behindTheScenes?: boolean; knew: string[]; checked: string }
export const systemsFile = (root: string) => path.join(path.resolve(root), ".unblackbox", "systems.json");
async function loadSaved(root: string): Promise<SavedSystem[]> {
  try { const list = JSON.parse(await fs.readFile(systemsFile(root), "utf8")).systems; return Array.isArray(list) ? list.filter((s) => s && typeof s.key === "string" && typeof s.name === "string") : []; } catch { return []; }
}
const inside = (file: string, place: string) => file === place || file.startsWith(`${place}/`);
const tidy = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+(?:\*+)?$/, "");

export interface SystemInput { name: string; was?: string; does?: string; files?: string[]; behindTheScenes?: boolean }
/** Keeps confirmed names and groupings in .unblackbox/systems.json. Systems that are not mentioned stay as they are. */
export async function saveSystems(root: string, input: SystemInput[]) {
  const before = await mapSystems(root);
  const all = [...before.systems, ...before.others, ...before.support];
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const find = (name: string) => all.find((s) => same(s.name, name) || same(BY_KEY.get(s.key)?.name ?? "", name) || same(thaiOf(s.key)?.[0] ?? "", name));
  const saved = new Map((await loadSaved(root)).map((s) => [s.key, s]));
  const used = new Set<string>();
  for (const s of input) {
    const old = find(s.was ?? s.name);
    if (s.was && !old) throw new Error(`No system is called "${s.was}". Systems: ${all.map((x) => x.name).join(", ")}`);
    const files = (s.files ?? []).map(tidy);
    const missing = files.filter((f) => ![...before.systemOfFile.keys()].some((x) => inside(x, f)));
    if (missing.length) throw new Error(`Not found among the project's code files: ${missing.join(", ")}. Use paths from the project root.`);
    if (!old && !files.length) throw new Error(`"${s.name}" is new, so list the files or folders that belong to it, or pass \`was\` with the name start_here gave it.`);
    // splitting one system in two: the first part keeps its identity, the next is a system of its own
    const key = old && !used.has(old.key) ? old.key : `own:${s.name.trim().toLowerCase()}`;
    used.add(key);
    const prev = saved.get(key);
    saved.set(key, { key, name: s.name.trim(), does: s.does ?? prev?.does ?? old?.does ?? "", files: [...new Set([...(prev?.files ?? []), ...files])], behindTheScenes: s.behindTheScenes ?? prev?.behindTheScenes, knew: [], checked: new Date().toISOString() });
    // a file belongs to one system: the latest word wins
    for (const [k, other] of saved) if (k !== key) other.files = other.files.filter((f) => !files.includes(f));
  }
  const file = systemsFile(root);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await backupIfBroken(file);
  const write = () => writeAtomic(file, `${JSON.stringify({ note: "Systems confirmed by reading the code. Made by Unblackbox save_systems; safe to edit or delete.", systems: [...saved.values()] }, null, 2)}\n`);
  await write();
  // remember which files each one had, so a file that appears later is pointed out instead of slipping in unread
  const after = await mapSystems(root);
  const now = [...after.systems, ...after.others, ...after.support];
  for (const key of used) saved.get(key)!.knew = now.find((s) => s.key === key)?.files ?? [];
  await write();
  const final = await mapSystems(root);
  return { saved: path.relative(path.resolve(root), file).replace(/\\/g, "/"), systems: final.systems.map((s) => ({ name: s.name, sure: s.sure, files: s.files.slice(0, 8) })), stillGuessed: final.systems.filter((s) => s.sure !== "checked").map((s) => s.name) };
}

/** Tables a piece of code reads or changes (SQL, Prisma, Supabase). */
export function tablesUsed(code: string): Array<{ table: string; writes: boolean; index: number }> {
  const out: Array<{ table: string; writes: boolean; index: number }> = [];
  for (const m of code.matchAll(/\b(INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM|FROM|JOIN)\s+["'`]?([A-Za-z_]\w*)["'`]?(?=\s+(?:SET\b|\w+\s+SET\b|WHERE|VALUES|ORDER|GROUP|LIMIT|JOIN|LEFT|INNER|ON\b|AS\b|\w+\s+(?:ON|JOIN|WHERE)\b)|\s*[(;"'`)]|\s*$)/gm)) {
    if (/^(select|set|where)$/i.test(m[2])) continue;
    out.push({ table: m[2], writes: !/^(FROM|JOIN)$/i.test(m[1]), index: m.index! });
  }
  for (const m of code.matchAll(/\b(?:prisma|tx|db)\.(\w+)\.(create|createMany|update|updateMany|upsert|delete|deleteMany|find\w*|count|aggregate|groupBy)\(/g)) out.push({ table: m[1], writes: !/^(find|count|aggregate|groupBy)/.test(m[2]), index: m.index! });
  for (const m of code.matchAll(/(?<!Array|Buffer|Uint8Array)\.from\(\s*['"](\w+)['"]\s*\)\s*\.(select|insert|update|upsert|delete)\b/g)) out.push({ table: m[1], writes: m[2] !== "select", index: m.index! });
  return out.sort((a, b) => a.index - b.index);
}

/** Turns "/api/orders/:id" into a test for the addresses a screen would call. */
export function routeMatcher(routePath: string): RegExp {
  const body = routePath.replace(/\/$/, "").split("/").map((s) => (/^[:{<[]/.test(s) ? "[^/'\"`?]+" : s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/");
  return new RegExp(`['"\`][^'"\`\\s]*?${body || "/"}/?(?:\\?[^'"\`]*)?['"\`]`);
}

/** Where a page calls this action (address and method), or -1. */
export function pageCall(text: string, route: Route): number {
  for (const m of text.matchAll(new RegExp(routeMatcher(route.path).source, "g"))) {
    const near = text.slice(m.index!, m.index! + 160).split(/\n\s*\n/)[0];
    const method = near.match(/method\s*[:=]\s*['"`](\w+)/i)?.[1] ?? text.slice(Math.max(0, m.index! - 12), m.index!).match(/\.(get|post|put|patch|delete)\($/i)?.[1] ?? "GET";
    if (route.method === "ANY" || route.method === "ALL" || method.toUpperCase() === route.method) return m.index!;
  }
  return -1;
}

export interface Link { to: string; because: string }
export interface AppSystem {
  key: string; name: string; does: string; support: boolean;
  files: string[]; lines: number;
  /** checked: someone read the code and confirmed it; likely: two or more clues agree; guess: only one clue. */
  sure: "checked" | "likely" | "guess"; because: string[]; newFiles: string[];
  actions: string[]; keeps: string[]; asks: Link[]; askedBy: string[];
}
export interface SystemMap { systems: AppSystem[]; support: AppSystem[]; others: AppSystem[]; more: string[]; checkFirst: string[]; confidence: "good" | "low"; unused: string[]; systemOfFile: Map<string, string>; systemOfRoute: (r: Route) => string; routes: Route[]; texts: Map<string, string>; graph: Map<string, Set<string>>; files: FileInfo[] }

/** What one system wants from another, when the import alone would only say "uses its code". */
const ASKS: Record<string, string> = { payments: "take the payment", notifications: "tell the person", files: "keep this file", ai: "ask the AI", search: "find it", members: "who is this person?" };
/** A system's name and job in Thai, for pages read by someone who learns in Thai. */
export const thaiOf = (key: string) => BY_KEY.get(key)?.th;

const MAX_SYSTEMS = 7;

export async function mapSystems(root: string): Promise<SystemMap> {
  const abs = path.resolve(root);
  const own = await ownFiles(abs);
  const mine = (file: string) => !own || own.has(file);
  const routes = (await findRoutes(abs)).routes.filter((r) => mine(r.file)); // also checks that the folder exists
  const files = (await walk(abs, 5000)).files.filter((f) => mine(f.path));
  const graph = await buildImportGraph(abs, files);
  const entries = new Set(await findEntryPoints(abs, files, undefined, graph));
  const appFiles = files.filter((f) => (CODE_EXT.has(f.ext) || f.ext === ".html") && !NOT_APP.test(f.path) && f.bytes < 1_000_000);
  const web = routes.length > 1 || appFiles.some((f) => /\.(html|[jt]sx|vue|svelte|astro|php)$/.test(f.path));
  const saved = await loadSaved(abs);
  const savedAs = new Map(saved.map((s) => [s.key, s]));
  const texts = new Map<string, string>();
  const systemOfFile = new Map<string, string>();
  const found = new Map<string, AppSystem>();
  const ensure = (key: string, label?: string) => {
    let s = found.get(key);
    if (!s) {
      const k = BY_KEY.get(key);
      const plain = key.replace(/^own:/, "").replace(/[-_]+/g, " ");
      const sure = savedAs.get(key);
      s = { key, name: sure?.name ?? k?.name ?? label ?? plain[0].toUpperCase() + plain.slice(1), does: sure?.does || k?.does || "", support: sure?.behindTheScenes ?? !!k?.support, files: [], lines: 0, sure: sure ? "checked" : "guess", because: [], newFiles: [], actions: [], keeps: [], asks: [], askedBy: [] };
      found.set(key, s);
    }
    return s;
  };
  const assigned = appFiles.map((f) => ({ f, ...systemOf(f.path, entries, web) }));
  const clues = new Map<string, Map<string, string>>(); // system -> kind of clue -> example
  const clue = (key: string, kind: string, example: string) => { const c = clues.get(key) ?? new Map<string, string>(); if (!c.has(kind)) c.set(kind, example); clues.set(key, c); };
  // Programs without screens or routes (tools, games, libraries): each main file is a part of its own.
  if (!routes.length && new Set(assigned.map((a) => a.key).filter((k) => !BY_KEY.get(k)?.support)).size < 2) {
    // a folder of programs that can each be started on its own has no single start-up file
    const manyPrograms = assigned.filter((a) => entries.has(a.f.path)).length > assigned.length / 2 && assigned.length > 2;
    for (const a of assigned) {
      if ((entries.has(a.f.path) && !manyPrograms) || !BY_KEY.get(a.key)?.support) continue;
      const parts = a.f.path.replace(/\.\w+$/, "").split("/");
      const name = /^(mod|index|lib|main|init|__init__)$/i.test(parts[parts.length - 1]) ? parts[parts.length - 2] : parts[parts.length - 1];
      if (name) a.key = `own:${name.toLowerCase()}`;
    }
  }
  const checkFirst: string[] = [];
  for (const a of assigned) {
    const { f } = a;
    const text = await readText(abs, f); if (text !== null) texts.set(f.path, text);
    const place = saved.flatMap((s) => (s.files ?? []).filter((p) => inside(f.path, p)).map((p) => ({ key: s.key, p }))).sort((x, y) => y.p.length - x.p.length)[0];
    const about = text === null ? null : aboutOf(f.path, text, f.ext, routes.filter((r) => r.file === f.path), web);
    if (place) a.key = place.key;
    else if (about && about.score >= 4 && about.score > about.rest) {
      // the name says nothing: go by what the code does. The name says something else: leave it, but ask for a look.
      if (about.key === a.key) clue(a.key, "what the code does", f.path);
      else if (!about.strong) { /* function names alone are no reason to doubt the file name */ }
      else if (!a.named) { a.key = about.key; clue(about.key, "what the code does", f.path); }
      else if (a.key !== "screens" && !BY_KEY.get(a.key)?.support && !savedAs.get(a.key)?.knew.includes(f.path)) checkFirst.push(`${f.path}: its name says ${savedAs.get(a.key)?.name ?? BY_KEY.get(a.key)?.name ?? a.key.slice(4)}, its code is mostly about ${BY_KEY.get(about.key)!.name}`);
    }
    const key = a.key;
    if (a.named && !place) clue(key, "file name", f.path);
    const s = ensure(key); s.files.push(f.path); s.lines += f.lines;
    systemOfFile.set(f.path, key);
  }
  // A route declared in a shared file (one big server.js) still belongs to the system its address names.
  const routeSystem = (r: Route) => {
    const key = systemOfFile.get(r.file) ?? "startup";
    if (!BY_KEY.get(key)?.support) return key;
    const segment = r.path.split("/").find((s) => s && !/^[:{<[]/.test(s) && !wordsOf(s).every((w) => GENERIC.has(w)));
    return segment ? knownIn(segment) ?? `own:${wordsOf(segment)[0]}` : key;
  };
  const routeLabel = (r: Route) => { const s = r.path.split("/").find((x) => wordsOf(x)[0] && routeSystem(r) === `own:${wordsOf(x)[0]}`); return s && s[0].toUpperCase() + s.slice(1).replace(/[-_]+/g, " "); };
  const appRoutes = routes.filter((r) => systemOfFile.has(r.file));
  for (const r of appRoutes) {
    const s = ensure(routeSystem(r), routeLabel(r)); s.actions.push(`${r.method} ${r.path}`);
    if (!s.files.includes(r.file)) s.files.push(r.file);
    if (r.path.split("/").some((p) => knownIn(p) === s.key || (wordsOf(p)[0] && `own:${wordsOf(p)[0]}` === s.key))) clue(s.key, "web address", `${r.method} ${r.path}`);
  }

  const link = (from: string | undefined, to: string | undefined, because: string) => {
    if (!from || !to || from === to || !found.has(from) || !found.has(to)) return;
    const a = found.get(from)!;
    if (a.support || a.asks.some((l) => l.to === to)) return;
    a.asks.push({ to, because }); found.get(to)!.askedBy.push(from);
  };
  for (const r of appRoutes) if (r.protected) link(routeSystem(r), "members", "is this person logged in?");
  for (const [file, text] of texts) {
    const from = systemOfFile.get(file)!;
    for (const t of tablesUsed(text)) {
      const owner = knownIn(t.table) ?? [...found.keys()].find((k) => k === `own:${wordsOf(t.table)[0]}`);
      if (/CREATE\s+TABLE/i.test(text)) continue;
      link(from, owner, `${t.writes ? "changes" : "reads"} the ${t.table} data`);
    }
    if (from === "screens" || UI_FILE.test(file)) for (const r of appRoutes) if (r.file !== file && routeMatcher(r.path).test(text)) link(from, routeSystem(r), "sends what people click");
  }
  for (const text of texts.values()) for (const m of text.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)|^model\s+(\w+)\s*\{/gim)) {
    const table = m[1] ?? m[2]; const owner = knownIn(table) ?? `own:${wordsOf(table)[0]}`;
    ensureKeeps(found.get(owner), table); clue(owner, "saved data", table);
  }
  for (const [file, targets] of graph) for (const t of targets) link(systemOfFile.get(file), systemOfFile.get(t), ASKS[systemOfFile.get(t) ?? ""] ?? "uses its code");

  // Actions the server offers but no page here uses: often a feature the AI left half finished.
  const pages = [...texts].filter(([f]) => isScreenFile(f));
  const unused = pages.length ? [...new Set(appRoutes.filter((r) => /^\/?api\b/.test(r.path) && !pages.some(([f, code]) => f !== r.file && pageCall(code, r) >= 0)).map((r) => `${r.method} ${r.path}`))] : [];

  for (const s of found.values()) {
    const c = clues.get(s.key) ?? new Map<string, string>();
    s.because = [...c].map(([kind, example]) => `${kind}: ${example}`);
    if (s.sure === "checked") s.newFiles = s.files.filter((f) => !savedAs.get(s.key)!.knew?.includes(f));
    else if (c.size > 1 || (s.key === "screens" && c.size)) s.sure = "likely";
  }

  const order = (s: AppSystem) => { const i = KNOWN.findIndex((k) => k.key === s.key); return i < 0 ? 8.5 : i; };
  const weight = (s: AppSystem) => (s.sure === "checked" ? 1e9 : 0) + s.actions.length * 40 + s.lines + s.files.length * 10;
  const all = [...found.values()].filter((s) => s.files.length);
  const main = all.filter((s) => !s.support).sort((a, b) => weight(b) - weight(a));
  const systems = main.slice(0, Math.max(MAX_SYSTEMS, main.filter((s) => s.sure === "checked").length)).sort((a, b) => order(a) - order(b));
  const shown = new Set(systems.map((s) => s.key));
  const named = (k: string) => found.get(k)!.name;
  return {
    systems, support: all.filter((s) => s.support), others: main.filter((s) => !shown.has(s.key)), more: main.filter((s) => !shown.has(s.key)).map((s) => named(s.key)),
    checkFirst: [...systems.flatMap((s) => (s.newFiles.length ? [`${s.newFiles.slice(0, 3).join(", ")}: new since ${s.name} was confirmed`] : [])), ...checkFirst,
      ...systems.filter((s) => s.sure === "guess").map((s) => `${s.files[0]}: the only clue for ${s.name} is ${s.because[0] ?? "its folder"}`)].slice(0, 6),
    confidence: systems.length && systems.filter((s) => s.sure !== "guess").length * 2 >= systems.length ? "good" : "low",
    unused, systemOfFile, systemOfRoute: routeSystem, routes: appRoutes, texts, graph, files,
  };
}

function ensureKeeps(s: AppSystem | undefined, table: string) { if (s && !s.keeps.includes(table)) s.keeps.push(table); }

export const isScreenFile = (file: string) => UI_FILE.test(file) && (JS_EXT.includes(path.posix.extname(file)) || file.endsWith(".html"));
/** The plain name of a table's, word's or file's system, when one is recognisable. */
export const systemKeyNamed = (text: string) => knownIn(text);
export const systemNamed = (text: string) => { const k = knownIn(text); return k ? BY_KEY.get(k)!.name : undefined; };
