---
type: llm
focus: trace
weight: 1
---

The change adds a cancel endpoint that only lets the order's owner cancel it (checks req.user.id)
