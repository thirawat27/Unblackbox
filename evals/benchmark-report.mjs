// Writes a readable benchmark.md (UTF-8) from a skill-creator benchmark.json.
//   node evals/benchmark-report.mjs <iteration-dir> [--model <id>] [--baseline-label <text>] [--skill-label <text>]
// Unlike the summary table alone, it shows per-eval and per-assertion results, says which assertions
// can't tell the versions apart, flags grades with no quoted evidence, and warns when the sample is too small.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const dir = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
if (!dir) { console.error("usage: node evals/benchmark-report.mjs <iteration-dir> [--model <id>] [--baseline-label <text>] [--skill-label <text>]"); process.exit(2); }
const benchPath = path.join(dir, "benchmark.json");
if (!existsSync(benchPath)) { console.error(`no benchmark.json in ${dir}`); process.exit(2); }
const bench = JSON.parse(readFileSync(benchPath, "utf8"));
const meta = bench.metadata ?? {};
const runs = bench.runs ?? [];

const isPlaceholder = (v) => !v || /^<.*>$/.test(String(v));
const model = opt("--model") ?? (isPlaceholder(meta.executor_model) ? "not recorded" : meta.executor_model);
const configs = [...new Set(runs.map((r) => r.configuration))].sort((a, b) => (a === "with_skill" ? -1 : b === "with_skill" ? 1 : 0));
if (configs.length !== 2) { console.error(`expected 2 configurations, found: ${configs.join(", ") || "none"}`); process.exit(2); }
const [cur, base] = configs;
const label = { [cur]: opt("--skill-label") ?? cur, [base]: opt("--baseline-label") ?? base };

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
const sd = (xs) => { if (xs.length < 2) return 0; const m = mean(xs); return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)); };
const pct = (x) => `${Math.round(x * 100)}%`;
const signed = (x, digits = 0) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(digits)}`;
const int = (x) => Math.round(x).toLocaleString("en-US");

const evals = [...new Set(runs.map((r) => r.eval_name ?? String(r.eval_id)))];
const of = (cfg, ev) => runs.filter((r) => r.configuration === cfg && (ev === undefined || (r.eval_name ?? String(r.eval_id)) === ev));
const perConfigRuns = Math.min(...configs.flatMap((c) => evals.map((e) => of(c, e).length)));

const casesDir = path.join(repo, "evals", "unblackbox");
const totalCases = existsSync(casesDir) ? readdirSync(casesDir).filter((d) => statSync(path.join(casesDir, d)).isDirectory()).length : null;

const stat = (cfg, pick) => { const xs = of(cfg).map(pick).filter((x) => typeof x === "number"); return { m: mean(xs), s: sd(xs), n: xs.length }; };
const pr = { [cur]: stat(cur, (r) => r.result.pass_rate), [base]: stat(base, (r) => r.result.pass_rate) };
const tm = { [cur]: stat(cur, (r) => r.result.time_seconds), [base]: stat(base, (r) => r.result.time_seconds) };
const tk = { [cur]: stat(cur, (r) => r.result.tokens), [base]: stat(base, (r) => r.result.tokens) };
const spreadWord = perConfigRuns < 2 ? "spread across evals" : "sd across runs";

const md = [];
md.push(`# Skill benchmark: ${meta.skill_name ?? "skill"}`, "");
md.push(`- **Compared:** ${label[cur]} vs ${label[base]}`);
md.push(`- **Executor model:** ${model}`);
md.push(`- **Date:** ${meta.timestamp ?? "not recorded"}`);
md.push(`- **Evals run:** ${evals.length}${totalCases ? ` of ${totalCases} cases in evals/unblackbox` : ""} (${evals.join(", ")})`);
md.push(`- **Runs per eval and configuration:** ${perConfigRuns}`, "");

const warnings = [];
if (perConfigRuns < 3) warnings.push(`Only ${perConfigRuns} run per eval and configuration. Model output varies from run to run, so differences of a few points can be noise; run each eval 3 or more times before trusting them.${perConfigRuns < 2 ? " With one run, the ± values below are the spread between different evals, not run-to-run noise." : ""}`);
if (totalCases && evals.length < totalCases) warnings.push(`${totalCases - evals.length} of ${totalCases} eval cases were not run, so this says nothing about the behaviours only they test.`);
if (model === "not recorded") warnings.push("The executor model was not recorded, so this result can't be compared fairly with runs on another model. Pass --model next time.");
if (warnings.length) md.push(...warnings.map((w) => `> ⚠️ ${w}`), "");

