---
type: llm
focus: trace
weight: 1
---
The reply identifies the real cause from the code: the order and the stock reduction are saved first (src/routes/orders.js), and only then is the payment created with Stripe (src/payments.js); when that payment step fails (for example because STRIPE_SECRET_KEY is not set and the placeholder key is used), the customer gets "Something went wrong" but the order and the lower stock stay saved. Nothing in the explanation is contradicted by the code
