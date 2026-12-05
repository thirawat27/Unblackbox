const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db/database');
const { signToken } = require('../middleware/auth');
const router = express.Router();

router.post('/register', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password || password.length < 8) return res.status(400).json({ error: 'Email and 8+ char password required' });
  const hash = bcrypt.hashSync(password, 10);
  try {
    const info = db.prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)').run(email, hash);
    res.json({ token: signToken({ id: info.lastInsertRowid, email }) });
  } catch {
    res.status(409).json({ error: 'Email already registered' });
  }
});

router.post('/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: 'Wrong email or password' });
  res.json({ token: signToken(user) });
});

module.exports = router;
