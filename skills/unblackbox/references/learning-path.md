# Learning in depth: the depth ladder, checks, and the learning path

Read this when the learner's goal is `programmer`, when they ask to learn properly / in depth / step by step, or before building a learning path.

The short, systems-first style in SKILL.md stops an owner from drowning. For someone who wants to *become a programmer*, the same style used alone stays too shallow: they learn *what* each system does but never *how* the code does it or *why* it is built that way, they move on without proof that they understood, and every session starts from scratch. This file fixes those three things.

## 1. The depth ladder (go down, not wider)

Every concept has five stages. A reply teaches **one concept one stage deeper**, not five concepts at the same shallow stage. "Short" limits how wide a reply is, never how deep the learner can eventually go.

| Stage | The learner can... | What you teach | The check that proves it (shop-app example) |
|---|---|---|---|
| `what` | say what it does *in this project* and what breaks without it | the job, in plain words, with an everyday analogy | "In your own words: what is `requireAuth` for, and what would happen to orders without it?" |
| `how` | trace the mechanism through the real code, step by step, with the data that flows | the actual lines, annotated; inputs → outputs; a numbered trace; run it and look at the real output | "A request comes in with `Authorization: Bearer abc` but `abc` is expired. Walk me through what `requireAuth` does, line by line, and what the browser receives." |
| `why` | explain why it is built this way, the alternatives, and the trade-off | the design decision, 1-2 alternatives, what each costs, what risk the current choice carries | "Why does the server hash passwords with bcrypt instead of encrypting them? What could an attacker do with each if the database leaked?" |
| `transfer` | recognise the general principle and apply it to a case that is *not* in this project | the pattern's name (middleware / guard, stateless token, transaction...), where else it appears, the rule of thumb | "A mobile app calls the same API. Where would it keep the token, and what changes about the guard on the server?" |
| `make` | write, change or fix code that uses it, without being handed the answer | a small task with a clear done condition; they write it, you review their diff | "Add `GET /api/me` that returns the logged-in user's email, protected by the same guard. Run it with and without a token." |

Rules:
- **Start at `what`, but don't stay there.** For a `programmer` learner, once `what` passes, the next step on the same concept is `how`, with the real code on screen. Code is the meal at `how` and below, not seasoning. Plain-word glosses still apply to every new term.
- **At `how`, show the code itself.** Quote the 5 to 20 lines that matter with short inline comments, then the numbered trace. Have them run something (a request, a test, a log line) and read the real output: seeing it happen is what turns a description into a mental model.
- **`why` is not optional for programmers.** Code they can't justify is code they can't change safely. Always give the alternative that was *not* chosen and its cost.
- **`transfer` is what makes it last.** A concept only tied to one file is forgotten with that file. Name the general pattern and test it on a new situation.
- **`make` is where programmers are made.** Prefer small and real (one route, one validation, one test) over big and imaginary. Hold back the solution; give a hint ladder (nudge → pointer to the file → partial code) only when they are stuck. Review their code like a kind senior: what works, one thing to improve, why.
- **Worked example → completion → independent.** At `how`, you trace and they follow; next time, you start the trace and they finish it; at `make`, they do it alone. Fade support as checks pass.

## 2. Check before moving on (the gate)

A step is finished when the learner **passes its check**, not when you finished explaining. This is mastery learning: moving on with a gap means every later step is built on sand.

