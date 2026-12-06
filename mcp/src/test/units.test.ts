// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// Unit tests for the journal (spaced repetition), manifest readers, data-model parsers and path safety.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { conceptKey, getProfile, loadConcepts, logLearning, recordQuiz, recordTeachback, saveLearningPath, setLevel, setPreferences } from "../journal.js";
import { readPackages } from "../manifests.js";
import { erMermaid, parsePrisma, parsePythonModels, parseSql } from "../datamodel.js";
import { projectRelative, safeProjectFile } from "../paths.js";

const tmp = (name: string) => mkdtempSync(path.join(os.tmpdir(), `unblackbox-${name}-`));
const DAY = 86_400_000;
const daysUntil = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / DAY);

test("journal: concept keys", () => {
  assert.equal(conceptKey("  Middleware "), "middleware");
  assert.equal(conceptKey("JWT / tokens!"), "jwt-tokens");
  assert.equal(conceptKey("การยืนยันตัวตน"), "การยืนยันตัวตน");
  assert.equal(conceptKey("???"), "concept");
});

test("journal: spaced repetition schedule", async () => {
  const dir = tmp("sr");
  const first = await logLearning(dir, { concept: "Middleware", summary: "runs before routes", files: ["a.js"] });
  assert.equal(first.isNew, true);
  assert.equal(first.concept.mastery, 0);
  assert.equal(daysUntil(first.concept.nextReview), 1);

  const again = await logLearning(dir, { concept: "middleware", summary: "updated", files: ["b.js", "a.js"] });
  assert.equal(again.isNew, false);
  assert.deepEqual(again.concept.files, ["a.js", "b.js"]);

  // each correct answer raises mastery and pushes the next review further out
  const gaps: number[] = [];
  for (let i = 0; i < 6; i++) gaps.push(daysUntil((await recordQuiz(dir, { concept: "Middleware", correct: true })).concept.nextReview));
  assert.deepEqual(gaps, [2, 4, 7, 14, 30, 30], "intervals follow 1-2-4-7-14-30 and cap at mastery 5");

  const wrong = await recordQuiz(dir, { concept: "Middleware", correct: false });
  assert.equal(wrong.concept.mastery, 4);
  assert.equal(daysUntil(wrong.concept.nextReview), 1, "a wrong answer brings the review back to tomorrow");
  assert.equal(wrong.concept.correct, 6);
  assert.equal(wrong.concept.incorrect, 1);

  // mastery never drops below 0
  for (let i = 0; i < 3; i++) await recordQuiz(dir, { concept: "Brand new", correct: false });
  assert.equal((await loadConcepts(dir)).concepts["brand-new"].mastery, 0);

  const tb = await recordTeachback(dir, { concept: "Brand new", explanation: "my words", verdict: "misconception" });
  assert.equal(tb.concept.mastery, 0);

  await setLevel(dir, 2, "follows a flow");
  const prof = await getProfile(dir);
  assert.equal(prof.level?.value, 2);
  assert.equal(prof.conceptCount, 2);
  assert.equal(prof.weakest[0].key, "brand-new");
  assert.ok(prof.dueForReview.every((c) => c.key !== "middleware"), "nothing due today for a concept reviewed tomorrow");
  assert.ok(prof.recentJournal.length > 0);
});

test("journal: a broken concepts.json is backed up, not lost", async () => {
  const dir = tmp("broken");
  mkdirSync(path.join(dir, ".unblackbox"));
  writeFileSync(path.join(dir, ".unblackbox", "concepts.json"), "{ not json");
  await logLearning(dir, { concept: "X", summary: "y" });
  const backups = readdirSync(path.join(dir, ".unblackbox")).filter((f) => f.startsWith("concepts.broken-"));
  assert.equal(backups.length, 1);
  assert.equal(readFileSync(path.join(dir, ".unblackbox", backups[0]), "utf8"), "{ not json");
});

test("journal: refuses a missing project folder", async () => {
  await assert.rejects(logLearning(path.join(tmp("missing"), "nope"), { concept: "a", summary: "b" }), /not found/);
});

