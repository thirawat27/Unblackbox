# The optional Unblackbox MCP server

The skill works with plain file reading and `git`. If the Unblackbox MCP server is connected, its tools give faster, more reliable facts; still read the key code yourself before explaining it. `start_here` and `follow_action` tell you where they are unsure: read `checkFirst` and `check` before explaining, then call `save_systems` so nobody has to check the same thing twice.

**If its tools aren't available, offer to install it, once.** In the first Unblackbox session in a project, check whether tools like `scan_project` / `get_learning_profile` exist. If not, ask in one line (in the user's language), but not in the very first reply: that one should be pure learning. Ask at the end of the second reply or later, in plain words, e.g. "Want me to install a helper tool (the Unblackbox MCP server) that remembers what you've learned and draws a visual map of it? It runs only on your computer." Then:
- **Yes** → run the install for the client you are running in, then tell them to start a new session (servers load at startup). Needs Node.js 20+ (`node -v`).
  - Claude Code: `claude mcp add unblackbox --scope user -- npx -y unblackbox-mcp`
  - Codex CLI: `codex mcp add unblackbox -- npx -y unblackbox-mcp`
  - Gemini CLI: `gemini mcp add unblackbox npx -y unblackbox-mcp`
  - Cursor (`~/.cursor/mcp.json`), Windsurf, Claude Desktop, VS Code and other clients: add `"unblackbox": { "command": "npx", "args": ["-y", "unblackbox-mcp"] }` under `mcpServers` in the client's MCP config (VS Code uses `servers` in `.vscode/mcp.json`). If you can't edit that file yourself, show the snippet and where it goes.
- **No** → continue without it, record `MCP: declined` in `.unblackbox/journal.md` if the journal exists, and don't ask again.
Never install without that yes: it changes the user's tool configuration.

| Need | Tool |
|---|---|
| **Begin any session**: the app as systems, what they understand, what changed since, best next step | `start_here` |
| What happens when someone clicks or sends something; which system an error comes from | `follow_action` |
| Keep the right system names and groupings after reading the code | `save_systems` |
| Everything recorded about the user | `get_learning_profile` |
| Project overview, stack, ER diagram | `scan_project` |
| Every endpoint, which need login | `find_routes` |
| One file's contents and who uses it | `outline_file`, `dependency_graph` |
| Where a name is defined/used | `find_symbol` |
| Settings and secrets | `list_env_vars` |
| What each library is for | `explain_dependencies` |
| Things a learner should notice | `find_risks` (hints, not an audit) |
| How the project evolved, hotspots | `git_history` |
| Which files to read first | `reading_order` |
| Plain definition of a term | `explain_term` |
| What just changed | `explain_changes` |
| Record learning | `log_learning`, `record_quiz_result`, `record_teachback`, `set_level` |
| Remember wrong pictures and confidence | `record_quiz_result` / `record_teachback` with `confidence`, `misconception`, `fixedMisconception`; `get_learning_profile` returns `openMisconceptions` and `calibration` |
| Learning goal, path and progress | `set_preferences` (`goal`), `save_learning_path`; checks advance it via `record_quiz_result` / `record_teachback` with `stage` |
| Remember reply length, save the full map | `set_preferences`, `save_system_map` |
| Keep diagrams, build the visual notebook | `save_visual`, `open_learning_map` |
| One printable summary | `export_study_guide` |

`record_teachback` pairs with the teach-back technique: after a big explanation, ask the user to explain it back in their own words, then record it with your verdict.
