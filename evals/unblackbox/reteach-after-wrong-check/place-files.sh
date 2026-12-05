#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
# A learner on a learning path, currently on the "why passwords are hashed" step.
mkdir -p .unblackbox
cat > .unblackbox/journal.md <<'MD'
# Unblackbox learning journal

What I've learned about this project.

## 2026-12-01 09:00 · path · 6 steps
write and debug the shop's backend myself → L4

## 2026-12-01 09:20 · quiz · Middleware (how) ✅
Q: What does requireAuth do when the Authorization header is missing?
MD
cat > .unblackbox/concepts.json <<'JSON'
{
  "version": 1,
  "preferences": { "goal": "programmer", "updated": "2026-12-01T09:00:00.000Z" },
  "concepts": {
    "middleware": { "name": "Middleware", "summary": "requireAuth checks the token before order routes run.", "files": ["src/middleware/auth.js"], "mastery": 1, "firstSeen": "2026-12-01T09:05:00.000Z", "lastReviewed": "2026-12-01T09:20:00.000Z", "nextReview": "2026-12-03T09:20:00.000Z", "correct": 1, "incorrect": 0, "depth": "how" },
    "password-hashing": { "name": "Password hashing", "summary": "Passwords are stored with bcrypt.", "files": ["src/routes/auth.js"], "mastery": 0, "firstSeen": "2026-12-01T09:25:00.000Z", "lastReviewed": "2026-12-01T09:25:00.000Z", "nextReview": "2026-12-02T09:25:00.000Z", "correct": 0, "incorrect": 0, "depth": "what" }
  },
  "path": {
    "goal": "write and debug the shop's backend myself", "target": "L4", "updated": "2026-12-01T09:00:00.000Z",
    "steps": [
      { "concept": "Middleware", "stage": "how", "title": "Trace how requireAuth lets a request through" },
      { "concept": "Password hashing", "stage": "why", "title": "Explain why passwords are hashed, not encrypted", "check": "Why does the server hash passwords with bcrypt instead of storing or encrypting them?" },
      { "concept": "JWT", "stage": "how", "title": "Trace how a login token is made and checked" },
      { "concept": "Database transactions", "stage": "how", "title": "Trace how an order and its stock change are saved together" },
      { "concept": "JWT", "stage": "why", "title": "Explain the trade-offs of keeping the token in localStorage" },
      { "concept": "Database transactions", "stage": "make", "title": "Add order cancellation that puts the stock back" }
    ]
  }
}
JSON
