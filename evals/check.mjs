// Checks that every eval case is well-formed and that its files/ copy matches the example it came from,
// and that SKILL.md still agrees with the MCP server (tool names, guide headings, reference files, description length).
//   node evals/check.mjs          check (used in CI)
//   node evals/check.mjs --sync   copy the examples into each case's files/ again
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const casesDir = path.join(repo, "evals", "unblackbox");
const sources = JSON.parse(readFileSync(path.join(repo, "evals", "sources.json"), "utf8"));
const sync = process.argv.includes("--sync");
const errors = [];
const fail = (c, msg) => errors.push(`${c}: ${msg}`);
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

function listFiles(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(p, base) : [path.relative(base, p).split(path.sep).join("/")];
  }).sort();
}

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return null;
  const fields = Object.fromEntries(m[1].split("\n").map((l) => l.match(/^(\w+):\s*(.*)$/)).filter(Boolean).map((x) => [x[1], x[2].trim()]));
  return { fields, body: m[2].trim() };
}

const cases = readdirSync(casesDir).filter((d) => statSync(path.join(casesDir, d)).isDirectory()).sort();
for (const c of Object.keys(sources).filter((k) => !k.startsWith("_"))) if (!cases.includes(c)) fail(c, "listed in evals/sources.json but the case folder is missing");

for (const c of cases) {
  const dir = path.join(casesDir, c);
  const yamlPath = path.join(dir, "case.yaml");
  if (!existsSync(yamlPath)) { fail(c, "case.yaml is missing"); continue; }
  const yaml = read(yamlPath);
  if (yaml.match(/^name:\s*(\S+)/m)?.[1] !== c) fail(c, "case.yaml `name` must equal the folder name");
  if (!/^expected_outcome:/m.test(yaml)) fail(c, "case.yaml needs an expected_outcome");
  const scaffold = yaml.match(/scaffold_script:\s*(\S+)/)?.[1];
  if (scaffold && !existsSync(path.join(dir, scaffold))) fail(c, `scaffold script ${scaffold} is missing`);

  const prompt = existsSync(path.join(dir, "prompt.md")) ? frontmatter(read(path.join(dir, "prompt.md"))) : null;
  if (!prompt) fail(c, "prompt.md is missing or has no front matter");
  else {
    if (!prompt.body) fail(c, "prompt.md has no prompt text");
    if (!/unblackbox/.test(prompt.fields.tags ?? "")) fail(c, "prompt.md tags must include unblackbox");
  }

  const gradersDir = path.join(dir, "graders");
  const graders = existsSync(gradersDir) ? readdirSync(gradersDir).filter((f) => f.endsWith(".md")) : [];
  if (!graders.length) fail(c, "needs at least one grader in graders/");
  for (const g of graders) {
    const fm = frontmatter(read(path.join(gradersDir, g)));
    if (!fm) { fail(c, `grader ${g} has no front matter`); continue; }
    if (!fm.fields.type) fail(c, `grader ${g} has no type`);
    if (!fm.body) fail(c, `grader ${g} has no criterion text`);
  }

  const src = sources[c];
  if (!src) { fail(c, "add it to evals/sources.json (which example its files/ copy comes from)"); continue; }
  const srcDir = path.join(repo, src);
  const filesDir = path.join(dir, "files");
  if (sync) { rmSync(filesDir, { recursive: true, force: true }); cpSync(srcDir, filesDir, { recursive: true }); continue; }
  if (!existsSync(filesDir)) { fail(c, `files/ is missing (run: node evals/check.mjs --sync)`); continue; }
  const want = listFiles(srcDir), have = listFiles(filesDir);
  for (const f of want) if (!have.includes(f)) fail(c, `files/${f} is missing (copy of ${src}/${f})`);
  for (const f of have) if (!want.includes(f)) fail(c, `files/${f} is not in ${src}`);
  for (const f of want.filter((f) => have.includes(f))) if (read(path.join(srcDir, f)) !== read(path.join(filesDir, f))) fail(c, `files/${f} differs from ${src}/${f}`);
}

// The skill and the MCP server share one teaching text; check they still agree.
const skillDir = path.join(repo, "skills", "unblackbox");
const skillMd = read(path.join(skillDir, "SKILL.md"));
const skillFm = frontmatter(skillMd);
if (!skillFm) fail("SKILL.md", "has no front matter");
else {
  if (skillFm.fields.name !== "unblackbox") fail("SKILL.md", "front matter `name` must be unblackbox");
  const desc = skillFm.fields.description ?? "";
  if (!desc) fail("SKILL.md", "front matter needs a description");
  if ([...desc].length > 1024) fail("SKILL.md", `description is ${[...desc].length} characters; the Agent Skills limit is 1024`);
}
const refsDir = path.join(skillDir, "references");
const docs = [["SKILL.md", skillMd], ...readdirSync(refsDir).filter((f) => f.endsWith(".md")).map((f) => [`references/${f}`, read(path.join(refsDir, f))])];
for (const ref of new Set([...skillMd.matchAll(/references\/([\w-]+\.md)/g)].map((m) => m[1]))) {
  if (!existsSync(path.join(refsDir, ref))) fail("SKILL.md", `points to references/${ref}, which does not exist`);
}
const indexTs = read(path.join(repo, "mcp", "src", "index.ts"));
const tools = new Set([...indexTs.matchAll(/registerTool\("([a-z_]+)"/g)].map((m) => m[1]));
const toolLike = /`((?:start|follow|get|set|save|find|record|log|explain|list|scan|outline|export|open|reading|git|dependency)_[a-z_]+)`/g;
for (const [name, text] of docs) {
  for (const m of text.matchAll(toolLike)) if (!tools.has(m[1])) fail(name, `mentions MCP tool \`${m[1]}\`, which mcp/src/index.ts does not register`);
}
const guideTs = read(path.join(repo, "mcp", "src", "guide.ts"));
const headings = [...(guideTs.match(/GUIDE_HEADINGS = \[([\s\S]*?)\]/)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
if (!headings.length) fail("mcp/src/guide.ts", "GUIDE_HEADINGS not found");
for (const h of headings) if (!skillMd.split("\n").some((l) => l.startsWith(h))) fail("SKILL.md", `heading "${h}" is gone, but mcp/src/guide.ts builds its teaching guides from it`);

if (errors.length) {
  console.error(errors.map((e) => `✗ ${e}`).join("\n") + `\n\n${errors.length} problem(s). If an example changed on purpose, run: node evals/check.mjs --sync`);
  process.exit(1);
}
console.log(`✓ ${cases.length} eval cases ${sync ? "synced" : "OK"}; SKILL.md agrees with the MCP server (${tools.size} tools, ${headings.length} guide headings)`);
