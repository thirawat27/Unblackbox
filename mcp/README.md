# Unblackbox MCP server

An MCP server that helps people who build software with AI understand the system they own. It gives the assistant reliable facts about a codebase (routes, data model, env vars, risks, history...), a teaching method to explain them, and a learning journal that remembers what the user already knows.

Part of [Unblackbox](../README.md). It pairs with the Unblackbox agent skill, but works on its own too.

## Tools (21)

Works with **any programming language**: one language table (70+ file types) drives definitions, imports, entry points, env vars and risks, instead of per-language special cases.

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
| `get_teaching_guide` | The teaching method: `map`, `explain`, `quiz`, `journal`, `levels`, `pedagogy`, `visuals`, `overview` |
| `get_learning_profile` | Level, concepts and mastery, what's due for review, recent journal |
| `log_learning` | Record a concept that was explained |
| `record_quiz_result` | Record a quiz answer; adjusts mastery and schedules the next review |
| `record_teachback` | Record the user's own explanation of a concept with a verdict |
| `set_level` | Store the comprehension level (L0 to L5) |
| `save_visual` | Save a Mermaid diagram into the visual notebook |
| `open_learning_map` | Rebuild `.unblackbox/learning-map.html` and return its path |
| `export_study_guide` | Compile everything into `.unblackbox/STUDY_GUIDE.md` |

### Prompts

`tour`, `explain-changes`, `quiz`, `review` appear as slash commands in clients that support MCP prompts.

## Data

Everything is stored in the user's project under `.unblackbox/`:

```
.unblackbox/
├── journal.md          human-readable learning log
├── concepts.json       concepts, mastery 0-5, review schedule
├── visuals.json        saved diagrams
├── learning-map.html   visual notebook (open in a browser)
└── STUDY_GUIDE.md      exported study guide
```

Add `.unblackbox/` to `.gitignore` if you don't want it committed.

## Install

Requires Node.js 18 or later.

```bash
cd mcp
npm install
npm run build
```

**Claude Code**

```bash
claude mcp add unblackbox -- node /path/to/Unblackbox/mcp/dist/index.js
```

**Claude Desktop, Cursor, VS Code, Windsurf and other clients** (`mcpServers` config):

```json
{
  "mcpServers": {
    "unblackbox": {
      "command": "node",
      "args": ["/path/to/Unblackbox/mcp/dist/index.js"]
    }
  }
}
```

## Development

```bash
npm test
```

The tests start the server over stdio, call every tool against [`examples/shop-app`](../examples/shop-app), and run the exploration tools on [`examples/polyglot`](../examples/polyglot) (Go, Rust, Java, C, C#, PHP, Ruby, BASIC). `npm run build` copies the teaching guides from `skills/unblackbox` into `guides/`, so the skill and the server always teach the same way.

## License

Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved. Free for personal, educational and non-commercial use under the [Unblackbox Personal Use License](LICENSE).