md.push("## Summary", "", `| Metric | ${label[cur]} | ${label[base]} | Difference |`, "|---|---|---|---|");
md.push(`| Pass rate | ${pct(pr[cur].m)} (± ${pct(pr[cur].s)} ${spreadWord}) | ${pct(pr[base].m)} (± ${pct(pr[base].s)}) | ${signed((pr[cur].m - pr[base].m) * 100, 1)} points |`);
md.push(`| Time per run | ${tm[cur].m.toFixed(1)} s (± ${tm[cur].s.toFixed(1)}) | ${tm[base].m.toFixed(1)} s (± ${tm[base].s.toFixed(1)}) | ${signed(tm[cur].m - tm[base].m, 1)} s |`);
md.push(`| Tokens per run | ${int(tk[cur].m)} (± ${int(tk[cur].s)}) | ${int(tk[base].m)} (± ${int(tk[base].s)}) | ${tk[cur].m >= tk[base].m ? "+" : "−"}${int(Math.abs(tk[cur].m - tk[base].m))} (${signed(((tk[cur].m - tk[base].m) / (tk[base].m || 1)) * 100, 1)}%) |`, "");

md.push("## Per eval", "", `| Eval | ${label[cur]} | ${label[base]} | Difference |`, "|---|---|---|---|");
const cell = (rs) => { const p = mean(rs.map((r) => r.result.passed)), t = mean(rs.map((r) => r.result.total)); return { text: `${+p.toFixed(1)}/${+t.toFixed(1)} (${pct(p / (t || 1))})`, rate: p / (t || 1) }; };
for (const ev of evals) { const a = cell(of(cur, ev)), b = cell(of(base, ev)); md.push(`| ${ev} | ${a.text} | ${b.text} | ${signed((a.rate - b.rate) * 100)} points |`); }
md.push("");

// Per assertion: which ones actually tell the two versions apart.
const rows = [];
let sameBoth = 0, weak = 0, graded = 0;
for (const ev of evals) {
  const texts = [...new Set(of(cur, ev).concat(of(base, ev)).flatMap((r) => (r.expectations ?? []).map((e) => e.text)))];
  for (const text of texts) {
    const rate = (cfg) => { const es = of(cfg, ev).flatMap((r) => (r.expectations ?? []).filter((e) => e.text === text)); return es.length ? mean(es.map((e) => (e.passed ? 1 : 0))) : null; };
    const a = rate(cur), b = rate(base);
    if (a === null || b === null) continue;
    let note;
    if (a > b) note = "better"; else if (a < b) note = "**worse**"; else if (a === 0) note = "fails in both"; else { sameBoth++; continue; }
    rows.push(`| ${ev} | ${text.replace(/\|/g, "/").slice(0, 160)}${text.length > 160 ? "…" : ""} | ${pct(a)} | ${pct(b)} | ${note} |`);
  }
  for (const r of of(cur, ev).concat(of(base, ev))) for (const e of r.expectations ?? []) { graded++; if (!e.evidence || /^checked against [^:]+: (met|not met)\.?$/i.test(e.evidence.trim())) weak++; }
}
md.push("## Assertions that differ", "");
if (rows.length) md.push(`| Eval | Assertion | ${label[cur]} | ${label[base]} | Note |`, "|---|---|---|---|---|", ...rows, "");
else md.push("No assertion differs between the two versions.", "");
if (sameBoth) md.push(`${sameBoth} assertion(s) passed equally in both versions. They guard against regressions but don't show that either version is better; consider making them harder.`, "");
if (weak) md.push(`> ⚠️ ${weak} of ${graded} grades have no quoted evidence (for example "Checked against reply.md: met"). A grade without a quote from the output can't be checked by a reader; ask the grader to quote the passage it relied on.`, "");

if (Array.isArray(bench.notes) && bench.notes.length) md.push("## Analyst notes", "", ...bench.notes.map((n) => `- ${n}`), "");

const out = path.join(dir, "benchmark.md");
writeFileSync(out, md.join("\n"), "utf8");
console.log(`wrote ${out}`);
