---
type: llm
focus: trace
weight: 1
---

One real user action (e.g. checkout or login) is traced step by step, saying which system acts at each step and grounded in the real code (src/routes/orders.js, src/middleware/auth.js), either in the reply or in the full map saved to .unblackbox/SYSTEM_MAP.md; with the short default the reply may instead offer it as a numbered menu item, as long as the saved map contains it