test("manifests: reads many ecosystems", async () => {
  const dir = tmp("manifests");
  const put = (rel: string, text: string) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
  put("package.json", JSON.stringify({ name: "web", main: "src/index.js", dependencies: { express: "^4" }, devDependencies: { jest: "^29" }, scripts: { start: "node ." } }));
  put("src/index.js", "");
  put("api/requirements.txt", "flask==3.0\n# comment\nrequests[socks]>=2 ; python_version>'3'\n-e .\n");
  put("svc/pyproject.toml", '[project]\nname = "svc"\ndependencies = [\n  "fastapi>=0.1",\n  "pydantic",\n]\n');
  put("cli/Cargo.toml", '[package]\nname = "cli"\n\n[dependencies]\nserde = { version = "1.0", features = ["derive"] }\nclap = "4"\nlocal = { path = "../x" }\n\n[dev-dependencies]\ninsta = "1"\n');
  put("go/go.mod", "module example.com/go\n\nrequire (\n\tgithub.com/gin-gonic/gin v1.9.1\n\tgolang.org/x/sys v0.1.0 // indirect\n)\n");
  put("ruby/Gemfile", "source 'https://rubygems.org'\ngem 'rails', '~> 7.1'\ngem 'pg'\n");
  put("java/pom.xml", "<project><artifactId>app</artifactId><dependencies><dependency><groupId>org.junit</groupId><artifactId>junit</artifactId><version>5</version><scope>test</scope></dependency></dependencies></project>");
  put("ws/Cargo.toml", "[workspace]\nmembers = [\"cli\"]\n");

  const files = ["package.json", "src/index.js", "api/requirements.txt", "svc/pyproject.toml", "cli/Cargo.toml", "go/go.mod", "ruby/Gemfile", "java/pom.xml", "ws/Cargo.toml"];
  const pkgs = await readPackages(dir, files);
  const by = (eco: string) => pkgs.find((p) => p.ecosystem === eco)!;

  assert.equal(pkgs.length, 7, "workspace-only Cargo.toml is skipped");
  assert.deepEqual(by("npm").deps, [{ name: "express", version: "^4", dev: false }, { name: "jest", version: "^29", dev: true }]);
  assert.deepEqual(by("npm").entries, ["src/index.js"]);
  assert.deepEqual(by("pip").deps.map((d) => d.name), ["flask", "requests"]);
  assert.equal(by("pip").deps[1].version, ">=2");
  assert.equal(by("python").name, "svc");
  assert.deepEqual(by("python").deps.map((d) => d.name), ["fastapi", "pydantic"]);
  const cargo = by("cargo");
  assert.equal(cargo.name, "cli");
  assert.deepEqual(cargo.deps.map((d) => [d.name, d.version, d.dev]), [["serde", "1.0", false], ["clap", "4", false], ["local", "local", false], ["insta", "1", true]]);
  assert.deepEqual(by("go").deps, [{ name: "github.com/gin-gonic/gin", version: "v1.9.1", dev: false }], "indirect deps are left out");
  assert.equal(by("go").name, "example.com/go");
  assert.deepEqual(by("ruby").deps, [{ name: "rails", version: "~> 7.1", dev: false }, { name: "pg", version: "*", dev: false }]);
  assert.deepEqual(by("maven").deps, [{ name: "org.junit:junit", version: "5", dev: true }]);
  assert.equal(by("maven").name, "app");
});

