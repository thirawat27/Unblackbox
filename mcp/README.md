# Unblackbox MCP server

An MCP server that helps people who build software with AI understand the system they own. It gives the assistant reliable facts about a codebase (routes, data model, env vars, risks, history...), a teaching method to explain them, and a learning journal that remembers what the user already knows.

Part of [Unblackbox](../README.md). It pairs with the Unblackbox agent skill, but works on its own too.

## Tools (27)

Works with **any programming language**: one language table (70+ file types) drives definitions, imports, entry points, env vars and risks, instead of per-language special cases.

### Start here

| Tool | What it returns |
|---|---|
| `start_here` | **One call to begin.** The app as a few plain-named systems (members, products, orders, payments...), how they connect, how well the user understands each one, which ones changed since they learned them, server actions no page uses yet, and the best next step with a short menu |
| `follow_action` | One thing a person does ("place an order"), followed from the click to the answer across every file: login check, data read and saved, outside services, each place it can stop with the message people see, and a standard flowchart (English or Thai labels) with what each symbol means |
| `save_systems` | Remembers the systems once the code has been read: confirmed names (in the user's words) and groupings go to `.unblackbox/systems.json` and replace the guesses in every tool and later session |

`start_here` and `follow_action` say what they are unsure about instead of hiding it: each system is `checked`, `likely` (two or more clues agree) or a `guess`, with the reason and the files to read first; a followed action lists the exact lines it could not follow with certainty. They are a head start for reading the code, not a replacement. In a git repository only the project's own files count, not ignored or downloaded ones.

### Understand the project

| Tool | What it returns |
|---|---|
| `scan_project` | File tree, languages, detected stack, packages of any ecosystem (npm, pip, Cargo, Go, Maven, Gradle, Composer, Bundler, NuGet, pub, Mix, SwiftPM, CMake...), scripts, entry points, hub files, danger zones, folder import graph and an **ER diagram** of the data model (SQL / Prisma / Django / SQLAlchemy) |
| `find_routes` | Every HTTP route (Express, Next.js, FastAPI/Flask, Django, Go gin/echo/chi, Spring, ASP.NET, Laravel, Rails, Ktor, axum, actix...) with full path, file:line, guards, 🔒 if protected, unprotected write routes, Mermaid diagram |
| `outline_file` | Functions, classes, routes with line numbers, imports/exports, who imports the file, its role |
| `find_symbol` | Where a function/variable/env var is defined and every place it's used |
| `dependency_graph` | Mermaid graph of what a file imports and what imports it |
| `list_env_vars` | Environment variables the code reads, defaults, secret vs config, undocumented ones, secrets with hard-coded fallbacks |
| `explain_dependencies` | Each installed library with a one-line plain-language purpose |
| `find_risks` | Learning hints: hard-coded secrets, live keys, SQL string building, eval, raw HTML, CORS `*`, token in localStorage, unvalidated input, debug mode, TODOs (not a security audit) |
| `git_history` | Recent commits, first commit, hotspot files, or one file's history |
| `reading_order` | Which files to read first, and why |
| `explain_changes` | What changed (diff + new files) so it can be explained as a learning note |
| `explain_term` | Beginner glossary of about 50 terms (Thai + English) with everyday analogies |

### Teach and remember

| Tool | What it does |
|---|---|
| `get_teaching_guide` | The teaching method: `map`, `explain`, `quiz`, `journal`, `levels`, `pedagogy`, `visuals`, `path`, `overview` |
| `get_learning_profile` | Level, concepts and mastery, what's due for review, open misconceptions, confidence calibration, recent journal |
| `log_learning` | Record a concept that was explained |
| `record_quiz_result` | Record a quiz answer; adjusts mastery and schedules the next review; optionally remembers the learner's confidence and the wrong idea behind a wrong answer |
| `record_teachback` | Record the user's own explanation of a concept with a verdict (and any misconception it showed) |
| `set_level` | Store the comprehension level (L0 to L5) |
| `set_preferences` | Remember reply length (`short` one screen + menu, default; `normal`; `detailed`) and learning goal (`owner` or `programmer`) |
| `save_learning_path` | Save an ordered learning path built from the project; steps complete when a check at their depth stage passes |
| `save_system_map` | Save the full system map to `.unblackbox/SYSTEM_MAP.md` so the chat reply stays short |
| `save_visual` | Save a Mermaid diagram into the visual notebook |
| `open_learning_map` | Rebuild `.unblackbox/learning-map.html` (progress per system, recall cards, diagrams; in Thai when the notes are in Thai) and return its path |
| `export_study_guide` | Compile everything into `.unblackbox/STUDY_GUIDE.md` |

### Prompts

`tour`, `explain-changes`, `quiz`, `review`, `learn` appear as slash commands in clients that support MCP prompts.

## Data

Everything is stored in the user's project under `.unblackbox/`:

```
.unblackbox/
├── journal.md          human-readable learning log
├── concepts.json       concepts, mastery 0-5, review schedule
├── visuals.json        saved diagrams
├── learning-map.html   visual notebook (open in a browser)
├── SYSTEM_MAP.md       full system map (the chat shows the short version)
└── STUDY_GUIDE.md      exported study guide
```

Add `.unblackbox/` to `.gitignore` if you don't want it committed.

## Install

Requires Node.js 20 or later. Nothing to download: `npx` fetches [`unblackbox-mcp`](https://www.npmjs.com/package/unblackbox-mcp) and runs it locally.

**Claude Code**

```bash
claude mcp add unblackbox --scope user -- npx -y unblackbox-mcp
```

**Codex CLI**: `codex mcp add unblackbox -- npx -y unblackbox-mcp`

**Claude Desktop, Cursor, VS Code, Windsurf and other clients** (`mcpServers` config):

```json
{
  "mcpServers": {
    "unblackbox": { "command": "npx", "args": ["-y", "unblackbox-mcp"] }
  }
}
```

**From source**: `cd mcp && npm install && npm run build`, then use `node /path/to/Unblackbox/mcp/dist/index.js` as the command.

## Releasing

Bump `version` in `mcp/package.json`, commit, then push a matching tag (`git tag v0.3.0 && git push origin v0.3.0`). The `Release to npm` workflow runs the tests on CI and publishes with npm Trusted Publishing (no token stored in the repo), then creates a GitHub release.

## Development

```bash
npm test
```

The tests start the server over stdio, call every tool against [`examples/shop-app`](../examples/shop-app), and run the exploration tools on [`examples/polyglot`](../examples/polyglot) (Go, Rust, Java, C, C#, PHP, Ruby, BASIC). `npm run build` copies the teaching guides from `skills/unblackbox` into `guides/`, so the skill and the server always teach the same way.

## License

Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved. Free for personal, educational and non-commercial use under the [Unblackbox Personal Use License](LICENSE).
