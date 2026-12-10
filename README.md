# Unblackbox

[![M8ven Score](https://m8ven.ai/badge/mcp/thirawat27-unblackbox-xty6kg?v=d18dfb8c60aee70e2ad98c684e76e8ca)](https://m8ven.ai/mcp/thirawat27-unblackbox-xty6kg?s=readme)

**Understand the code your AI writes.**

AI coding tools can build a working app in an afternoon. The catch: the person who asked for it often has no idea how it works. When it breaks they can't describe the problem, can't judge whether the AI's fix is right, and can't change anything safely. When you wrote code by hand, every bug taught you something about the system. With AI writing the code, that learning disappears.

Unblackbox puts the learning back, in small doses, without slowing you down. It ships as two parts that share one learning journal:

| Part | Folder | Works with |
|---|---|---|
| **Agent skill** | [`skills/unblackbox`](skills/unblackbox/SKILL.md) | Claude Code, Codex, Cursor, OpenCode and other agents that support skills |
| **MCP server** (27 tools) | [`mcp/`](mcp/README.md) | Any MCP client: Claude Desktop, Claude Code, Cursor, VS Code, Windsurf... |

Use either one alone, or both together for the best results.

## How it feels to use

You don't learn commands. Ask in your own words, then answer with a number, "next" or "huh?".

- **Your app as systems, not files.** "Your shop has 5 systems: screens, members, products, orders, payments", with what each does and what it asks the others for.
- **One action, start to end.** "What happens when a customer places an order?" becomes one short story across every file involved, including each place it can stop and the message the customer sees.
- **You see how far you've come.** "You understand 2 of 5 systems", counted only when you pass a check.
- **It knows what it is unsure about.** Names and steps it only guessed are checked in the code first, and the right answer is remembered for next time.
- **It notices when the AI changes something you already learned**, and tells you what is different now.

## What it does

1. **System map.** A plain-language tour of *your* project: an analogy, an architecture diagram, one real user action traced step by step through the actual files, the data model, "where do I change X / where do I look when Y breaks", how to run, debug and release it, and the danger zones.
2. **Explain-as-you-go.** After the AI changes code, a short *Learning note*: what changed, why, one concept worth learning, how to check it yourself, and a small change to try. When something breaks, it debugs *with* you: what the error means, which system it came from, where the real error message was, how to tell it's really fixed, and how to describe it to an AI next time.
3. **Quizzes.** 3 to 5 questions about your own code (explain, locate, trace, predict, debug, trade-off) with confidence ratings, which catch the "I thought I understood it" illusion. A wrong answer is treated as a clue: it names the wrong idea behind it, teaches against that idea, and brings it back in a later warm-up until it's gone.
4. **Short by default.** Each answer teaches one main idea in about a minute of reading, in plain words with every technical term explained, and ends with a numbered menu of what to open next; the full map is saved to `.unblackbox/SYSTEM_MAP.md`. Say "more detail" or "shorter" and it remembers.
5. **Learn in depth, not just the gist.** Want to become able to write the code yourself? Each idea goes down a ladder, *what* it does → *how* the real code does it → *why* it was built that way → the general principle → *you write it*, and every step ends with one check question: you move on only when you pass. A learning path built from your project continues where you stopped last time (`.unblackbox/LEARNING_PATH.md`).
6. **Learning journal.** `.unblackbox/` in your project remembers what you learned, schedules reviews (spaced repetition) and builds a visual notebook, `learning-map.html`, with your progress per system, recall cards, diagrams and concepts.

### Comprehension levels

| L0 | L1 | L2 | L3 | L4 | L5 |
|---|---|---|---|---|---|
| Black box | Knows the parts | Follows a flow | Knows where to change things | Maintains it alone | Could rebuild it |

Unblackbox tells you where you are and teaches toward the next level. See [comprehension-levels.md](skills/unblackbox/references/comprehension-levels.md).

### Built on learning science

Cognitive load theory, dual coding (words and diagrams), PRIMM (Predict, Run, Investigate, Modify, Make), scaffolding and fading, mastery learning, elaboration and transfer, retrieval practice with spacing, Bloom's taxonomy, and teach-back. See [pedagogy.md](skills/unblackbox/references/pedagogy.md).

It reads the moment: a full lesson when you're learning, a quick fix first when something is on fire, and a straight answer with no lesson when you're an experienced developer who just wants a fact. It replies in your language. Thai and English were both tested.

## Install

### Skill

```bash
npx skills add thirawat27/Unblackbox
```

Or install it for one agent only, for example Claude Code:

```bash
npx skills add thirawat27/Unblackbox --skill unblackbox -a claude-code
```

### MCP server

No download or build needed; it runs locally through `npx` (Node.js 20+), so your code never leaves your machine.

```bash
claude mcp add unblackbox --scope user -- npx -y unblackbox-mcp
```

Other clients (Cursor, Claude Desktop, Windsurf, VS Code...) add this to their MCP config:

```json
{ "mcpServers": { "unblackbox": { "command": "npx", "args": ["-y", "unblackbox-mcp"] } } }
```

With the skill installed you can skip this step: the first time you use it, the agent offers to install the MCP server for you.

See [mcp/README.md](mcp/README.md) for other clients and the full tool list.

## Try it

Ask your agent, inside a project the AI built for you:

- "I don't understand how this project works. Can you explain it?"
- "What did you just change, and why?"
- "Quiz me on how login works in this app."
- "What happens when a customer clicks Pay?"
- "What have I learned so far?"
- "I want to be able to write this myself. Make me a learning plan."

[`examples/shop-app`](examples/shop-app) is a small Express + SQLite + Stripe shop you can practise on.

## Repository layout

```
skills/unblackbox/   the agent skill (SKILL.md + references)
mcp/                 the MCP server (TypeScript)
examples/shop-app/   sample "vibe-coded" app used in tests
evals/unblackbox/    test cases for the skill (`node evals/check.mjs` checks them)
evals/trigger-queries.json   should / shouldn't trigger queries for tuning the skill description
evals/benchmark-report.mjs   readable benchmark.md from a skill-creator benchmark.json
```

## License

Copyright (c) 2026 Thirawat Sinlapasomsak. All rights reserved.

Unblackbox is **free for personal, educational and non-commercial use** under the [Unblackbox Personal Use License](LICENSE). You may not redistribute it, use it commercially, rebrand it, or present it as your own work without written permission. Your own code and the `.unblackbox/` files it creates in your projects belong to you.

When you mention or show Unblackbox, please credit it as **Unblackbox by Thirawat Sinlapasomsak**.
