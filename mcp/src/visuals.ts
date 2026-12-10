// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { promises as fs } from "node:fs";
import path from "node:path";
import { conceptKey, getProfile } from "./journal.js";
import { symbolsIn, systemsFlowchart } from "./flowchart.js";
import { systemProgress, type Understanding } from "./start.js";
import { backupIfBroken, writeAtomic } from "./store.js";
import { mapSystems, systemsFile, thaiOf, type SystemMap } from "./systems.js";

export interface Visual { key: string; title: string; kind: string; mermaid: string; caption: string; files: string[]; updated: string }

const dirOf = (root: string) => path.join(path.resolve(root), ".unblackbox");
const indexFile = (root: string) => path.join(dirOf(root), "visuals.json");

async function loadVisuals(root: string): Promise<Visual[]> {
  try { return JSON.parse(await fs.readFile(indexFile(root), "utf8")).visuals ?? []; } catch { return []; }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Saves (or replaces, by title) a diagram and rebuilds the HTML learning map. */
export async function saveVisual(root: string, v: { title: string; kind?: string; mermaid: string; caption: string; files?: string[] }) {
  const st = await fs.stat(path.resolve(root)).catch(() => null);
  if (!st?.isDirectory()) throw new Error(`Project directory not found: ${path.resolve(root)}`);
  await fs.mkdir(dirOf(root), { recursive: true });
  const visuals = await loadVisuals(root);
  const key = conceptKey(v.title);
  const entry: Visual = { key, title: v.title, kind: v.kind ?? "diagram", mermaid: v.mermaid.trim(), caption: v.caption, files: v.files ?? [], updated: new Date().toISOString() };
  const i = visuals.findIndex((x) => x.key === key);
  if (i >= 0) visuals[i] = entry; else visuals.push(entry);
  await backupIfBroken(indexFile(root));
  await writeAtomic(indexFile(root), JSON.stringify({ version: 1, visuals }, null, 2) + "\n");
  const htmlPath = await buildLearningMap(root);
  return { key, replaced: i >= 0, count: visuals.length, htmlPath };
}

const EN = {
  sub: "What you know about this project", understood: (n: number, all: number) => `You understand ${n} of ${all} systems`,
  systems: "Your app, system by system", states: { new: "Not opened yet", seen: "Explained", understood: "Understood", recheck: "Look again" } as Record<Understanding, string>,
  changed: "The code changed after you learned this", wrong: "Check this idea again", ask: (s: string) => `Ask: "Explain ${s} to me"`, keeps: "Remembers", where: "Where it lives",
  cards: "Quick recall", cardsHow: "Say the answer out loud first, then open the card to compare.", question: (c: string) => `${c}: what does it do here, and what breaks without it?`,
  level: "Where you are", concepts: "Ideas learned", due: "Ready to review", path: "Learning path", diagrams: "Pictures", whole: "The whole app", wholeHow: "Read from top to bottom.", symbols: "What the symbols mean", journal: "Recent journal", details: "All ideas",
  none: "Nothing here yet", notYet: "not assessed yet", levelOf: (n: number) => `level ${n} of 5`, now: "review now", next: "Next review", depth: "depth", updated: "updated",
};
const TH: typeof EN = {
  sub: "สิ่งที่คุณรู้เกี่ยวกับโปรเจกต์นี้", understood: (n, all) => `คุณเข้าใจแล้ว ${n} จาก ${all} ระบบ`,
  systems: "แอปของคุณ ทีละระบบ", states: { new: "ยังไม่ได้เปิดดู", seen: "อธิบายแล้ว", understood: "เข้าใจแล้ว", recheck: "ควรดูอีกครั้ง" },
  changed: "โค้ดเปลี่ยนไปหลังจากที่คุณเรียนส่วนนี้", wrong: "ลองคิดเรื่องนี้ใหม่", ask: (s) => `ลองถาม: "อธิบายระบบ${s}ให้ฟังหน่อย"`, keeps: "ข้อมูลที่จำไว้", where: "อยู่ที่ไฟล์",
  cards: "ทบทวนเร็ว ๆ", cardsHow: "ลองตอบออกเสียงก่อน แล้วค่อยเปิดการ์ดเทียบคำตอบ", question: (c) => `${c}: ในแอปนี้ทำหน้าที่อะไร และถ้าไม่มีจะพังตรงไหน`,
  level: "ตอนนี้คุณอยู่ที่", concepts: "เรื่องที่เรียนแล้ว", due: "ถึงเวลาทบทวน", path: "เส้นทางการเรียน", diagrams: "ภาพประกอบ", whole: "ทั้งแอปในภาพเดียว", wholeHow: "อ่านจากบนลงล่าง", symbols: "ความหมายของสัญลักษณ์", journal: "บันทึกล่าสุด", details: "เรื่องทั้งหมด",
  none: "ยังไม่มีอะไรตรงนี้", notYet: "ยังไม่ได้ประเมิน", levelOf: (n) => `ระดับ ${n} จาก 5`, now: "ทบทวนได้เลย", next: "ทบทวนครั้งถัดไป", depth: "ความลึก", updated: "อัปเดต",
};

// The map is rebuilt after every recorded answer. Which files form a system rarely changes in between, so a recent look is reused;
// how well each system is understood is always worked out again.
const recent = new Map<string, { at: number; saved: number; map: SystemMap }>();
async function systemsFor(root: string): Promise<SystemMap | null> {
  const key = path.resolve(root); const hit = recent.get(key);
  const saved = await fs.stat(systemsFile(key)).then((s) => s.mtimeMs, () => 0); // names confirmed since then count at once
  if (hit && hit.saved === saved && Date.now() - hit.at < 5 * 60_000) return hit.map;
  try { const map = await mapSystems(key); recent.clear(); recent.set(key, { at: Date.now(), saved, map }); return map; } catch { return null; }
}

/** Renders .unblackbox/learning-map.html: the app's systems and how well each is understood, recall cards, diagrams, concepts, journal. */
const BOX = '<rect x="3" y="4" width="38" height="20" fill="#fff" stroke="#5d6670"/>';
const ARROW = '<path d="M4 14H34" stroke="currentColor" stroke-width="2"/><path d="M32 8l9 6-9 6z" fill="currentColor"/>';
const SHAPES: Record<ReturnType<typeof symbolsIn>[number]["key"], string> = {
  edge: '<rect x="3" y="5" width="38" height="18" rx="9" fill="#d8f3e3" stroke="#1a7f4b"/>', system: BOX, work: BOX,
  check: '<path d="M22 2L40 14 22 26 4 14z" fill="#fff0c2" stroke="#a87400"/>',
  data: '<path d="M8 6v16c0 5 28 5 28 0V6" fill="#dce9ff" stroke="#2f62c9"/><ellipse cx="22" cy="6" rx="14" ry="4" fill="#dce9ff" stroke="#2f62c9"/>',
  outside: '<path d="M3 4h38v20H3zM8 4v20M36 4v20" fill="#ece2ff" stroke="#7046c0"/>',
  stop: '<rect x="3" y="4" width="38" height="20" fill="#ffe0de" stroke="#c0352b"/>', next: ARROW, asks: ARROW,
};

export async function buildLearningMap(root: string): Promise<string> {
  const visuals = await loadVisuals(root);
  const profile = await getProfile(root, 15);
  const name = path.basename(path.resolve(root));
  const thai = /[\u0E00-\u0E7F]/.test([...profile.concepts.map((c) => c.name + c.summary), ...visuals.map((v) => v.title + v.caption)].join(""));
  const t = thai ? TH : EN;
  const date = (d: string | Date) => new Date(d).toLocaleDateString(thai ? "th-TH" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
  const codes = (files: string[]) => files.map((f) => `<code>${esc(f)}</code>`).join(" ");

  const map = await systemsFor(root);
  const progress = map ? await systemProgress(root, map) : [];
  const done = progress.filter((p) => p.state === "understood").length;
  const systems = progress.map(({ system: s, state, changedFiles, wrongIdeas }) => {
    const [label, does] = (thai && s.sure !== "checked" && thaiOf(s.key)) || [s.name, s.does];
    return `
      <li class="system ${state}"><span class="state">${t.states[state]}</span><h3>${esc(label)}</h3>${does ? `<p>${esc(does)}</p>` : ""}
      ${changedFiles.length ? `<p class="alert">${t.changed}: ${codes(changedFiles)}</p>` : ""}${wrongIdeas.length ? `<p class="alert">${t.wrong}: ${wrongIdeas.map(esc).join("; ")}</p>` : ""}
      ${state === "new" ? `<p class="ask">${esc(t.ask(label))}</p>` : ""}
      <details><summary>${t.where}</summary>${codes(s.files.slice(0, 8))}${s.keeps.length ? `<br>${t.keeps}: ${esc(s.keeps.join(", "))}` : ""}</details></li>`;
  }).join("");

  const byNeed = [...profile.concepts].sort((a, b) => Date.parse(a.nextReview) - Date.parse(b.nextReview) || a.mastery - b.mastery);
  const cards = byNeed.filter((c) => c.summary).slice(0, 6).map((c) => `
      <details class="recall"><summary>${esc(t.question(c.name))}</summary><p>${esc(c.summary)}</p>${codes(c.files)}</details>`).join("");
  const overview = map ? systemsFlowchart(map, thai ? "th" : "en") : "";
  // each shape is drawn next to its meaning, in the same colours as the chart
  const legend = (chart: string) => {
    const items = symbolsIn(chart, thai ? "th" : "en");
    return items.length ? `<p class="legend-title">${t.symbols}</p><ul class="legend">${items.map((s) => `<li><svg viewBox="0 0 44 28" width="44" height="28" aria-hidden="true">${SHAPES[s.key]}</svg><span><b>${esc(s.looks)}</b> ${esc(s.means)}</span></li>`).join("")}</ul>` : "";
  };
  const whole = overview && `<h2>${t.whole}</h2><section class="card"><p class="muted">${t.wholeHow}</p><pre class="mermaid">${esc(overview)}</pre>${legend(overview)}</section>`;
  const diagrams = visuals.map((v) => `
    <section class="card"><h3>${esc(v.title)}</h3><p class="muted">${esc(v.caption)}</p><pre class="mermaid">${esc(v.mermaid)}</pre>${legend(v.mermaid)}${v.files.length ? `<p>${codes(v.files)}</p>` : ""}</section>`).join("\n");
  const concepts = byNeed.map((c) => `
      <tr><td><b>${esc(c.name)}</b><br><small>${esc(c.summary)}</small></td><td><meter min="0" max="5" value="${c.mastery}"></meter> ${c.mastery}/5${c.depth ? `<br><small>${t.depth}: ${esc(c.depth)}</small>` : ""}</td>
      <td>${codes(c.files)}</td><td>${new Date(c.nextReview) <= new Date() ? `<b>${t.now}</b>` : date(c.nextReview)}</td></tr>`).join("");
  const steps = profile.path?.steps ?? [];
  const pathHtml = profile.path ? `<h2>${t.path} <small>${profile.path.pathDone}/${profile.path.pathTotal} · ${esc(profile.path.goal)}</small></h2><section class="card"><ol class="path">${steps.map((st) =>
    `<li class="${st.done ? "done" : st === profile.path!.nextStep ? "next" : ""}">${st.done ? "✓ " : ""}<b>${esc(st.title)}</b> <small>${esc(st.concept)} · ${esc(st.stage)}</small></li>`).join("")}</ol></section>` : "";
  const journal = profile.recentJournal.slice().reverse().map((e) => `<pre class="entry">${esc(e)}</pre>`).join("");
  const level = profile.level ? `${t.levelOf(profile.level.value)}${profile.level.note ? ` · ${esc(profile.level.note)}` : ""}` : t.notYet;
  const html = `<!doctype html>
<html lang="${thai ? "th" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unblackbox · ${esc(name)}</title>
<style>
  :root { color-scheme: light dark; --bg:#f6f7f8; --card:#fff; --ink:#1b1f24; --muted:#5d6670; --line:#dfe3e8; --good:#1a7f4b; --look:#a85b00; --seen:#2f62c9; }
  @media (prefers-color-scheme: dark) { :root { --bg:#14171a; --card:#1d2125; --ink:#e9edf1; --muted:#9ba5af; --line:#31373d; --good:#5fca91; --look:#f0ab54; --seen:#8fb3ff; } }
  * { box-sizing: border-box; }
  body { margin:0; font:16px/1.65 system-ui, "Noto Sans Thai", sans-serif; background:var(--bg); color:var(--ink); }
  main { max-width: 960px; margin: 0 auto; padding: 32px 16px 64px; }
  h1 { margin: 0; font-size: 28px; line-height:1.3; } h2 { font-size: 20px; margin: 36px 0 12px; } h3 { font-size: 17px; margin: 0 0 4px; }
  p { margin: 0 0 8px; } small, .muted { color: var(--muted); font-weight: 400; }
  .bar { display:flex; gap:4px; margin: 16px 0; } .bar i { flex:1; height:10px; border-radius:5px; background:var(--line); }
  .bar .understood { background:var(--good); } .bar .recheck { background:var(--look); } .bar .seen { background:var(--seen); }
  .facts { display:flex; flex-wrap:wrap; gap:4px 24px; margin:0; } .facts div { display:flex; gap:6px; } .facts dt { color:var(--muted); } .facts dd { margin:0; font-weight:600; }
  .systems { list-style:none; margin:0; padding:0; display:grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr)); gap:12px; }
  .system, .card, .recall { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:16px; min-width:0; overflow-wrap:anywhere; }
  .state { float:right; margin-left:8px; font-size:13px; font-weight:600; color:var(--muted); } .understood .state { color:var(--good); } .recheck .state { color:var(--look); } .seen .state { color:var(--seen); }
  .alert { color:var(--look); } .ask { color:var(--muted); } summary { cursor:pointer; } .system summary { color:var(--muted); font-size:14px; }
  .recall { margin-bottom:8px; } .recall summary { font-weight:600; } .recall p { margin-top:8px; }
  .card { margin-bottom:12px; overflow-x:auto; } code { font-size:13px; background:var(--bg); padding:1px 5px; border-radius:4px; }
  table { width:100%; border-collapse:collapse; } td { border-top:1px solid var(--line); padding:8px 6px; vertical-align:top; } tr:first-child td { border-top:0; } td:first-child { min-width:200px; }
  meter { width:72px; } .mermaid { text-align:center; } .entry { white-space:pre-wrap; font:13px/1.55 ui-monospace, monospace; margin:0 0 8px; }
  .legend-title { margin:16px 0 8px; font-weight:600; } .legend { list-style:none; margin:0 0 8px; padding:0; display:grid; grid-template-columns:repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap:8px 20px; font-size:15px; } .legend li { display:flex; gap:10px; align-items:center; } .legend svg { flex:none; }
  .path { margin:0; padding-left:24px; } .path .done { color:var(--muted); } .path .next b { color:var(--seen); }
</style></head>
<body><main>
  <p class="muted">${esc(name)} · ${t.sub}</p>
  <h1>${progress.length ? t.understood(done, progress.length) : `Unblackbox · ${esc(name)}`}</h1>
  ${progress.length ? `<div class="bar" aria-hidden="true">${progress.map((p) => `<i class="${p.state}"></i>`).join("")}</div>` : ""}
  <dl class="facts"><div><dt>${t.level}</dt><dd>${level}</dd></div><div><dt>${t.concepts}</dt><dd>${profile.conceptCount}</dd></div><div><dt>${t.due}</dt><dd>${profile.dueForReview.length}</dd></div></dl>
  ${whole}
  ${systems ? `<h2>${t.systems}</h2><ul class="systems">${systems}</ul>` : ""}
  ${cards ? `<h2>${t.cards}</h2><p class="muted">${t.cardsHow}</p>${cards}` : ""}
  ${pathHtml}
  ${diagrams ? `<h2>${t.diagrams}</h2>${diagrams}` : ""}
  <h2>${t.details}</h2><section class="card">${concepts ? `<table>${concepts}</table>` : `<p class="muted">${t.none}</p>`}</section>
  <details><summary>${t.journal}</summary><section class="card">${journal || `<p class="muted">${t.none}</p>`}</section></details>
  <p class="muted"><small>${t.updated} ${date(new Date())}</small></p>
</main>
${visuals.length || whole ? `<script type="module">
  import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
  mermaid.initialize({ flowchart: { curve: "linear", nodeSpacing: 36, rankSpacing: 34, padding: 8 }, startOnLoad: true, theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default", securityLevel: "strict" });
</script>` : ""}
</body></html>
`;
  const out = path.join(dirOf(root), "learning-map.html");
  await writeAtomic(out, html);
  return out;
}
