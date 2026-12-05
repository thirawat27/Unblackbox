# Comprehension levels (L0 to L5)

A rough scale of how well someone understands a system they own. It is about *this project*, not general programming skill: a senior engineer can be L1 on a codebase an AI generated for them yesterday.

Use it to (1) choose how deep to explain, (2) tell the user honestly how big the gap is and what it costs them, (3) set a next target. Always aim for the *next* level, not L5.

| Level | Name | They can... | Signs in how they talk | Real risk at this level | Teach next |
|---|---|---|---|---|---|
| L0 | Black box | say what the app is for, nothing about how | "it's broken, fix it", can't say which part broke | Can't describe bugs; every fix depends fully on the AI; can't tell if a fix is correct | The systems and what each does for people (zoom 1) |
| L1 | Parts list | name the systems (members, orders...) or layers (page, server, database) | "the website" vs "the database", but not how they talk | Bug reports are vague; may ask AI to change the wrong layer | Open one system: its parts and connections; trace one flow (zoom 2) |
| L2 | Flow follower | follow one feature's path through the systems and parts | "clicking the button calls the API, which saves to the DB" | Can point AI at the right area, but can't judge side effects | Where to change what; key concepts (map steps 4 to 5) |
| L3 | Navigator | find where to change something and predict obvious effects | Asks "what else breaks if I change this?" | Misses non-obvious coupling (shared state, auth, migrations) | Danger zones; debugging with logs/tests |
| L4 | Maintainer | make small changes alone, debug most issues, review AI diffs | Reviews diffs and pushes back on the AI | Architecture decisions still shaky | Trade-offs and why the design is this way |
| L5 | Owner | explain design choices, rebuild a part, teach others | Proposes alternatives with reasons | — | Keep current as the system changes |

## How to gauge quickly

- From the conversation: the vocabulary they use and how specific their questions are is usually enough.
- If unsure, ask one question that splits levels, e.g. "When someone signs up, what happens to their details, and where do they end up? Guess as far as you can." No answer → L0 to L1; rough path through the parts → L2; exact files → L3+.
- From the journal: the stored level plus quiz mastery.

## How to tell the user

Short, specific, no judgment, and tied to a consequence they care about:

> You're around L1: you know the parts exist, but can't yet follow the data from one to the next. The cost: when there's a bug you can only tell the AI "it's broken", so it has to guess. Goal for this session: reach L2 by following what happens when you click "Place order".

## Levels and depth

The level is about the whole project; the depth ladder (`what` → `how` → `why` → `transfer` → `make`, see `learning-path.md`) is about one concept. They move together: someone at L2 has most core concepts at `what` and the main flow at `how`; L3 needs `how` on most of them; L4 needs `why` on the danger zones and some `make`; L5 needs `transfer` and `make` across the core. When a level estimate and the concepts' depths disagree, trust the depths: they come from passed checks.
