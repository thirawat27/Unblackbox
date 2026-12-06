const express = require('express');
const { db } = require('../db/database');
const { createPaymentIntent } = require('../payments');
const router = express.Router();

// POST /api/orders  body: { items: [{ productId, qty }] }
router.post('/', async (req, res, next) => {
  try {
    const items = req.body.items || [];
    if (!items.length) return res.status(400).json({ error: 'Cart is empty' });

    const getProduct = db.prepare('SELECT * FROM products WHERE id = ?');
    let total = 0;
    for (const it of items) {
      const p = getProduct.get(it.productId);
      if (!p) return res.status(404).json({ error: `Product ${it.productId} not found` });
      if (p.stock < it.qty) return res.status(409).json({ error: `Not enough stock for ${p.name}` });
      it.price = p.price_cents;
      total += p.price_cents * it.qty;
    }

    const createOrder = db.transaction(() => {
      const order = db.prepare('INSERT INTO orders (user_id, total_cents) VALUES (?, ?)').run(req.user.id, total);
      const addItem = db.prepare('INSERT INTO order_items (order_id, product_id, qty, price_cents) VALUES (?, ?, ?, ?)');
      const decStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
      for (const it of items) {
        addItem.run(order.lastInsertRowid, it.productId, it.qty, it.price);
        decStock.run(it.qty, it.productId);
      }
      return order.lastInsertRowid;
    });
    const orderId = createOrder();

    const payment = await createPaymentIntent(total, orderId);
    res.json({ orderId, total_cents: total, clientSecret: payment.client_secret });
  } catch (err) {
    next(err);
  }
});

router.get('/', (req, res) => {
  res.json(db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id));
});

module.exports = router;
