# `.unblackbox/` journal format

Shared by the Unblackbox skill and the Unblackbox MCP server. Keep to this format so either can read the other's entries.

```
<project-root>/.unblackbox/
├── journal.md       # human-readable log, newest entry at the bottom
└── concepts.json    # machine-readable state
```

## journal.md

Append entries; never rewrite old ones.

```markdown
## 2026-12-05 14:30 · explained · Middleware
Middleware is code that runs before every request reaches its route. Here it checks the session.
Files: `middleware.ts`, `lib/auth.ts`

## 2026-12-05 14:42 · quiz · Middleware ✅
Q: What happens if the matcher is removed? Correct: middleware would run for every file, including static assets.
```

Entry kinds: `explained`, `quiz`, `note`, `level`.

## concepts.json

```json
{
  "version": 1,
  "level": { "value": 2, "updated": "2026-12-05T14:42:00Z", "note": "follows checkout flow" },
  "concepts": {
    "middleware": {
      "name": "Middleware",
      "summary": "Code that runs before every request; here it checks the session.",
      "files": ["middleware.ts", "lib/auth.ts"],
      "mastery": 2,
      "firstSeen": "2026-12-05T14:30:00Z",
      "lastReviewed": "2026-12-05T14:42:00Z",
      "nextReview": "2026-12-08T14:42:00Z",
      "correct": 1,
      "incorrect": 0
    }
  }
}
```

- Key: lowercase, hyphenated concept name.
- `mastery`: 0 (just introduced) to 5 (solid).
- Explaining a concept sets mastery to at least 0 and schedules a review 1 day later.
- Quiz correct: mastery +1 (max 5). Incorrect: mastery −1 (min 0).
- `nextReview` after a quiz = lastReviewed + interval by new mastery: 0→1 day, 1→2, 2→4, 3→7, 4→14, 5→30.
- A concept is **due** when `nextReview` ≤ now.

## Preferences and the full map

- `concepts.json` may hold `"preferences": { "detail": "short" | "normal" | "detailed", "updated": "<ISO date>" }`. Missing means `short`. Without the MCP, put a line `Detail: short` near the top of `journal.md` instead.
- `SYSTEM_MAP.md` holds the latest full system map, so the chat reply can stay short. Overwrite it when the map is redone.
