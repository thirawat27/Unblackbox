#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
# A returning learner: Password hashing is overdue and an earlier answer showed a wrong idea about it.
mkdir -p .unblackbox
cat > .unblackbox/journal.md <<'MD'
# Unblackbox learning journal
What I've learned about this project.
## 2026-11-20 10:00 · explained · Middleware
A guard that checks the login pass before any order is saved.
Files: `src/middleware/auth.js`
## 2026-11-20 10:20 · quiz · Middleware ✅
Q: What does the customer see if they order without logging in?
Confidence: 4/5
## 2026-11-20 10:30 · quiz · Password hashing ❌
Q: Why does the shop store a hash of the password instead of the password?
Confidence: 5/5
Misconception: thinks hashing is there to save space or make login faster
MD
cat > .unblackbox/concepts.json <<'JSON'
{
  "version": 1,
  "level": { "value": 1, "updated": "2026-11-20T10:30:00.000Z", "note": "knows the systems, not yet the flow" },
  "preferences": { "detail": "short", "goal": "owner", "updated": "2026-11-20T10:00:00.000Z" },
  "calibration": { "rated": 2, "confidentWrong": 1, "unsureRight": 0 },
  "concepts": {
    "middleware": { "name": "Middleware", "summary": "A guard that checks the login pass before any order is saved.", "files": ["src/middleware/auth.js"], "mastery": 3, "firstSeen": "2026-11-20T10:00:00.000Z", "lastReviewed": "2026-11-20T10:20:00.000Z", "nextReview": "2099-01-01T00:00:00.000Z", "correct": 3, "incorrect": 0, "depth": "what" },
    "password-hashing": { "name": "Password hashing", "summary": "Passwords are stored as a bcrypt hash.", "files": ["src/routes/auth.js"], "mastery": 0, "firstSeen": "2026-11-20T10:25:00.000Z", "lastReviewed": "2026-11-20T10:30:00.000Z", "nextReview": "2026-11-21T10:30:00.000Z", "correct": 0, "incorrect": 1,
      "misconceptions": [{ "text": "thinks hashing is there to save space or make login faster", "seen": "2026-11-20T10:30:00.000Z" }] }
  }
}
JSON
