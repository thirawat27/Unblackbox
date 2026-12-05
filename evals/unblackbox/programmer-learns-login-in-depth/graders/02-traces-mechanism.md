---
type: llm
focus: trace
weight: 1
---

The reply traces the mechanism step by step with the data that flows: email and password come in, the stored hash is compared, a token is signed and returned, the browser sends it back in the Authorization header, requireAuth verifies it before the order route runs
