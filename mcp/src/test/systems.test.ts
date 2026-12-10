// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// start_here and follow_action: the app as systems, one action followed end to end, progress that notices changes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { followAction } from "../follow.js";
import { symbolLines, systemsFlowchart } from "../flowchart.js";
import { getProfile, logLearning, recordQuiz } from "../journal.js";
import { startHere } from "../start.js";
import { mapSystems, routeMatcher, type SystemMap } from "../systems.js";
import { buildLearningMap } from "../visuals.js";

const examples = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "examples");
const tmp = () => mkdtempSync(path.join(os.tmpdir(), "unblackbox-systems-"));
const shop = () => { const d = tmp(); cpSync(path.join(examples, "shop-app"), d, { recursive: true }); return d; };
const make = (files: Record<string, string>) => {
  const d = tmp();
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); writeFileSync(path.join(d, f), text); }
  return d;
};
const state = async (dir: string, name: string) => (await startHere(dir)).systems.find((s) => s.name === name)!.understanding;

test("systems: a shop is screens, members, products, orders and payments, with the right links", async () => {
  const r = await startHere(shop());
  assert.deepEqual(r.systems.map((s) => s.name), ["Screens", "Members", "Products", "Orders", "Payments"]);
  assert.deepEqual(r.systems.find((s) => s.name === "Orders")!.asks, ["Members: is this person logged in?", "Products: reads the products data", "Payments: take the payment"]);
  assert.deepEqual(r.systems.find((s) => s.name === "Orders")!.keeps, ["orders", "order_items"]);
  assert.equal(r.progress, "0 of 5 systems understood");
  assert.equal(r.firstTime, true);
  assert.deepEqual(r.noPageUses, ["POST /api/auth/register", "GET /api/orders"], "features with no page");
  assert.match(r.flowchart, /^flowchart TD/);
  assert.match(r.menu[0].do, /POST \/api\/orders/);
  assert.ok(JSON.stringify(r).length < 8000, "small enough to read at the start of every session");
});

test("systems: one big server file is split by its addresses; tools and games are not turned into shops", async () => {
  const one = await mapSystems(make({ "server.js": "app.post('/api/login', (req, res) => {});\napp.get('/api/wish-lists', (req, res) => {});\napp.post('/api/orders', (req, res) => {});\n" }));
  assert.deepEqual(one.systems.map((s) => s.name), ["Members", "Orders", "Wish lists"]);
  const game = await mapSystems(make({ "src/main.lua": "require('src.order')\n", "src/order.lua": "function turn() end\n", "src/role.lua": "function pick() end\n" }));
  assert.deepEqual(game.systems.map((s) => s.name).sort(), ["Order", "Role"]);
});

test("systems: folders git ignores are not part of the app", async () => {
  const dir = make({ ".gitignore": "downloads/\n", "src/routes/orders.js": "router.get('/', h);\n", "downloads/other/payments.js": "x();\n" });
  execFileSync("git", ["init", "-q"], { cwd: dir });
  assert.ok(![...(await mapSystems(dir)).systemOfFile.keys()].some((f) => f.startsWith("downloads/")));
});

