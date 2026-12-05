// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { promises as fs } from "node:fs";
import path from "node:path";

export interface Concept {
  name: string;
  summary: string;
  files: string[];
  mastery: number;
  firstSeen: string;
  lastReviewed: string;
  nextReview: string;
  correct: number;
  incorrect: number;
}

export interface ConceptsFile {
  version: 1;
  level?: { value: number; updated: string; note?: string };
  preferences?: { detail: Detail; updated: string };
  concepts: Record<string, Concept>;
}

/** How much to say per reply: short = one main idea, about a minute to read, + a menu (default), normal, detailed = everything in chat. */
export type Detail = "short" | "normal" | "detailed";

const INTERVAL_DAYS = [1, 2, 4, 7, 14, 30];

export function conceptKey(name: string): string {
  return name.trim().toLowerCase().normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "concept";
}

function addDays(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
}

function dirOf(root: string) { return path.join(path.resolve(root), ".unblackbox"); }

async function ensureRoot(root: string) {
  const st = await fs.stat(path.resolve(root)).catch(() => null);
  if (!st?.isDirectory()) throw new Error(`Project directory not found: ${path.resolve(root)}`);
  await fs.mkdir(dirOf(root), { recursive: true });
}

export async function loadConcepts(root: string): Promise<ConceptsFile> {
  const file = path.join(dirOf(root), "concepts.json");
  let text: string;
  try { text = await fs.readFile(file, "utf8"); } catch { return { version: 1, concepts: {} }; }
  try {
    const data: ConceptsFile = { version: 1, concepts: {}, ...JSON.parse(text) };
    // Older versions dropped combining marks (Thai vowels and tone marks) from keys; re-key from the stored name.
    for (const [key, c] of Object.entries(data.concepts)) {
      const fresh = conceptKey(c.name ?? key);
      if (fresh !== key && !data.concepts[fresh]) { data.concepts[fresh] = c; delete data.concepts[key]; }
    }
    return data;
  } catch {
    // A broken file (e.g. a hand edit with a typo) must not be silently overwritten by the next save:
    // keep a copy next to it so nothing the learner recorded is lost.
    const backup = path.join(dirOf(root), `concepts.broken-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    await fs.copyFile(file, backup).catch(() => { /* best effort */ });
    return { version: 1, concepts: {} };
  }
}

async function saveConcepts(root: string, data: ConceptsFile) {
  await fs.writeFile(path.join(dirOf(root), "concepts.json"), JSON.stringify(data, null, 2) + "\n", "utf8");
}

async function appendJournal(root: string, heading: string, body: string) {
  const file = path.join(dirOf(root), "journal.md");
  const exists = await fs.stat(file).then(() => true, () => false);
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const header = exists ? "" : "# Unblackbox learning journal\n\nWhat I've learned about this project.\n";
  await fs.appendFile(file, `${header}\n## ${stamp} · ${heading}\n${body.trim()}\n`, "utf8");
}

export async function logLearning(root: string, input: { concept: string; summary: string; files?: string[]; kind?: "explained" | "note" }) {
  await ensureRoot(root);
  const data = await loadConcepts(root);
  const key = conceptKey(input.concept);
  const now = new Date().toISOString();
  const prev = data.concepts[key];
  data.concepts[key] = {
    name: input.concept,
    summary: input.summary,
    files: [...new Set([...(prev?.files ?? []), ...(input.files ?? [])])],
    mastery: prev?.mastery ?? 0,
    firstSeen: prev?.firstSeen ?? now,
    lastReviewed: prev?.lastReviewed ?? now,
    nextReview: prev?.nextReview ?? addDays(now, 1),
    correct: prev?.correct ?? 0,
    incorrect: prev?.incorrect ?? 0,
  };
  await saveConcepts(root, data);
  const filesLine = input.files?.length ? `\nFiles: ${input.files.map((f) => "`" + f + "`").join(", ")}` : "";
  await appendJournal(root, `${input.kind ?? "explained"} · ${input.concept}`, input.summary + filesLine);
  return { key, concept: data.concepts[key], isNew: !prev };
}

export async function recordQuiz(root: string, input: { concept: string; correct: boolean; question?: string; note?: string }) {
  await ensureRoot(root);
  const data = await loadConcepts(root);
  const key = conceptKey(input.concept);
  const now = new Date().toISOString();
  const c: Concept = data.concepts[key] ?? {
    name: input.concept, summary: "", files: [], mastery: 0, firstSeen: now, lastReviewed: now, nextReview: now, correct: 0, incorrect: 0,
  };
  c.mastery = Math.max(0, Math.min(5, c.mastery + (input.correct ? 1 : -1)));
  if (input.correct) c.correct++; else c.incorrect++;
  c.lastReviewed = now;
  c.nextReview = addDays(now, input.correct ? INTERVAL_DAYS[c.mastery] : 1);
  data.concepts[key] = c;
  await saveConcepts(root, data);
  const body = [input.question && `Q: ${input.question}`, input.note].filter(Boolean).join("\n") || (input.correct ? "correct" : "needs review");
  await appendJournal(root, `quiz · ${c.name} ${input.correct ? "✅" : "❌"}`, body);
  return { key, concept: c };
}

export async function setLevel(root: string, value: number, note?: string) {
  await ensureRoot(root);
  const data = await loadConcepts(root);
  const prev = data.level?.value;
  data.level = { value, updated: new Date().toISOString(), note };
  await saveConcepts(root, data);
  await appendJournal(root, `level · L${value}`, `${prev !== undefined ? `L${prev} → ` : ""}L${value}${note ? ` — ${note}` : ""}`);
  return data.level;
}

export async function setPreferences(root: string, detail: Detail) {
  await ensureRoot(root);
  const data = await loadConcepts(root);
  const prev = data.preferences?.detail;
  data.preferences = { detail, updated: new Date().toISOString() };
  await saveConcepts(root, data);
  await appendJournal(root, `preference · detail ${detail}`, `${prev ? `${prev} → ` : ""}${detail}`);
  return data.preferences;
}

/** Saves the full system map so the chat reply can stay short. */
export async function saveSystemMap(root: string, markdown: string, summary?: string) {
  await ensureRoot(root);
  const file = path.join(dirOf(root), "SYSTEM_MAP.md");
  await fs.writeFile(file, markdown.trim() + "\n", "utf8");
  await appendJournal(root, "system map saved", `${summary ? summary + "\n" : ""}Full map: \`.unblackbox/SYSTEM_MAP.md\``);
  return { path: file, bytes: Buffer.byteLength(markdown) };
}

export async function getProfile(root: string, recentEntries = 8) {
  const data = await loadConcepts(root);
  const now = Date.now();
  const list = Object.entries(data.concepts).map(([key, c]) => ({ key, ...c }));
  const due = list.filter((c) => new Date(c.nextReview).getTime() <= now).sort((a, b) => a.mastery - b.mastery);
  let recent: string[] = [];
  try {
    const txt = await fs.readFile(path.join(dirOf(root), "journal.md"), "utf8");
    recent = txt.split(/\n(?=## )/).filter((s) => s.startsWith("## ")).slice(-recentEntries);
  } catch { /* no journal */ }
  return {
    hasJournal: list.length > 0 || recent.length > 0,
    level: data.level ?? null,
    detail: data.preferences?.detail ?? "short",
    detailIsDefault: !data.preferences,
    conceptCount: list.length,
    averageMastery: list.length ? +(list.reduce((s, c) => s + c.mastery, 0) / list.length).toFixed(2) : null,
    dueForReview: due.map((c) => ({ key: c.key, name: c.name, mastery: c.mastery, files: c.files })),
    weakest: [...list].sort((a, b) => a.mastery - b.mastery).slice(0, 5).map((c) => ({ key: c.key, name: c.name, mastery: c.mastery })),
    concepts: list.map((c) => ({ key: c.key, name: c.name, mastery: c.mastery, summary: c.summary, files: c.files, nextReview: c.nextReview })),
    recentJournal: recent,
  };
}

/**
 * Self-explanation / teach-back: stores the learner's own explanation of a concept.
 * Their own words become the concept summary (more memorable than ours); the verdict
 * from the assistant adjusts mastery like a quiz answer.
 */
export async function recordTeachback(root: string, input: { concept: string; explanation: string; verdict: "solid" | "partial" | "misconception"; feedback?: string }) {
  await ensureRoot(root);
  const data = await loadConcepts(root);
  const key = conceptKey(input.concept);
  const now = new Date().toISOString();
  const c: Concept = data.concepts[key] ?? { name: input.concept, summary: "", files: [], mastery: 0, firstSeen: now, lastReviewed: now, nextReview: now, correct: 0, incorrect: 0 };
  const delta = input.verdict === "solid" ? 1 : input.verdict === "misconception" ? -1 : 0;
  c.mastery = Math.max(0, Math.min(5, c.mastery + delta));
  if (input.verdict === "solid") { c.correct++; c.summary = `(in my words) ${input.explanation}`; }
  if (input.verdict === "misconception") c.incorrect++;
  c.lastReviewed = now;
  c.nextReview = addDays(now, input.verdict === "solid" ? INTERVAL_DAYS[c.mastery] : 1);
  data.concepts[key] = c;
  await saveConcepts(root, data);
  const icon = { solid: "✅", partial: "🟡", misconception: "❌" }[input.verdict];
  await appendJournal(root, `teach-back · ${c.name} ${icon}`, `"${input.explanation}"${input.feedback ? `\nFeedback: ${input.feedback}` : ""}`);
  return { key, concept: c };
}

/** Compiles everything learned into one Markdown study guide: .unblackbox/STUDY_GUIDE.md */
export async function exportStudyGuide(root: string) {
  const abs = path.resolve(root);
  const data = await loadConcepts(root);
  let visuals: Array<{ title: string; caption: string; mermaid: string }> = [];
  try { visuals = JSON.parse(await fs.readFile(path.join(dirOf(root), "visuals.json"), "utf8")).visuals ?? []; } catch { /* none */ }
  let journal = "";
  try { journal = await fs.readFile(path.join(dirOf(root), "journal.md"), "utf8"); } catch { /* none */ }
  const concepts = Object.values(data.concepts).sort((a, b) => a.mastery - b.mastery);
  if (!concepts.length && !visuals.length) throw new Error("Nothing to export yet: log some concepts or diagrams first.");
  const now = Date.now();
  const md: string[] = [
    `# Study guide · ${path.basename(abs)}`, "",
    `_Generated by Unblackbox on ${new Date().toISOString().slice(0, 10)}._`, "",
    `**Comprehension level:** ${data.level ? `L${data.level.value}${data.level.note ? ` — ${data.level.note}` : ""}` : "not assessed"}  `,
    `**Concepts:** ${concepts.length} · **Due for review:** ${concepts.filter((c) => new Date(c.nextReview).getTime() <= now).length}`, "",
  ];
  if (visuals.length) {
    md.push("## Diagrams", "");
    for (const v of visuals) md.push(`### ${v.title}`, "", v.caption, "", "```mermaid", v.mermaid, "```", "");
  }
  if (concepts.length) {
    md.push("## Concepts (weakest first)", "", "| Concept | Mastery | Where | Next review |", "|---|---|---|---|");
    for (const c of concepts) md.push(`| **${c.name}** — ${c.summary.replace(/\|/g, "/").replace(/\n/g, " ")} | ${"●".repeat(c.mastery)}${"○".repeat(5 - c.mastery)} | ${c.files.map((f) => "`" + f + "`").join(", ")} | ${c.nextReview.slice(0, 10)} |`);
    md.push("", "## Self-test", "", "Cover the table above and try to explain each concept out loud, pointing at the file where it lives.", "");
    for (const c of concepts.slice(0, 8)) md.push(`- [ ] ${c.name}: what does it do in this project, and what breaks without it?`);
    md.push("");
  }
  if (journal) md.push("## Journal", "", journal.replace(/^# .*\n/, "").trim(), "");
  const out = path.join(dirOf(root), "STUDY_GUIDE.md");
  await fs.mkdir(dirOf(root), { recursive: true });
  await fs.writeFile(out, md.join("\n"), "utf8");
  return { path: out, concepts: concepts.length, diagrams: visuals.length };
}
