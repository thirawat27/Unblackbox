const express = require('express');
const { db } = require('../db/database');
const router = express.Router();

router.get('/', (req, res) => {
  res.json(db.prepare('SELECT id, name, price_cents, stock FROM products').all());
});

module.exports = router;