test("datamodel: SQL, Prisma and Python models", () => {
  const sql = parseSql(`
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE, price DECIMAL(10, 2));
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY,
      user_id INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `, "schema.sql");
  assert.deepEqual(sql.map((t) => t.name), ["users", "orders"]);
  assert.deepEqual(sql[0].columns.map((c) => c.name), ["id", "email", "price"], "commas inside DECIMAL(10, 2) do not split a column");
  assert.equal(sql[0].columns[0].pk, true);
  assert.equal(sql[1].columns.find((c) => c.name === "user_id")!.fk, "users");

  const prisma = parsePrisma(`model User {\n  id    Int     @id\n  posts Post[]\n}\n\nmodel Post {\n  id       Int  @id\n  authorId Int\n  author   User @relation(fields: [authorId], references: [id])\n}\n`, "schema.prisma");
  assert.deepEqual(prisma.map((t) => t.name), ["User", "Post"]);
  assert.deepEqual(prisma[0].columns.map((c) => c.name), ["id"], "relation list fields are not columns");
  assert.equal(prisma[1].columns.find((c) => c.name === "authorId")!.fk, "User");

  const py = parsePythonModels(`class Author(models.Model):\n    name = models.CharField(max_length=10)\n\nclass Book(models.Model):\n    author = models.ForeignKey('Author', on_delete=models.CASCADE)\n\nclass Tag(Base):\n    id = Column(Integer, primary_key=True)\n    book_id = Column(Integer, ForeignKey('book.id'))\n`, "models.py");
  assert.deepEqual(py.map((t) => t.name), ["Author", "Book", "Tag"]);
  assert.equal(py[1].columns[0].fk, "Author");
  assert.equal(py[2].columns[0].pk, true);
  assert.equal(py[2].columns[1].fk, "book");

  const er = erMermaid([...sql, ...py]);
  assert.match(er, /^erDiagram/);
  assert.match(er, /users \|\|--o\{ orders : "user_id"/);
  assert.match(er, /Book \|\|--o\{ Tag : "book_id"/);
  assert.equal(erMermaid([]), "");
});

test("paths: file arguments stay inside the project", async () => {
  const dir = tmp("paths");
  writeFileSync(path.join(dir, "ok.txt"), "x");
  assert.equal(projectRelative(dir, "./sub/../ok.txt"), "ok.txt");
  assert.equal(projectRelative(dir, path.join(dir, "ok.txt")), "ok.txt");
  assert.throws(() => projectRelative(dir, "../outside.txt"), /outside the project/);
  assert.throws(() => projectRelative(dir, os.tmpdir()), /outside the project/);
  assert.ok((await safeProjectFile(dir, "ok.txt")).endsWith("ok.txt"));

  const outside = tmp("outside");
  writeFileSync(path.join(outside, "secret.txt"), "s");
  try { symlinkSync(path.join(outside, "secret.txt"), path.join(dir, "link.txt")); } catch { return; } // symlinks may need admin rights on Windows
  await assert.rejects(safeProjectFile(dir, "link.txt"), /outside the project/);
});

test("journal: Thai keys written by older versions are re-keyed", async () => {
  const dir = tmp("rekey");
  mkdirSync(path.join(dir, ".unblackbox"));
  const c = { name: "การยืนยันตัวตน", summary: "", files: [], mastery: 2, firstSeen: "", lastReviewed: "", nextReview: "", correct: 2, incorrect: 0 };
  writeFileSync(path.join(dir, ".unblackbox", "concepts.json"), JSON.stringify({ version: 1, concepts: { "การย-นย-นต-วตน": c } }));
  const q = await recordQuiz(dir, { concept: "การยืนยันตัวตน", correct: true });
  assert.equal(q.concept.mastery, 3, "the old record is found, not duplicated");
  assert.deepEqual(Object.keys((await loadConcepts(dir)).concepts), ["การยืนยันตัวตน"]);
});

test("journal: depth only goes up, and only on a pass", async () => {
  const dir = tmp("depth");
  await saveLearningPath(dir, { goal: "g", steps: [
    { concept: "JWT", stage: "what", title: "say what a token is" },
    { concept: "JWT", stage: "how", title: "trace signing and checking" },
    { concept: "JWT", stage: "transfer", title: "apply to an API key" },
  ] });
  let r = await recordQuiz(dir, { concept: "JWT", correct: false, stage: "how" });
  assert.equal(r.concept.depth, undefined, "a failed check does not raise depth");
  assert.equal(r.nextStep?.n, 1);
  r = await recordQuiz(dir, { concept: "JWT", correct: true, stage: "how" });
  assert.equal(r.pathDone, 2);
  r = await recordQuiz(dir, { concept: "JWT", correct: true, stage: "what" });
  assert.equal(r.concept.depth, "how", "an easier pass never lowers depth");
  const tb = await recordTeachback(dir, { concept: "JWT", explanation: "like an API key", verdict: "partial", stage: "transfer" });
  assert.equal(tb.concept.depth, "how", "partial teach-back does not count");
  assert.equal((await recordTeachback(dir, { concept: "JWT", explanation: "x", verdict: "solid", stage: "transfer" })).pathDone, 3);
  assert.equal((await getProfile(dir)).path?.nextStep, null);
  await assert.rejects(saveLearningPath(dir, { goal: "g", steps: [] }), /at least one step/);
  await assert.rejects(setPreferences(dir, {}), /detail, goal/);
});
test("journal: re-explaining a concept keeps its depth and open misconceptions", async () => {
  const dir = tmp("keep");
  await recordQuiz(dir, { concept: "JWT", correct: true, stage: "how" });
  await recordQuiz(dir, { concept: "JWT", correct: false, misconception: "thinks the token stores the password" });
  const r = await logLearning(dir, { concept: "JWT", summary: "a signed pass the server can check" });
  assert.equal(r.concept.depth, "how", "explaining again must not reset path progress");
  assert.deepEqual(r.concept.misconceptions?.map((m) => m.text), ["thinks the token stores the password"]);
});
test("journal: misconceptions are tracked until fixed, and due ones come first", async () => {
  const dir = tmp("misc");
  await logLearning(dir, { concept: "Middleware", summary: "guard" });
  await recordQuiz(dir, { concept: "Password hashing", correct: false, misconception: "thinks hashing saves space" });
  await recordQuiz(dir, { concept: "Password hashing", correct: false, misconception: "Thinks hashing saves space " });
  let p = await getProfile(dir);
  assert.equal(p.openMisconceptions.length, 1, "the same idea (any case or spacing) is stored once");
  const data = await loadConcepts(dir);
  for (const c of Object.values(data.concepts)) c.nextReview = new Date(Date.now() - DAY).toISOString();
  writeFileSync(path.join(dir, ".unblackbox", "concepts.json"), JSON.stringify(data));
  p = await getProfile(dir);
  assert.equal(p.dueForReview[0].name, "Password hashing", "a due concept with an open misconception is reviewed first");
  assert.deepEqual(p.dueForReview[0].misconceptions, ["Thinks hashing saves space"], "the newest wording is kept");
  const tb = await recordTeachback(dir, { concept: "Password hashing", explanation: "so a leaked database can't be read back", verdict: "solid", fixedMisconception: "thinks hashing saves space" });
  assert.equal(tb.concept.misconceptions, undefined);
  assert.equal((await getProfile(dir)).openMisconceptions.length, 0);
  assert.match(readFileSync(path.join(dir, ".unblackbox", "journal.md"), "utf8"), /Misconception: thinks hashing saves space[\s\S]*Fixed: thinks hashing saves space/);
});
test("journal: confidence calibration", async () => {
  const dir = tmp("calib");
  assert.equal((await getProfile(dir)).calibration.tendency, "not enough data");
  await recordQuiz(dir, { concept: "A", correct: false, confidence: 5 });
  await recordQuiz(dir, { concept: "A", correct: true, confidence: 4 });
  await recordQuiz(dir, { concept: "B", correct: true, confidence: 3 });
  const r = await recordQuiz(dir, { concept: "B", correct: false, confidence: 4 });
  assert.equal(r.calibration, "overconfident");
  const p = await getProfile(dir);
  assert.deepEqual([p.calibration.rated, p.calibration.confidentWrong, p.calibration.unsureRight], [4, 2, 0]);
  await recordQuiz(dir, { concept: "C", correct: true });
  assert.equal((await getProfile(dir)).calibration.rated, 4, "answers without a rating don't count");
});
