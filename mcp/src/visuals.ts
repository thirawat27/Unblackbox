// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { promises as fs } from "node:fs";
import path from "node:path";
import { conceptKey, getProfile } from "./journal.js";
import { backupIfBroken, writeAtomic } from "./store.js";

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

/** Renders .unblackbox/learning-map.html: diagrams + concepts (with mastery bars) + recent journal. */
export async function buildLearningMap(root: string): Promise<string> {
  const visuals = await loadVisuals(root);
  const profile = await getProfile(root, 15);
  const name = path.basename(path.resolve(root));
  const bar = (m: number) => `<span class="bar"><span style="width:${(m / 5) * 100}%"></span></span> ${m}/5`;
  const diagrams = visuals.map((v) => `
    <section class="card">
      <h2>${esc(v.title)} <small>${esc(v.kind)}</small></h2>
      <p class="caption">${esc(v.caption)}</p>
      <pre class="mermaid">${esc(v.mermaid)}</pre>
      ${v.files.length ? `<p class="files">${v.files.map((f) => `<code>${esc(f)}</code>`).join(" ")}</p>` : ""}
    </section>`).join("\n");
  const concepts = profile.concepts.sort((a, b) => a.mastery - b.mastery).map((c) => `
      <tr><td><b>${esc(c.name)}</b><br><small>${esc(c.summary)}</small></td><td>${bar(c.mastery)}<br><small>depth: ${esc(c.depth ?? "–")}</small></td>
      <td>${c.files.map((f) => `<code>${esc(f)}</code>`).join("<br>")}</td>
      <td>${new Date(c.nextReview) <= new Date() ? "⏰ due now" : new Date(c.nextReview).toLocaleDateString()}</td></tr>`).join("");
  const journal = profile.recentJournal.slice().reverse().map((e) => `<pre class="entry">${esc(e)}</pre>`).join("");
  const pathHtml = profile.path ? `<section class="card"><h2>🧭 Learning path <small>${profile.path.pathDone}/${profile.path.pathTotal} · ${esc(profile.path.goal)}</small></h2><ol class="path">${profile.path.steps.map((st) =>
      `<li class="${st.done ? "done" : st === profile.path!.nextStep ? "next" : ""}">${st.done ? "✅" : st === profile.path!.nextStep ? "👉" : "⬜"} <b>${esc(st.title)}</b> <small>${esc(st.concept)} · ${esc(st.stage)}</small></li>`).join("")}</ol></section>` : "";
  const level = profile.level ? `L${profile.level.value}${profile.level.note ? ` — ${esc(profile.level.note)}` : ""}` : "not assessed yet";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unblackbox · ${esc(name)}</title>
<style>
  :root { --bg:#f7f7f5; --card:#fff; --ink:#1d1d1f; --muted:#6b6b70; --accent:#3b6ef5; --line:#e4e4e7; }
  @media (prefers-color-scheme: dark) { :root { --bg:#151517; --card:#1f1f22; --ink:#ececf0; --muted:#9a9aa3; --line:#2e2e33; } }
  body { margin:0; font:15px/1.6 system-ui, "Noto Sans Thai", sans-serif; background:var(--bg); color:var(--ink); }
  main { max-width: 1040px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { margin: 0 0 4px; font-size: 26px; } h2 { font-size: 18px; margin: 0 0 6px; } h2 small { color:var(--muted); font-weight:400; font-size:13px; }
  .sub { color: var(--muted); margin-bottom: 24px; }
  .stats { display:flex; gap:12px; flex-wrap:wrap; margin-bottom: 24px; }
  .stat { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px 16px; }
  .stat b { display:block; font-size:20px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:18px 20px; margin-bottom:18px; }
  .caption { color: var(--muted); margin: 0 0 8px; }
  .mermaid { background: transparent; text-align:center; }
  .files code, td code { font-size: 12px; background: var(--bg); padding: 1px 5px; border-radius: 4px; }
  table { width:100%; border-collapse: collapse; } td { border-top:1px solid var(--line); padding:8px 6px; vertical-align: top; }
  .bar { display:inline-block; width:80px; height:8px; background:var(--line); border-radius:4px; overflow:hidden; vertical-align:middle; }
  .bar span { display:block; height:100%; background:var(--accent); }
  .entry { white-space: pre-wrap; font: 13px/1.5 ui-monospace, monospace; background:var(--bg); padding:8px 10px; border-radius:8px; }
  .empty { color: var(--muted); font-style: italic; }
  .path { margin: 0; padding-left: 20px; } .path li { padding: 3px 0; } .path li.done { color: var(--muted); } .path li.next b { color: var(--accent); }
</style></head>
<body><main>
  <h1>🧠 Unblackbox · ${esc(name)}</h1>
  <div class="sub">Visual learning map for this project · updated ${new Date().toLocaleString()}</div>
  <div class="stats">
    <div class="stat">Comprehension level<b>${level}</b></div>
    <div class="stat">Concepts<b>${profile.conceptCount}</b></div>
    <div class="stat">Average mastery<b>${profile.averageMastery ?? "–"}/5</b></div>
    <div class="stat">Due for review<b>${profile.dueForReview.length}</b></div>
  </div>
  ${pathHtml}
  <h2 style="margin:28px 0 12px">🗺️ Diagrams</h2>
  ${diagrams || `<p class="empty">No diagrams yet</p>`}
  <section class="card"><h2>📚 Concepts</h2>
    ${concepts ? `<table>${concepts}</table>` : `<p class="empty">No concepts logged yet</p>`}</section>
  <section class="card"><h2>📝 Recent journal</h2>${journal || `<p class="empty">No journal entries yet</p>`}</section>
</main>
<script type="module">
  import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
  mermaid.initialize({ startOnLoad: true, theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default", securityLevel: "strict" });
</script>
</body></html>
`;
  const out = path.join(dirOf(root), "learning-map.html");
  await writeAtomic(out, html);
  return out;
}
