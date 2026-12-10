// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { safeProjectFile } from "./paths.js";
import { backupIfBroken, writeAtomic } from "./store.js";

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
  /** Deepest stage of the depth ladder the learner has shown (by passing a check), if any. */
  depth?: Stage;
  /** Wrong mental models seen in this learner's answers and not yet shown to be fixed, e.g. "thinks the browser checks the password". */
  misconceptions?: Misconception[];
  /** Fingerprint of each file when the learner last proved or was shown this, to notice when the AI has changed it since. */
  seenFiles?: Record<string, string>;
}

export interface Misconception { text: string; seen: string }

/** How well the learner's confidence (1-5) matches whether they were right. */
export interface Calibration { rated: number; confidentWrong: number; unsureRight: number }

/**
 * Depth ladder: how far down one concept the learner has gone.
 * what = what it does here · how = how it works, in the real code · why = why it is built this way, trade-offs ·
 * transfer = the general principle, applied to a new case · make = they wrote or fixed it themselves.
 */
export const STAGES = ["what", "how", "why", "transfer", "make"] as const;
export type Stage = typeof STAGES[number];
const rank = (s?: Stage) => (s ? STAGES.indexOf(s) : -1);

/** Owner: wants to run and steer the app. Programmer: wants to understand code deeply and write it. */
export type Goal = "owner" | "programmer";

export interface PathStep { concept: string; stage: Stage; title: string; why?: string; files?: string[]; check?: string }
export interface LearningPath { goal: string; target?: string; updated: string; steps: PathStep[] }

export interface ConceptsFile {
  version: 1;
  level?: { value: number; updated: string; note?: string };
  preferences?: { detail?: Detail; goal?: Goal; updated: string };
  path?: LearningPath;
  calibration?: Calibration;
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

/** Short hash of a project file's text; line endings don't count. null if it is gone or outside the project. */
async function fingerprint(root: string, file: string): Promise<string | null> {
  try { return createHash("sha256").update((await fs.readFile(await safeProjectFile(root, file), "utf8")).replace(/\r\n/g, "\n")).digest("hex").slice(0, 12); } catch { return null; }
}
const bare = (file: string) => file.replace(/\\/g, "/").replace(/^\.\//, "").replace(/:\d+(-\d+)?$/, "");

/** Remembers how the concept's files look now: call when the learner has just seen or proved it. */
async function rememberFiles(root: string, c: Concept) {
  const seen: Record<string, string> = {};
  for (const f of new Set(c.files.map(bare))) { const h = await fingerprint(root, f); if (h) seen[f] = h; }
  if (Object.keys(seen).length) c.seenFiles = seen; else delete c.seenFiles;
}

/** Files of a concept whose text changed (or that were removed) since the learner last saw it. */
export async function staleFiles(root: string, c: Concept): Promise<string[]> {
  const out: string[] = [];
  for (const [f, hash] of Object.entries(c.seenFiles ?? {})) if (await fingerprint(root, f) !== hash) out.push(f);
  return out;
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
    // Reading never writes: saveConcepts keeps a copy of the broken file before replacing it.
    return { version: 1, concepts: {} };
  }
}

async function saveConcepts(root: string, data: ConceptsFile) {
  const file = path.join(dirOf(root), "concepts.json");
  await backupIfBroken(file);
  await writeAtomic(file, JSON.stringify(data, null, 2) + "\n");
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
    // Keep what earlier checks proved (depth, open misconceptions): explaining a concept again must not erase progress.
    ...prev,
    name: input.concept,
    summary: (input.kind === "note" && data.concepts[key]?.summary) || input.summary, // a note goes to the journal, it never replaces the explanation
    files: [...new Set([...(prev?.files ?? []), ...(input.files ?? [])])],
    mastery: prev?.mastery ?? 0,
    firstSeen: prev?.firstSeen ?? now,
    lastReviewed: prev?.lastReviewed ?? now,
    nextReview: prev?.nextReview ?? addDays(now, 1),
    correct: prev?.correct ?? 0,
    incorrect: prev?.incorrect ?? 0,
  };
  // a note adds a remark; only an explanation means they have seen the code as it is now
  if (input.kind !== "note") await rememberFiles(root, data.concepts[key]);
  await saveConcepts(root, data);
  const filesLine = input.files?.length ? `\nFiles: ${input.files.map((f) => "`" + f + "`").join(", ")}` : "";
  await appendJournal(root, `${input.kind ?? "explained"} · ${input.concept}`, input.summary + filesLine);
  return { key, concept: data.concepts[key], isNew: !prev };
}

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Adds a newly seen wrong mental model and/or removes one the learner has now shown is fixed. Keeps the 5 most recent. */
function updateMisconceptions(c: Concept, now: string, seen?: string, fixed?: string) {
  let list = c.misconceptions ?? [];
  if (fixed?.trim()) list = list.filter((m) => !sameText(m.text, fixed));
  if (seen?.trim()) list = [...list.filter((m) => !sameText(m.text, seen)), { text: seen.trim(), seen: now }].slice(-5);
  if (list.length) c.misconceptions = list; else delete c.misconceptions;
}

