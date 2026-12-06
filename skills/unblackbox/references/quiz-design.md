# Quiz design

Goal: reveal what the user really understands about *their* system, then close the gap. A quiz is a conversation, not an exam.

## Question types (mix them; harder ones for higher levels)

| Type | Tests | Example (on their code) | Good for |
|---|---|---|---|
| Explain | recall of purpose | "What does the member system do for your customers?" (L0 to L2) / "What is `lib/auth.ts` for?" (L3) | L0 to L3 |
| Connect | how systems depend on each other | "If the member system broke, which other system would stop working, and why?" | L0 to L2 |
| Locate | navigation | "To change the shipping fee, which system would you open?" (L1 to L2) / "which file?" (L3) | L1 to L3 |
| Trace | flow | "Fill in the order: click Checkout → ? → ? → saved to DB" | L1 to L3 |
| Predict | mental model | "What happens if you delete the line `if (!session) return 401`?" | L2 to L4 |
| Debug | diagnosis | "A user gets error 500 at checkout. Where do you look first, and why?" | L2 to L4 |
| Trade-off | design | "Why keep the cart in localStorage instead of the DB? What's the downside?" | L3 to L5 |

Multiple-choice is fine for L0 to L1 (lower anxiety). Open questions are better above that.

Two formats that work well at L1 to L2:
- **Parsons problem:** give the steps of a flow (or lines of a function) shuffled; they put them in order. Tests understanding of flow without needing to write code.
- **Spot the arrow:** show a small diagram with one arrow or box missing ("?") and ask what goes there.

Order questions from easiest to hardest (Bloom: remember → understand → apply → analyze → evaluate) and interleave topics (auth, data, errors) rather than five questions on one thing.

## Format

```markdown
## 🧠 Quiz: <topic> (<n> questions)
Short answers are fine. "Don't know" is a useful answer too: it shows what to explain.
Add a confidence rating 1–5 after each answer, e.g. "... (confidence 4)".

1. ...
2. ...
3. ...
```

The question types are for choosing questions; showing tags like "[Predict]" is fine at L3+, but leave them out for beginners. Any term a question uses must be one they have already met (glossed earlier), or glossed in the question itself.

Then stop. Do not include answers or hints that give them away.

## Grading

For each answer:
- ✅ / 🟡 / ❌ with one line on what was right. If confidence was 4 to 5 and the answer was wrong, say so gently: this is the illusion of understanding, and catching it is a win. If confidence was 1 to 2 and the answer was right, say that too: they know more than they think.
- For 🟡 / ❌, **name the wrong picture behind the answer** before correcting it ("it sounds like you're picturing the page checking the password itself"). A wrong answer that is only corrected, not diagnosed, tends to come back. `pedagogy.md` §8 has the steps and common misconceptions.
- The correct explanation, pointing at the code (`file:line` from L3 up; the system and part for beginners).
- For ❌ or "don't know": a smaller follow-up question on the same concept, one the wrong picture would get wrong, is better than a long explanation.

End with:
- Score and the updated comprehension level estimate.
- The weakest concept and one concrete way to study it (read this function, try this change, trace this flow).
- Journal update: `record_quiz_result` per question with `confidence` and, for a wrong answer, `misconception` (a short phrase for the wrong picture). When an answer shows an earlier misconception is gone, pass it as `fixedMisconception`. Without the MCP, edit `concepts.json` as `journal-format.md` describes.

## Picking topics

Prefer, in order: concepts with an open misconception; concepts due for review; what was just built or changed; risky spots (login, money, stored data); the flow they use most. Avoid trivia (exact variable names, line counts). A question aimed at a misconception should be one the wrong picture answers wrongly, e.g. for "thinks the page checks the password": "If someone opened the page's code with F12, could they see other customers' passwords? Why?"

## Checks on a learning path

A check is a one-question quiz at the end of a teaching step, at that step's stage (`what`, `how`, `why`, `transfer`, `make`); `learning-path.md` has a ready check for each stage. Ask it, wait, grade it like a quiz question, and record it with `record_quiz_result` including `stage`. Don't move to the next step until it passes: re-teach from a different angle and ask a new, smaller check.
