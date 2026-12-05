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
      "incorrect": 0,
      "depth": "how"
    }
  },
  "path": {
    "goal": "write and debug the shop's backend myself",
    "target": "L4",
    "updated": "2026-12-05T14:00:00Z",
    "steps": [
      { "concept": "Middleware", "stage": "how", "title": "Trace how requireAuth lets a request through", "files": ["src/middleware/auth.js"], "check": "What does it do when the token is expired?" },
      { "concept": "Password hashing", "stage": "why", "title": "Explain why passwords are hashed, not encrypted" }
    ]
  }
}
```

- Key: lowercase, hyphenated concept name.
- `mastery`: 0 (just introduced) to 5 (solid).
- Explaining a concept sets mastery to at least 0 and schedules a review 1 day later.
- Quiz correct: mastery +1 (max 5). Incorrect: mastery −1 (min 0).
- `nextReview` after a quiz = lastReviewed + interval by new mastery: 0→1 day, 1→2, 2→4, 3→7, 4→14, 5→30.
- A concept is **due** when `nextReview` ≤ now.
- `depth` (optional): the deepest stage of the depth ladder the learner has **passed a check** at: `what` → `how` → `why` → `transfer` → `make`. Only a passed check at that stage or deeper raises it; it never goes down.

## Learning path

- `path` (optional) holds an ordered plan built from the project. Each step: `concept` (same name as in `concepts`), `stage`, `title`, and optional `why`, `files`, `check`.
- A step is **done** when its concept's `depth` is at or past the step's `stage`; the next step is the first one not done. Progress is not stored on the steps, so saving a new path keeps it.
- `LEARNING_PATH.md` is the readable copy (checkboxes, step titles, checks). Overwrite it when the path is saved again.
- Journal entry kinds add `path` (a path was saved) and `quiz · <concept> (<stage>)` for stage checks.

## Preferences and the full map

- `concepts.json` may hold `"preferences": { "detail": "short" | "normal" | "detailed", "goal": "owner" | "programmer", "updated": "<ISO date>" }`. Missing `detail` means `short`; missing `goal` means not asked yet. Without the MCP, put lines `Detail: short` and `Goal: programmer` near the top of `journal.md` instead.
- `SYSTEM_MAP.md` holds the latest full system map, so the chat reply can stay short. Overwrite it when the map is redone.