test("follow_action: an order from the click to the answer, in the order it runs", async () => {
  const dir = shop();
  const r = await followAction(dir, "place an order");
  assert.ok("steps" in r && r.steps);
  assert.equal(r.action, "POST /api/orders");
  assert.deepEqual(r.systems, ["Screens", "Members", "Orders", "Products", "Payments"]);
  const kinds = r.steps.filter((s) => s.kind !== "can stop here").map((s) => s.kind);
  assert.deepEqual(kinds, ["click", "guard", "arrives", "reads data", "saves data", "saves data", "saves data", "calls", "outside service", "answers"]);
  assert.ok(r.whatCanGoWrong.some((w) => w.what.includes("Cart is empty") && w.system === "Orders"));
  assert.ok(r.whatCanGoWrong.some((w) => w.what.includes("Invalid or expired token") && w.system === "Members"));
  assert.match(r.watchOut!, /orders\.js:23.*payments\.js:5/);
  assert.ok(r.whatCanGoWrong.some((w) => w.what.includes("Something went wrong") && w.where.startsWith("src/server.js")), "the shared error handler");
  const chart = r.flowchart.split("\n").filter((l) => /^  N\d+[([{]/.test(l)).map((l) => l.trim());
  assert.deepEqual(chart, [
    'N0(["A person clicks in: Screens"]):::edge', 'N1{"Members:<br/>is this person allowed in?"}:::check', 'N2["Orders: gets the request"]:::work', 'N3[("Look up: Products")]:::data',
    'N4{"Orders:<br/>is everything OK?"}:::check', 'N5[("Save: Orders, Products")]:::data', 'N6[["Payments: asks Stripe"]]:::outside', 'N7{"Orders:<br/>did it work?"}:::check', 'N8(["The person sees the result"]):::edge',
  ]);
  assert.match(r.flowchart, /N1 -->\|"No"\| X1\["Stops and says:<br\/>Login required<br\/>Invalid or expired token"\]:::stop/);
  assert.deepEqual(r.symbols.map((s) => s.split(" = ")[0]), ["Green oval", "Box", "Yellow diamond", "Blue cylinder", "Purple box with double sides", "Red box", "Arrow"]);
  assert.deepEqual(symbolLines("flowchart LR\n  A[Cart] --> B[Orders]"), ["Box = one system of your app", "Arrow = uses or asks that system"], "only the symbols the chart uses");
  assert.deepEqual(symbolLines("erDiagram\n  a ||--o{ b : has"), []);
  const th = await followAction(dir, "place an order", "th");
  assert.ok("flowchart" in th && th.flowchart?.includes("สมาชิก:<br/>คนนี้มีสิทธิ์เข้าไหม?"));
  for (const s of r.steps) assert.equal(readFileSync(path.join(dir, s.file), "utf8").split("\n")[s.line - 1].trim().slice(0, 160), s.code, `step ${s.n} points at its line`);
});

test("follow_action: other languages, function names, no match", async () => {
  const go = await followAction(path.join(examples, "polyglot", "go-api"), "POST /items");
  assert.ok("steps" in go && go.steps);
  assert.deepEqual(go.steps.map((s) => s.what), ["the server receives POST /items", "runs createItem", "runs Add", "changes the items data"]);
  const py = make({ "app.py": "@app.post('/login')\ndef login(body):\n    user = find_user(body)\n    if not user:\n        raise HTTPException(401, 'Wrong password')\n    return user\n\ndef find_user(b):\n    return db.execute('SELECT * FROM users WHERE id = ?', b)\n\ndef other():\n    raise ValueError('Never reached')\n" });
  const login = await followAction(py, "login");
  assert.ok("steps" in login && login.steps);
  assert.deepEqual(login.steps.map((s) => s.kind), ["arrives", "calls", "reads data", "can stop here"]);
  assert.match(login.whatCanGoWrong[0].what, /401: "Wrong password"/);
  const fn = await followAction(path.join(examples, "polyglot", "go-api"), "createItem");
  assert.ok("action" in fn && fn.action === "createItem");
  await assert.rejects(followAction(shop(), "zzz"), /Actions found: POST \/api\/orders/);
  assert.ok("actions" in (await followAction(shop())));
});

test("flowchart: a tangled app still gets a chart with few arrows and no lonely box", () => {
  const keys = ["a", "b", "c", "d", "e", "f", "g"];
  const systems = keys.map((key) => ({ key, name: key.toUpperCase(), asks: keys.filter((k) => k !== key).map((to) => ({ to, because: "uses its code" })) }));
  const arrows = systemsFlowchart({ systems } as unknown as SystemMap).split("\n").filter((l) => l.includes("-->"));
  assert.equal(arrows.length, 8);
  for (const i of keys.keys()) assert.ok(arrows.some((l) => new RegExp(`S${i}\\b`).test(l)), `S${i} is linked`);
});

test("routeMatcher: finds the address with a real id, not a longer one", () => {
  const re = routeMatcher("/api/orders/:id");
  assert.ok(re.test("fetch(`/api/orders/${id}`)"));
  assert.ok(!re.test("fetch('/api/orders')"));
  assert.ok(!routeMatcher("/api/orders").test("fetch('/api/orders-old')"));
});

test("progress: explained is not understood, a check proves it, a code change asks for another look", async () => {
  const dir = shop();
  assert.equal(await state(dir, "Products"), "new");
  await logLearning(dir, { concept: "Product list", summary: "reads the products", files: ["src/routes/products.js:5"] });
  assert.equal(await state(dir, "Products"), "seen");
  await recordQuiz(dir, { concept: "Product list", correct: true });
  assert.equal(await state(dir, "Products"), "understood");

  const file = path.join(dir, "src/routes/products.js");
  writeFileSync(file, readFileSync(file, "utf8").replace(/\r?\n/g, "\r\n"));
  assert.equal(await state(dir, "Products"), "understood", "line endings alone are not a change");
  appendFileSync(file, "\n// the AI added something\n");
  const r = await startHere(dir);
  assert.equal(r.systems.find((s) => s.name === "Products")!.understanding, "recheck");
  assert.match(r.next.do, /See what changed in Products/);
  await logLearning(dir, { concept: "Product list", summary: "now also adds something", files: ["src/routes/products.js"] });
  assert.equal(await state(dir, "Products"), "understood");

  await recordQuiz(dir, { concept: "Product list", correct: false, misconception: "the browser keeps the stock" });
  assert.equal(await state(dir, "Products"), "recheck");
});

test("progress: one answer about the whole app does not make every system understood", async () => {
  const dir = shop();
  await logLearning(dir, { concept: "Overview", summary: "all of it", files: ["public/app.js", "src/middleware/auth.js", "src/routes/orders.js", "src/payments.js"] });
  await recordQuiz(dir, { concept: "Overview", correct: true });
  const r = await startHere(dir);
  assert.equal(r.progress, "0 of 5 systems understood");
  assert.equal(r.systems.find((s) => s.name === "Orders")!.understanding, "new", "named in an overview is not opened");
});

test("log_learning: a note does not replace the explanation", async () => {
  const dir = shop();
  await logLearning(dir, { concept: "Stock", summary: "goes down after an order", files: [] });
  await logLearning(dir, { concept: "Stock", summary: "the cup analogy worked", kind: "note" });
  assert.equal((await getProfile(dir)).concepts.find((c) => c.name === "Stock")!.summary, "goes down after an order");
});

test("learning map: progress per system, in Thai when the notes are Thai, and nothing injected", async () => {
  const dir = shop();
  await logLearning(dir, { concept: "Orders <script>", summary: "saves the order", files: ["src/routes/orders.js"] });
  let html = readFileSync(await buildLearningMap(dir), "utf8");
  assert.match(html, /You understand 0 of 5 systems/);
  assert.match(html, /What the symbols mean/);
  assert.doesNotMatch(html, /<script>/);
  await logLearning(dir, { concept: "ล็อกอิน", summary: "ตรวจบัตรผ่านก่อนสั่งซื้อ", files: ["src/middleware/auth.js"] });
  await recordQuiz(dir, { concept: "ล็อกอิน", correct: true });
  html = readFileSync(await buildLearningMap(dir), "utf8");
  assert.match(html, /คุณเข้าใจแล้ว 1 จาก 5 ระบบ/);
  assert.match(html, /คำสั่งซื้อ/);
});
