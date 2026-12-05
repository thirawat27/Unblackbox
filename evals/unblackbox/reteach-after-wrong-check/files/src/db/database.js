const Database = require('better-sqlite3');
const db = new Database(process.env.DB_PATH || 'shop.db');

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price_cents INTEGER NOT NULL, stock INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), total_cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS order_items (order_id INTEGER REFERENCES orders(id), product_id INTEGER REFERENCES products(id), qty INTEGER NOT NULL, price_cents INTEGER NOT NULL);
  `);
  const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (count === 0) {
    const insert = db.prepare('INSERT INTO products (name, price_cents, stock) VALUES (?, ?, ?)');
    insert.run('Thai Tea Mug', 25000, 20);
    insert.run('Elephant T-Shirt', 39000, 15);
    insert.run('Mango Sticky Rice Kit', 18000, 40);
  }
}

module.exports = { db, initDb };
