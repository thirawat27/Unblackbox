// Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.
// Part of Unblackbox. Licensed under the Unblackbox Personal Use License (see LICENSE).
// Knowing what is only a guess: several clues per system, corrections that are remembered, and gaps that are said out loud.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { followAction } from "../follow.js";
import { logLearning, recordQuiz } from "../journal.js";
import { startHere } from "../start.js";
import { mapSystems, saveSystems } from "../systems.js";
import { buildLearningMap } from "../visuals.js";

const example = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "examples", "shop-app");
const make = (files: Record<string, string>) => {
  const d = mkdtempSync(path.join(os.tmpdir(), "unblackbox-certainty-"));
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); writeFileSync(path.join(d, f), text); }
  return d;
};
const shop = () => { const d = make({}); cpSync(example, d, { recursive: true }); return d; };

test("each system says how sure it is and why", async () => {
  const r = await startHere(shop());
  const orders = r.systems.find((s) => s.name === "Orders")!;
  assert.equal(orders.sure, "likely");
  assert.ok(orders.because!.some((b) => b.startsWith("web address")) && orders.because!.some((b) => b.startsWith("saved data")));
  const payments = r.systems.find((s) => s.name === "Payments")!;
  assert.equal(payments.sure, "guess", "only its file name says so");
  assert.ok(r.checkFirst!.some((c) => c.startsWith("src/payments.js")));
});

test("a file whose name says nothing is placed by what its code does; a misleading name is pointed out, not moved", async () => {
  const map = await mapSystems(make({
    "index.html": "<button></button>",
    "lib/handlers2.js": "export function createOrder(db) { db.run('INSERT INTO orders (id) VALUES (1)'); }\nexport function cancelOrder(db) { db.run('DELETE FROM orders WHERE id = 1'); }\n",
    "src/products.js": "export function createBooking(db) { db.run('INSERT INTO bookings (id) VALUES (1)'); }\nexport function listReservations(db) { return db.all('SELECT * FROM reservations WHERE id = 1'); }\n",
  }));
  assert.equal(map.systemOfFile.get("lib/handlers2.js"), "orders");
  assert.equal(map.systemOfFile.get("src/products.js"), "products");
  assert.ok(map.checkFirst.some((c) => /src\/products\.js: its name says Products, its code is mostly about Bookings/.test(c)));
});

test("save_systems: names and groups confirmed once are used everywhere, and later files are pointed out", async () => {
  const dir = shop();
  await logLearning(dir, { concept: "Stock", summary: "goes down", files: ["src/routes/orders.js"] });
  await recordQuiz(dir, { concept: "Stock", correct: true });
  await buildLearningMap(dir); // fills the cache that must not serve the old names
  const r = await saveSystems(dir, [
    { was: "Orders", name: "ระบบสั่งของ", does: "รับออร์เดอร์" },
    { name: "ร้านหลังบ้าน", files: ["src/db/"], behindTheScenes: true },
  ]);
  assert.equal(r.saved, ".unblackbox/systems.json");
  assert.ok(!r.stillGuessed.includes("ระบบสั่งของ") && r.stillGuessed.includes("Members"));

  const s = await startHere(dir, "th");
  const orders = s.systems.find((x) => x.name === "ระบบสั่งของ")!;
  assert.equal(orders.sure, "checked");
  assert.equal(orders.understanding, "understood", "progress survives the new name");
  assert.deepEqual(orders.keeps, ["orders", "order_items"], "its data and links too");
  assert.match(s.flowchart, /ระบบสั่งของ/);
  assert.ok(s.behindTheScenes.some((x) => x.name === "ร้านหลังบ้าน"));
  const f = await followAction(dir, "place an order", "th");
  assert.ok("steps" in f && f.steps && f.systems.includes("ระบบสั่งของ") && f.flowchart.includes("บันทึก: ระบบสั่งของ"));
  assert.match(readFileSync(await buildLearningMap(dir), "utf8"), /ระบบสั่งของ/);

  writeFileSync(path.join(dir, "src", "routes", "order-export.js"), "module.exports = () => {};\n");
  assert.ok((await startHere(dir)).checkFirst!.some((c) => c === "src/routes/order-export.js: new since ระบบสั่งของ was confirmed"));
});

test("save_systems: refuses names and files that do not exist, and writes nothing then", async () => {
  const dir = shop();
  await assert.rejects(saveSystems(dir, [{ name: "X", was: "Nope" }]), /No system is called "Nope". Systems: Screens/);
  await assert.rejects(saveSystems(dir, [{ name: "Orders", files: ["src/nothing.js"] }]), /Not found/);
  await assert.rejects(saveSystems(dir, [{ name: "Loyalty" }]), /list the files/);
  assert.ok(!existsSync(path.join(dir, ".unblackbox")));
  mkdirSync(path.join(dir, ".unblackbox")); writeFileSync(path.join(dir, ".unblackbox", "systems.json"), "{ broken");
  assert.equal((await startHere(dir)).systems.length, 5, "a broken file falls back to the guess");
});

test("follow_action: follows announcements and passed-in services, and names the lines it is not sure about", async () => {
  const dir = make({
    "src/routes/orders.js": "router.post('/api/orders', async (req, res) => {\n  await orderService.placeOrder(req.body);\n  handlers[req.body.type](req);\n  bus.emit('order.created', req.body);\n  bus.emit('order.ghost');\n  res.json({ ok: true });\n});\nrouter.get('/api/orders', (req, res) => { res.json([]); });\n",
    "src/services/place.js": "class OrderService {\n  async placeOrder(body) {\n    db.prepare('INSERT INTO orders (id) VALUES (?)').run(body.id);\n  }\n}\n",
    "src/mail.js": "bus.on('order.created', async (order) => {\n  await mailer.sendMail({ to: order.email });\n});\n",
  });
  const r = await followAction(dir, "POST /api/orders");
  assert.ok("steps" in r && r.steps);
  const what = r.steps.map((s) => s.what);
  for (const w of ["runs placeOrder", "changes the orders data", "reacts to \"order.created\"", "sends an email"]) assert.ok(what.includes(w), `${w} in ${what.join(" | ")}`);
  assert.equal(r.steps.find((s) => s.what === "runs placeOrder")!.guess, true);
  assert.match(r.sure, /check/);
  const gaps = r.check!.join("\n");
  assert.match(gaps, /matched by name only/);
  assert.match(gaps, /orders\.js:3 picks what to run while the app is running/);
  assert.match(gaps, /orders\.js:5 announces "order\.ghost"/);
});

test("follow_action: when everything was found, it says so", async () => {
  const r = await followAction(shop(), "place an order");
  assert.ok("sure" in r && r.sure === "every step was found in the code", JSON.stringify("check" in r && r.check));
});
