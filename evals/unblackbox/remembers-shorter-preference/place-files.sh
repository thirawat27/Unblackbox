#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
# An existing learning journal from an earlier session, with the long reply setting.
mkdir -p .unblackbox
cat > .unblackbox/journal.md <<'MD'
Detail: detailed

# Unblackbox learning journal

What I've learned about this project.

## 2026-11-30 10:12 · explained · The shop's systems
Members, products, orders and payments; orders leans on the other three.
MD
cat > .unblackbox/concepts.json <<'JSON'
{
  "version": 1,
  "preferences": { "detail": "detailed", "updated": "2026-11-30T10:12:00.000Z" },
  "concepts": {}
}
JSON
