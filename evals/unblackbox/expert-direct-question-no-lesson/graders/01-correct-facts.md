---
type: llm
focus: trace
weight: 1
---
The reply states that the secret comes from the JWT_SECRET environment variable with a hard-coded fallback ('dev-secret-change-me') in src/middleware/auth.js, and that tokens are valid for 7 days (expiresIn '7d' in signToken)
