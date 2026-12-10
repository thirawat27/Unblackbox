// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// Draws standard flowcharts anyone can read top to bottom: oval = start/end, box = work, diamond = yes/no check,
// cylinder = stored data, double-edged box = another company's service, red box = it stops here.
import type { Step } from "./follow.js";
import { systemKeyNamed, thaiOf, type AppSystem, type SystemMap } from "./systems.js";

export type Language = "en" | "th";

const EN = {
  yes: "Yes", no: "No", person: "A person uses the app", click: (s: string) => `A person clicks in: ${s}`, start: "Start", receives: "gets the request",
  loggedIn: "is this person allowed in?", fine: "is everything OK?", worked: "did it work?", stop: "Stops and says", error: "an error", reads: "Look up", saves: "Save", works: "does its part", asks: "asks", back: "The person sees the result", end: "Done",
};
const TH: typeof EN = {
  yes: "ใช่", no: "ไม่ใช่", person: "คนเปิดใช้แอป", click: (s) => `คนกดปุ่มที่${s}`, start: "เริ่ม", receives: "รับคำขอ",
  loggedIn: "คนนี้มีสิทธิ์เข้าไหม?", fine: "ทุกอย่างถูกต้องไหม?", worked: "สำเร็จไหม?", stop: "หยุด แล้วแจ้งว่า", error: "เกิดข้อผิดพลาด", reads: "ดูข้อมูล", saves: "บันทึก", works: "ทำงานส่วนของตัวเอง", asks: "ขอบริการจาก", back: "คนเห็นผลลัพธ์", end: "เสร็จ",
};
/** Why one system asks another, in Thai. */
const WHY_TH: Record<string, string> = {
  "is this person logged in?": "ล็อกอินหรือยัง?", "who is this person?": "คนนี้คือใคร?", "take the payment": "ช่วยเก็บเงิน", "tell the person": "ช่วยแจ้งเตือน",
  "keep this file": "ช่วยเก็บไฟล์", "ask the AI": "ช่วยถาม AI", "find it": "ช่วยค้นหา",
};
const COLORS = [
  "  classDef edge fill:#d8f3e3,stroke:#1a7f4b,color:#14202b", "  classDef work fill:#ffffff,stroke:#5d6670,color:#14202b", "  classDef check fill:#fff0c2,stroke:#a87400,color:#14202b",
  "  classDef data fill:#dce9ff,stroke:#2f62c9,color:#14202b", "  classDef outside fill:#ece2ff,stroke:#7046c0,color:#14202b", "  classDef stop fill:#ffe0de,stroke:#c0352b,color:#14202b",
];
const clean = (s: string) => s.replace(/\$\{[^}]*\}|%[sdv]/g, "…").replace(/"/g, "'").replace(/[<>#;`]/g, " ").replace(/\s+/g, " ").trim();
const short = (s: string, n = 48) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const MAX_LINKS = 8;

/** The name to show: what someone confirmed, as they wrote it; otherwise the plain name in the reader's language. */
export const shownName = (s: AppSystem, language: Language) => (s.sure !== "checked" && language === "th" && thaiOf(s.key)?.[0]) || s.name;

/** The whole app: who asks whom. */
export function systemsFlowchart(map: SystemMap, language: Language = "en"): string {
  if (map.systems.length < 2) return "";
  const t = language === "th" ? TH : EN;
  const label = (s: AppSystem) => clean(shownName(s, language));
  const why = (text: string) => {
    if (text === "uses its code" || text === "sends what people click") return "";
    if (language === "en") return text.replace(/ the \w+ data$/, " the data");
    return WHY_TH[text] ?? (/^changes/.test(text) ? "แก้ข้อมูล" : /^reads/.test(text) ? "ขอดูข้อมูล" : "");
  };
  const lines = ["flowchart TD"];
  map.systems.forEach((s, i) => lines.push(`  S${i}["${label(s)}"]:::work`));
  const first = map.systems.findIndex((s) => s.key === "screens");
  if (first >= 0) lines.push(`  U(["${t.person}"]):::edge --> S${first}`);
  const links = map.systems.flatMap((s, i) => s.asks.map((l) => ({ i, j: map.systems.findIndex((x) => x.key === l.to), w: why(l.because) }))).filter((l) => l.j >= 0);
  // Too many arrows and nobody can read it: keep the ones that say why, one direction per pair, and leave no box alone.
  let shown = links;
  if (links.length > MAX_LINKS) {
    shown = [];
    const joined = new Set<number>(); const pairs = new Set<string>();
    const take = (l: (typeof links)[number]) => { const pair = [l.i, l.j].sort().join(); if (pairs.has(pair)) return; pairs.add(pair); shown.push(l); joined.add(l.i).add(l.j); };
    const ranked = [...links].sort((a, b) => Number(Boolean(b.w)) - Number(Boolean(a.w)));
    for (const l of ranked) if (!joined.has(l.i) || !joined.has(l.j)) take(l);
    for (const l of ranked) if (shown.length < MAX_LINKS) take(l);
    shown.sort((a, b) => a.i - b.i || a.j - b.j);
  }
  for (const l of shown) lines.push(`  S${l.i} -->${l.w ? `|"${clean(l.w)}"|` : ""} S${l.j}`);
  return [...lines, ...COLORS].join("\n");
}

/** One action, from the click to the result. Small steps are folded together so the chart stays short. */
export function actionFlowchart(steps: Step[], map: SystemMap, language: Language = "en"): string {
  const t = language === "th" ? TH : EN;
  const all = [...map.systems, ...map.others, ...map.support];
  const name = (system: string) => { const s = all.find((x) => x.name === system); return clean(s ? shownName(s, language) : system); };
  const dataName = (what: string) => {
    const table = what.match(/the (\w+) data$/)?.[1] ?? what; const key = systemKeyNamed(table);
    const s = key && all.find((x) => x.key === key);
    return s ? shownName(s, language) : key && language === "th" ? thaiOf(key)![0] : table;
  };

  type Node = { shape: "edge" | "work" | "check" | "data" | "outside"; text: string; stop?: string[] };
  const nodes: Node[] = [];
  let reads: string[] = [], saves: string[] = [], fails: Step[] = [];
  const add = (list: string[], v: string) => { if (!list.includes(v)) list.push(v); };
  const flushReads = () => { if (reads.length) nodes.push({ shape: "data", text: `${t.reads}: ${reads.join(", ")}` }); reads = []; };
  const flushSaves = () => { if (saves.length) nodes.push({ shape: "data", text: `${t.saves}: ${saves.join(", ")}` }); saves = []; };
  const flushFails = () => {
    if (!fails.length) return;
    const access = fails.every((f) => /error 40[13]\b/.test(f.what));
    const crash = fails.every((f) => /error 5\d\d\b/.test(f.what));
    const said = [...new Set(fails.map((f) => clean(f.what.match(/: "(.*)"$/)?.[1] ?? "") || t.error))];
    nodes.push({ shape: "check", text: `${name(fails[0].system)}:<br/>${access ? t.loggedIn : crash ? t.worked : t.fine}`, stop: said.slice(0, 3).map((s) => short(s)).concat(said.length > 3 ? ["…"] : []) });
    fails = [];
  };
  const flush = () => { flushReads(); flushFails(); flushSaves(); };

  // an error written after the answer (a catch block) is still decided before the answer is sent
  const lastAnswer = steps.map((s) => s.kind).lastIndexOf("answers");
  const ordered = lastAnswer < 0 ? steps : [...steps.slice(0, lastAnswer), ...steps.slice(lastAnswer + 1), steps[lastAnswer]];
  const busy = new Set(steps.filter((s) => !["calls", "guard", "arrives", "click"].includes(s.kind)).map((s) => s.system));
  const click = ordered.find((s) => s.kind === "click");
  nodes.push({ shape: "edge", text: click ? t.click(name(click.system)) : t.start });
  for (const s of ordered) {
    if (s.kind === "arrives") { flush(); nodes.push({ shape: "work", text: `${name(s.system)}: ${t.receives}` }); }
    else if (s.kind === "can stop here") { if (fails.length && fails[0].system !== s.system) flush(); fails.push(s); }
    else if (s.kind === "reads data") { if (fails.length && fails[0].system !== (s.from ?? s.system)) flush(); flushSaves(); add(reads, dataName(s.what)); }
    else if (s.kind === "saves data") { flushReads(); flushFails(); add(saves, dataName(s.what)); }
    else if (s.kind === "outside service") {
      flush(); const who = clean(s.what.match(/^asks (?:another website: )?([\w.-]+)/)?.[1] ?? s.what);
      const text = `${name(s.system)}: ${t.asks} ${who[0].toUpperCase()}${who.slice(1)}`; if (!nodes.some((n) => n.text === text)) nodes.push({ shape: "outside", text });
    } else if (s.kind === "calls" && s.from && !busy.has(s.system)) { flush(); const text = `${name(s.system)}: ${t.works}`; if (!nodes.some((n) => n.text === text)) nodes.push({ shape: "work", text }); }
  }
  flush();
  if (nodes.length < 3) return "";
  nodes.push({ shape: "edge", text: lastAnswer >= 0 && click ? t.back : t.end });

  const shape = (n: Node) => ({ edge: `(["${n.text}"])`, work: `["${n.text}"]`, check: `{"${n.text}"}`, data: `[("${n.text}")]`, outside: `[["${n.text}"]]` })[n.shape];
  const lines = ["flowchart TD", ...nodes.map((n, i) => `  N${i}${shape(n)}:::${n.shape}`)];
  nodes.forEach((n, i) => {
    if (i < nodes.length - 1) lines.push(`  N${i} -->${n.stop ? `|"${t.yes}"|` : ""} N${i + 1}`);
    if (n.stop) lines.push(`  N${i} -->|"${t.no}"| X${i}["${t.stop}:<br/>${n.stop.join("<br/>")}"]:::stop`);
  });
  return [...lines, ...COLORS].join("\n");
}

const SYMBOLS = {
  edge: { en: ["Green oval", "where it starts or ends"], th: ["วงรีสีเขียว", "จุดเริ่มต้นหรือจุดจบ"] },
  system: { en: ["Box", "one system of your app"], th: ["กล่องสี่เหลี่ยม", "ระบบหนึ่งในแอปของคุณ"] },
  work: { en: ["Box", "something is done"], th: ["กล่องสี่เหลี่ยม", "ขั้นตอนที่ระบบลงมือทำ"] },
  check: { en: ["Yellow diamond", "a check: follow Yes or No"], th: ["ข้าวหลามตัดสีเหลือง", "จุดตรวจ ให้ตามเส้น \"ใช่\" หรือ \"ไม่ใช่\""] },
  data: { en: ["Blue cylinder", "saved information is looked up or changed"], th: ["ถังสีฟ้า", "ดูหรือบันทึกข้อมูลที่แอปเก็บไว้"] },
  outside: { en: ["Purple box with double sides", "another company's service is asked"], th: ["กล่องม่วงขอบคู่", "ขอให้บริการของบริษัทอื่นช่วยทำ"] },
  stop: { en: ["Red box", "it stops here, and this is the message people see"], th: ["กล่องสีแดง", "หยุดตรงนี้ พร้อมข้อความที่คนใช้จะเห็น"] },
  next: { en: ["Arrow", "what happens next"], th: ["ลูกศร", "ขั้นต่อไป"] },
  asks: { en: ["Arrow", "uses or asks that system"], th: ["ลูกศร", "เรียกใช้หรือขอให้ระบบนั้นช่วย"] },
} satisfies Record<string, Record<Language, [string, string]>>;

/** What each symbol in this flowchart means: only the ones it really uses. Empty for other kinds of diagram. */
export function symbolsIn(chart: string, language: Language = "en"): { key: keyof typeof SYMBOLS; looks: string; means: string }[] {
  if (!/^\s*(?:flowchart|graph)\b/m.test(chart)) return [];
  const body = chart.replace(/^\s*(?:classDef|class|style|linkStyle)\b.*$/gm, "");
  const has = { edge: /\w\(\[/.test(body), check: /\w\{(?!\{)/.test(body), data: /\w\[\(/.test(body), outside: /\w\[\[/.test(body), stop: /:::stop\b/.test(body) };
  const story = has.check || has.data || has.outside || has.stop;
  const box = /\w\[(?:"[^"]*"|[^"([\]/\\][^\]]*)\](?!:::stop)/.test(body);
  const keys: (keyof typeof SYMBOLS)[] = [
    ...(has.edge ? ["edge" as const] : []), ...(box ? [story ? "work" as const : "system" as const] : []),
    ...(["check", "data", "outside", "stop"] as const).filter((k) => has[k]), story ? "next" : "asks",
  ];
  return keys.map((key) => ({ key, looks: SYMBOLS[key][language][0], means: SYMBOLS[key][language][1] }));
}

/** The same, as short lines to put under a chart in a chat. */
export const symbolLines = (chart: string, language: Language = "en") => symbolsIn(chart, language).map((s) => `${s.looks} = ${s.means}`);