/** Confident (4-5) but wrong is the illusion of understanding; unsure (1-2) but right is knowledge they don't trust yet. */
function updateCalibration(data: ConceptsFile, correct: boolean, confidence?: number) {
  if (confidence === undefined) return;
  const cal = data.calibration ?? { rated: 0, confidentWrong: 0, unsureRight: 0 };
  cal.rated++;
  if (confidence >= 4 && !correct) cal.confidentWrong++;
  if (confidence <= 2 && correct) cal.unsureRight++;
  data.calibration = cal;
}

/** A plain reading of the calibration counts, so the teacher knows which way to lean. Needs at least 4 rated answers. */
export function calibrationTendency(cal?: Calibration): "not enough data" | "overconfident" | "underconfident" | "well calibrated" {
  if (!cal || cal.rated < 4) return "not enough data";
  if (cal.confidentWrong / cal.rated >= 0.25) return "overconfident";
  if (cal.unsureRight / cal.rated >= 0.25) return "underconfident";
  return "well calibrated";
}

export async function recordQuiz(root: string, input: { concept: string; correct: boolean; question?: string; note?: string; stage?: Stage; confidence?: number; misconception?: string; fixedMisconception?: string }) {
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
  if (input.correct && rank(input.stage) > rank(c.depth)) c.depth = input.stage;
  updateMisconceptions(c, now, input.misconception, input.fixedMisconception);
  updateCalibration(data, input.correct, input.confidence);
  if (input.correct && !c.seenFiles) await rememberFiles(root, c);
  data.concepts[key] = c;
  await saveConcepts(root, data);
  const body = [
    input.question && `Q: ${input.question}`,
    input.note,
    input.confidence !== undefined && `Confidence: ${input.confidence}/5`,
    input.misconception && `Misconception: ${input.misconception}`,
    input.fixedMisconception && `Fixed: ${input.fixedMisconception}`,
  ].filter(Boolean).join("\n") || (input.correct ? "correct" : "needs review");
  await appendJournal(root, `quiz · ${c.name}${input.stage ? ` (${input.stage})` : ""} ${input.correct ? "✅" : "❌"}`, body);
  return { key, concept: c, calibration: calibrationTendency(data.calibration), ...pathProgress(data) };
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

export async function setPreferences(root: string, input: { detail?: Detail; goal?: Goal }) {
  if (!input.detail && !input.goal) throw new Error("Give detail, goal or both.");
  await ensureRoot(root);
  const data = await loadConcepts(root);
  const prev: Partial<NonNullable<ConceptsFile["preferences"]>> = data.preferences ?? {};
  data.preferences = { ...prev, ...(input.detail && { detail: input.detail }), ...(input.goal && { goal: input.goal }), updated: new Date().toISOString() };
  await saveConcepts(root, data);
  const changes = [
    input.detail && `detail ${prev.detail ? `${prev.detail} → ` : ""}${input.detail}`,
    input.goal && `goal ${prev.goal ? `${prev.goal} → ` : ""}${input.goal}`,
  ].filter(Boolean).join(", ");
  await appendJournal(root, `preference · ${changes}`, changes);
  return data.preferences;
}

/** Progress along the saved learning path: a step is done once its concept reached the step's stage. */
function pathProgress(data: ConceptsFile) {
  const steps = (data.path?.steps ?? []).map((st, i) => {
    const depth = data.concepts[conceptKey(st.concept)]?.depth;
    return { n: i + 1, ...st, done: rank(depth) >= rank(st.stage), reached: depth ?? null };
  });
  const next = steps.find((st) => !st.done) ?? null;
  return { pathDone: steps.filter((st) => st.done).length, pathTotal: steps.length, nextStep: next, steps };
}

/** Saves an ordered learning path built from this project, plus a readable LEARNING_PATH.md. */
export async function saveLearningPath(root: string, input: { goal: string; target?: string; steps: PathStep[] }) {
  if (!input.steps.length) throw new Error("A learning path needs at least one step.");
  await ensureRoot(root);
  const data = await loadConcepts(root);
  data.path = { goal: input.goal, target: input.target, updated: new Date().toISOString(), steps: input.steps };
  await saveConcepts(root, data);
  const prog = pathProgress(data);
  const md = [
    `# Learning path`, "", `**Goal:** ${input.goal}`, ...(input.target ? [`**Target:** ${input.target}`] : []), "",
    "Each step goes one level deeper on one idea: what → how → why → transfer → make. A step is done when you pass its check, not when you have read it.", "",
    ...prog.steps.map((st) => `${st.done ? "- [x]" : "- [ ]"} **${st.n}. ${st.title}** · ${st.concept} (${st.stage})${st.why ? ` — ${st.why}` : ""}${st.files?.length ? `  
  Files: ${st.files.map((f) => "`" + f + "`").join(", ")}` : ""}${st.check ? `  
  Check: ${st.check}` : ""}`),
    "",
  ].join("\n");
  const file = path.join(dirOf(root), "LEARNING_PATH.md");
  await writeAtomic(file, md);
  await appendJournal(root, `path · ${input.steps.length} steps`, `${input.goal}${input.target ? ` → ${input.target}` : ""}`);
  return { path: file, ...prog };
}

/** Saves the full system map so the chat reply can stay short. */
export async function saveSystemMap(root: string, markdown: string, summary?: string) {
  await ensureRoot(root);
  const file = path.join(dirOf(root), "SYSTEM_MAP.md");
  await writeAtomic(file, markdown.trim() + "\n");
  await appendJournal(root, "system map saved", `${summary ? summary + "\n" : ""}Full map: \`.unblackbox/SYSTEM_MAP.md\``);
  return { path: file, bytes: Buffer.byteLength(markdown) };
}

export async function getProfile(root: string, recentEntries = 8) {
  const data = await loadConcepts(root);
  const now = Date.now();
  const list = Object.entries(data.concepts).map(([key, c]) => ({ key, ...c }));
  // Due concepts with an open misconception come first: a wrong model left in place spreads into everything built on it.
  const open = (c: Concept) => c.misconceptions?.length ?? 0;
  const due = list.filter((c) => new Date(c.nextReview).getTime() <= now).sort((a, b) => (open(b) > 0 ? 1 : 0) - (open(a) > 0 ? 1 : 0) || a.mastery - b.mastery);
  let recent: string[] = [];
  try {
    const txt = await fs.readFile(path.join(dirOf(root), "journal.md"), "utf8");
    recent = txt.split(/\n(?=## )/).filter((s) => s.startsWith("## ")).slice(-recentEntries);
  } catch { /* no journal */ }
  return {
    hasJournal: list.length > 0 || recent.length > 0,
    level: data.level ?? null,
    detail: data.preferences?.detail ?? "short",
    detailIsDefault: !data.preferences?.detail,
    goal: data.preferences?.goal ?? null,
    path: data.path ? { goal: data.path.goal, target: data.path.target ?? null, ...pathProgress(data) } : null,
    conceptCount: list.length,
    averageMastery: list.length ? +(list.reduce((s, c) => s + c.mastery, 0) / list.length).toFixed(2) : null,
    dueForReview: due.map((c) => ({ key: c.key, name: c.name, mastery: c.mastery, files: c.files, misconceptions: (c.misconceptions ?? []).map((m) => m.text) })),
    weakest: [...list].sort((a, b) => a.mastery - b.mastery).slice(0, 5).map((c) => ({ key: c.key, name: c.name, mastery: c.mastery })),
    openMisconceptions: list.flatMap((c) => (c.misconceptions ?? []).map((m) => ({ concept: c.name, text: m.text, seen: m.seen }))),
    calibration: { ...(data.calibration ?? { rated: 0, confidentWrong: 0, unsureRight: 0 }), tendency: calibrationTendency(data.calibration) },
    concepts: list.map((c) => ({ key: c.key, name: c.name, mastery: c.mastery, depth: c.depth ?? null, summary: c.summary, files: c.files, nextReview: c.nextReview })),
    recentJournal: recent,
  };
}

/**
 * Self-explanation / teach-back: stores the learner's own explanation of a concept.
 * Their own words become the concept summary (more memorable than ours); the verdict
 * from the assistant adjusts mastery like a quiz answer.
 */
export async function recordTeachback(root: string, input: { concept: string; explanation: string; verdict: "solid" | "partial" | "misconception"; feedback?: string; stage?: Stage; misconception?: string; fixedMisconception?: string }) {
  await ensureRoot(root);
  const data = await loadConcepts(root);
  const key = conceptKey(input.concept);
  const now = new Date().toISOString();
  const c: Concept = data.concepts[key] ?? { name: input.concept, summary: "", files: [], mastery: 0, firstSeen: now, lastReviewed: now, nextReview: now, correct: 0, incorrect: 0 };
  const delta = input.verdict === "solid" ? 1 : input.verdict === "misconception" ? -1 : 0;
  c.mastery = Math.max(0, Math.min(5, c.mastery + delta));
  if (input.verdict === "solid") { c.correct++; c.summary = `(in my words) ${input.explanation}`; if (!c.seenFiles) await rememberFiles(root, c); }
  if (input.verdict === "misconception") c.incorrect++;
  c.lastReviewed = now;
  c.nextReview = addDays(now, input.verdict === "solid" ? INTERVAL_DAYS[c.mastery] : 1);
  if (input.verdict === "solid" && rank(input.stage) > rank(c.depth)) c.depth = input.stage;
  updateMisconceptions(c, now, input.misconception, input.fixedMisconception);
  data.concepts[key] = c;
  await saveConcepts(root, data);
  const icon = { solid: "✅", partial: "🟡", misconception: "❌" }[input.verdict];
  const extra = [input.feedback && `Feedback: ${input.feedback}`, input.misconception && `Misconception: ${input.misconception}`, input.fixedMisconception && `Fixed: ${input.fixedMisconception}`].filter(Boolean);
  await appendJournal(root, `teach-back · ${c.name} ${icon}`, [`"${input.explanation}"`, ...extra].join("\n"));
  return { key, concept: c, ...pathProgress(data) };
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
    md.push("## Concepts (weakest first)", "", "| Concept | Mastery | Depth | Where | Next review |", "|---|---|---|---|---|");
    for (const c of concepts) md.push(`| **${c.name}** — ${c.summary.replace(/\|/g, "/").replace(/\n/g, " ")} | ${"●".repeat(c.mastery)}${"○".repeat(5 - c.mastery)} | ${c.depth ?? "–"} | ${c.files.map((f) => "`" + f + "`").join(", ")} | ${c.nextReview.slice(0, 10)} |`);
    const wrong = concepts.flatMap((c) => (c.misconceptions ?? []).map((m) => `- **${c.name}:** ${m.text}`));
    if (wrong.length) md.push("", "## Ideas to double-check", "", "Things your answers suggested that the code doesn't do. Check each one against the file before trusting it.", "", ...wrong);
    md.push("", "## Self-test", "", "Cover the table above and try to explain each concept out loud, pointing at the file where it lives.", "");
    for (const c of concepts.slice(0, 8)) md.push(`- [ ] ${c.name}: what does it do in this project, and what breaks without it?`);
    md.push("");
  }
  if (journal) md.push("## Journal", "", journal.replace(/^# .*\n/, "").trim(), "");
  const out = path.join(dirOf(root), "STUDY_GUIDE.md");
  await fs.mkdir(dirOf(root), { recursive: true });
  await writeAtomic(out, md.join("\n"));
  return { path: out, concepts: concepts.length, diagrams: visuals.length };
}
