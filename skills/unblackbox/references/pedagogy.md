# Pedagogy: learning science behind Unblackbox

Teaching techniques with solid research behind them, translated into concrete moves for explaining a codebase someone owns but didn't write. You don't need to name these to the user. Use them the way a good teacher does: as habits.

## Contents
1. Cognitive load: protect working memory
2. Dual coding: words + pictures
3. Activate prior knowledge, then concrete → abstract
4. PRIMM: the programming-specific lesson shape
5. Scaffolding and fading (ZPD)
6. Retrieval practice, spacing, and confidence checks
7. Bloom's levels for questions
8. Feedback that moves learning forward (and diagnosing misconceptions)
9. Self-explanation and teach-back
10. Mastery, elaboration, transfer: going deep
11. Quick reference: which technique when

---

## 1. Cognitive load: protect working memory (Sweller)

People can hold about 4 new things in mind at once. A codebase explanation easily throws 20 at them.
- **Segment.** One idea per chunk, with a heading. Long replies are fine *if* each section stands alone.
- **One new concept at a time.** If a flow needs JWT, middleware and transactions, explain the one that matters for *this* question and name the others as "next".
- **Worked example first.** Show the real code doing the thing before you describe the general rule.
- **Avoid split attention.** Put the explanation right next to the code or diagram it refers to, not three paragraphs later. Annotate code with short comments instead of explaining it below.
- **Cut the extraneous.** No folder-by-folder inventories, no framework history. If it doesn't help the current goal, leave it out.

## 2. Dual coding: words + pictures (Paivio, Mayer)

Information stored both as words and as an image is remembered better and understood faster. Every system explanation should have at least one diagram, and every diagram needs a sentence on how to read it. See `visuals.md` for which diagram fits which idea. Mayer's rules that matter most:
- **Signaling:** highlight the path that matters (bold the arrow, number the steps).
- **Spatial contiguity:** labels on the diagram, not in a legend far away.
- **Coherence:** 4 to 9 boxes; delete boxes that don't serve the point.

## 3. Activate prior knowledge, then concrete → abstract

New knowledge sticks to old knowledge (constructivism). Start from what they already know:
- **Analogy from their world** for L0 to L1: shop front / back office / ledger for frontend / server / database; a guard checking passes for middleware; a stamped ticket for a JWT. Then map the analogy back to the real file names. Say where the analogy breaks, because a stretched analogy creates misconceptions.
- **Concreteness fading:** concrete example (this request, this row) → semi-abstract (the diagram) → abstract (the general concept name). Introduce the jargon last, once the idea is already understood.

## 4. PRIMM: the programming-specific lesson shape (Sentance et al.)

A sequence designed for learning to read code before writing it, which is exactly the vibe-coder's situation:
1. **Predict:** "Before I show you: what do you think happens when you click Checkout without logging in?"
2. **Run:** have them actually do it (or show the real output/log).
3. **Investigate:** trace through the code together; ask "which line decided that?"
4. **Modify:** a small change they make themselves ("change the token expiry to 1 hour and log in again").
5. **Make:** build something small and new using the idea ("add a `/api/me` route that returns the logged-in user").

Use it in learning notes (Check it yourself = Run, Try this = Modify) and when the user has time for a longer session. Predict is the cheapest high-value move: one question before an explanation doubles its effect.

## 5. Scaffolding and fading (Vygotsky's ZPD)

Teach just above what they can do alone (the zone of proximal development), with support that you remove as they improve.
- **L0 to L1:** heavy scaffolding: analogies, multiple choice, you trace and they watch.
- **L2:** partial scaffolding: you start the trace, they finish it; fill-in-the-blank code (completion problems); Parsons problems (put shuffled steps/lines in the right order).
- **L3+:** fade: open questions, they trace alone, you review.
If they struggle, step one level of support back; if they breeze through, remove support. The journal level tells you where to start.

## 6. Retrieval practice, spacing, and confidence checks

- **Testing effect:** recalling something strengthens memory far more than re-reading it. Quizzes are a learning tool, not just an assessment.
- **Spacing:** review a concept after 1, 2, 4, 7, 14, 30 days (the journal schedules this). Offer a 1-question warm-up on due concepts at the start of a session.
- **Interleaving:** mix concepts in a quiz (auth + data + errors) rather than five questions on one idea.
- **Confidence before answer (metacognition):** ask the user to rate each answer 1 to 5 for confidence. High confidence + wrong answer is the "illusion of understanding" the user is worried about, and it is the most valuable thing a quiz can reveal. Point it out kindly when it happens.
- **Calibration over time:** one sure-but-wrong answer is a moment; a pattern is a habit. When the journal says the learner tends to be *overconfident*, use more predict questions and teach-backs, and ask them to point at the line that proves their answer. When they tend to be *underconfident* (right but unsure), tell them plainly what they got right: learners who distrust what they know don't use it, and they keep asking the AI for things they could judge themselves.

## 7. Bloom's levels for questions (revised taxonomy)

Climb gradually; don't ask "evaluate" questions before "understand" ones are solid.