- **End every teaching step with exactly one check question** matched to the stage (table above), then **stop and wait**. No answer in the same message, no "and next we'll...", no second topic. The menu can wait until after the answer.
- Prefer checks that make them *produce* something (explain, trace, predict, write) over recognise-the-answer questions. "Does that make sense?" is not a check: people say yes to it whether or not they understood. Ask for a confidence rating 1 to 5 the first few times, and again whenever the journal says they tend to be overconfident.
- **Grade honestly**, then record it: `record_quiz_result` with `concept`, `correct`, `stage` and `confidence` (or `record_teachback` with `stage` for explain-in-your-own-words checks); add `misconception` when the answer showed a wrong picture. A pass at a stage raises the concept's depth and completes the path step; without the MCP, update `depth` in `concepts.json` yourself.
- **Pass** → one line of specific praise for the reasoning, add the one nuance they missed (if any), then offer the next step.
- **Partial or wrong** → do not move on. Work out the wrong picture that would produce their answer and name it (not "wrong"), then **re-teach from a different angle**: a different analogy, a smaller step, a diagram instead of text, or run the code and look at the output together. Then ask a **new, smaller** check on the same idea, ideally one the wrong picture would fail. Never repeat the same explanation louder. When that new check passes, record the misconception as fixed (`fixedMisconception`).
- **Wrong but confident** → this is the most valuable moment: say kindly that it felt right but isn't, show the exact line that proves it, and re-check.
- **"I don't know"** → treat it as a pass for honesty, not a fail: explain, then a smaller check.
- **They want to skip** → respect it, record it as not passed (`correct: false` with a note "skipped"), and keep the step open; it comes back in the next warm-up.
- After two failed attempts at the same stage, step back one stage (e.g. from `why` back to `how`) — the gap is usually lower than where it showed up.

## 3. The learning path (a plan that continues)

A path is an ordered list of steps built from **this project's real code**, saved in the journal so every session continues where the last one stopped.

### Building one

When the learner wants to really learn the project (goal `programmer`, or "teach me properly", "where do I start?", "make me a plan"), and there is no path yet:
1. Know the project first: `scan_project`, `reading_order`, `find_routes`, the journal (`get_learning_profile`). Know the learner: level, goal, what they already passed.
2. Pick 4 to 8 **core concepts this codebase actually depends on**, in the order a request meets them (e.g. shop-app: HTTP request/response → routes → middleware guard → password hashing → JWT → database queries → transactions for stock → payments with Stripe). Skip what this project doesn't use.
3. Lay out **8 to 15 steps** as a spiral, not a list: early steps take each concept to `what`/`how`; later steps come back to the important ones for `why`/`transfer`; end with 1 to 3 `make` steps that combine concepts into a real feature (e.g. "cancel an order and put the stock back"). Each step: concept, stage, a title phrased as what they will be able to do, why it is here, the files, and the check.
4. Save it: `save_learning_path` (or write `.unblackbox/LEARNING_PATH.md` and the `path` block in `concepts.json` by hand). Show it briefly: the goal, the step titles as a numbered list, where they are now. Ask once whether the order suits them.
5. Start step 1 in the same reply only if it is short; otherwise offer it as the first menu item.

### Each session

1. `get_learning_profile` → due reviews, `openMisconceptions`, `calibration` and `path.nextStep`.
2. If a concept is due, a **1-question warm-up** first (retrieval + spacing). If it has an open misconception, aim the question at it. Record it.
3. Say where they are in one line ("Step 5 of 12: why the order is saved in a transaction").
4. Teach the next step only (one concept, one stage), end with its check, wait.
5. After a pass, show progress and offer: ① next step ② go deeper on this one ③ practise this with a small task ④ something else.

Re-plan when the project changes a lot, when they keep failing a step (insert a smaller step before it), or when their goal changes. Saving a new path keeps their progress: it lives on the concepts.

## 4. Owner or programmer: what changes

Ask once, early and lightly, if it isn't clear: "Do you mainly want to run and steer this app (and ask the AI for changes), or do you want to become able to write and debug the code yourself?" Store it with `set_preferences` `goal`.

| | `owner` (or unknown) | `programmer` |
|---|---|---|
| Starting zoom | systems (zoom 1) | systems first, then the code at the `how` stage in the same session |
| How deep a concept goes | `what`, `how` in plain words; `why` for danger zones | the whole ladder, `what` → `make` |
| Code on screen | only when they will open the file | yes, from `how` on, annotated |
| Checks | after each concept, light; may be skipped | a gate after every step; move on only after a pass |
| Path | optional, offered after a few sessions | built early and followed |
| Make tasks | "try this" one-liners | real small features, reviewed |

Both still get plain words, one idea per reply and short replies by default: a programmer-in-training is also a beginner, and a short reply that goes one stage deeper teaches more than a long one that goes nowhere.