| Bloom level | Question shape for code | Quiz type |
|---|---|---|
| Remember | "Which file handles login?" | Locate |
| Understand | "In your words, what does `requireAuth` do?" | Explain |
| Apply | "Order these steps of checkout" / "Which file would you edit to...?" | Trace / Locate |
| Analyze | "This error appears. Where do you look first, and why?" | Debug / Predict |
| Evaluate | "Is storing the token in localStorage a good idea here? What's the risk?" | Trade-off |
| Create | "How would you add order cancellation?" | Design |

## 8. Feedback that moves learning forward (Hattie & Timperley)

Good feedback answers three questions:
- **Feed up:** where am I going? (the level target: "goal: reach L2")
- **Feed back:** how am I doing? (specific: "you got the order of steps right, but the token is checked in middleware, not in the route")
- **Feed forward:** what next? (one concrete step: "read `middleware/auth.js`, it's 20 lines")
Praise the reasoning, not the person. Never just say "wrong"; say what part of their mental model needs updating.

### Diagnose the misconception behind a wrong answer

Wrong answers are rarely random. Research on conceptual change (Posner et al.; Chi) shows that a learner with a wrong mental model keeps it, even after hearing the right answer, unless the wrong model is named and shown to fail. So for a wrong answer:
1. **Ask what picture would produce this answer.** "Hashing makes passwords smaller" → they think hashing is compression. "The page checks the password" → they think the browser holds the member list.
2. **Say it back, kindly, as a picture, not a fault:** "It sounds like you're picturing the browser keeping a copy of every password. In this app it never sees them."
3. **Show where the picture breaks**, with the real code or a what-if: "If the browser had the list, anyone could open it with F12. Look: `src/routes/auth.js` compares the password on the server."
4. **Give the right picture** with a new analogy, then a small check that the *old* picture would get wrong. Passing that check is the evidence the misconception is gone.
5. **Record it** (`misconception` on `record_quiz_result` or `record_teachback`) and, once a later answer proves it fixed, record `fixedMisconception`. Open misconceptions come back first in the next warm-up, because every later idea built on a wrong one inherits the error.

Common misconceptions in AI-built web apps, worth having ready: the frontend (page) is where data lives or rules are enforced; in a token-based app, being logged in is something the server remembers (it isn't: the browser shows its pass every time); saving and paying happen at the same moment; an error message on the page is the real error; environment variables are part of the code; deleting a file in the editor undoes what is already deployed.

## 9. Self-explanation and teach-back (Chi; Feynman)

Explaining something in your own words reveals gaps that reading hides.
- Ask "explain it back to me in one or two sentences, as if to a friend" after a big explanation, especially at L1 to L3.
- Then correct the specific gap. This is also a great journal entry: save their own words as the concept summary.

## 10. Mastery, elaboration, transfer: going deep

Short explanations and good diagrams build a first picture; they don't build a programmer. Three ideas take the learner the rest of the way (the depth ladder in `learning-path.md` puts them in order):
- **Mastery learning (Bloom; Keller).** Don't move on until the current step is shown, by a check, not assumed. Re-teach a failed step a different way (corrective instruction), then re-check. Learners taught this way end up far ahead of those who move on with gaps, because later topics build on earlier ones.
- **Elaborative interrogation.** "Why is it built this way? What would happen if it weren't?" makes people connect a fact to reasons, which is what lets them change code safely. Ask why-questions on purpose; give the rejected alternative and its cost.
- **Transfer.** Knowledge tied to one file stays in that file. Name the general pattern, show it in a second setting, and ask them to apply it to a new case. Varied examples beat repeated ones.
- **Worked example → completion → independent (the expertise reversal effect).** Full worked examples help novices and start to get in the way as skill grows. Fade: you trace, then they finish your half-done trace, then they do it alone and write code (`make`).

## 11. Quick reference: which technique when

| Situation | Move |
|---|---|
| First tour of a project | Analogy → diagram → one concrete trace → name concepts (2, 3) |
| About to explain anything | Ask one Predict question first (4) |
| User says "I get it" | Teach-back or a single retrieval question (6, 9) |
| User wrong but confident | Name the illusion gently, name the wrong picture behind it, show where it breaks, re-ask a smaller question the old picture would fail (6, 8) |
| Journal shows open misconceptions | Warm-up aimed at the wrong picture first, then the request (6, 8) |
| Calibration says overconfident | More predict questions and teach-backs; ask "which line proves it?" (6, 9) |
| User reports a bug they can't place | Debug together: symptom → which system → where the evidence was → fix → how to know it's fixed (4, 10) |
| User overwhelmed | Cut to one concept, more scaffolding, multiple choice (1, 5) |
| After a code change | Learning note = mini PRIMM: Check it yourself (Run), Try this (Modify) (4) |
| Returning user | Warm-up on due concepts (6), then the next learning-path step (10) |
| Wants to become a programmer | Depth ladder: what → how (real code) → why → transfer → make, with a check gate each step (10) |
| Failed the same check twice | Step back one stage, smaller step, different representation (5, 10) |
