# Visuals: pick the right diagram for the idea

A diagram lets someone see in seconds what takes a page to describe, but only if it is the right kind of diagram and stays small. Use Mermaid (renders in GitHub, VS Code, Claude, Notion, Obsidian); fall back to ASCII if the client can't render it.

## Which diagram for which question

| The user wants to know... | Diagram | Mermaid |
|---|---|---|
| What are the parts and who talks to whom? | Architecture / context | `flowchart LR` |
| What happens, in order, when I click X? | Sequence | `sequenceDiagram` |
| What data is stored and how does it connect? | Entity-relationship | `erDiagram` |
| What states can a thing be in (order: pending → paid → shipped)? | State machine | `stateDiagram-v2` |
| How do the ideas relate (concepts learned)? | Concept map | `mindmap` or `flowchart` |
| Which branch does the code take? | Decision flow | `flowchart TD` |
| Where does the code live? | Folder map | ASCII tree with one-line notes |

For a first tour, the best pair is usually **architecture + sequence of one real action**. Add the **ER diagram** when the app stores data; it is the fastest way to understand most apps, because most features are "read or change these rows". The Unblackbox MCP `scan_project` tool generates the ER diagram from SQL/Prisma/ORM code automatically.

## Rules that make diagrams teach

1. **4 to 9 boxes.** More than that is two diagrams.
2. **Real names.** Label boxes with the user's terms: the system or part by its job (`Member system`, `Login check`). Add the file as a second line (`Login check<br/>middleware/auth.js`) only at L3+ or in a zoom-3 diagram of one part; for beginners file names on boxes turn a picture of the system back into a list of files.
3. **Verbs on arrows.** `-->|sends the order|` or `-->|checks login pass|`, not bare arrows. Technical labels like `POST /api/orders` are fine from L2 up; for beginners use plain verbs.
4. **Number the steps** in sequence diagrams (`autonumber`) so the text can refer to "step 3".
5. **Highlight the path that matters** (`classDef hot fill:#ffe4b5` or a ⚠️ on danger zones) and keep the rest plain.
6. **One sentence on how to read it**, right under the diagram.
7. **Diagram first, then text that walks through it.** The text should reference the diagram's labels.
8. Write labels in the user's language (Thai labels for a Thai speaker); keep code identifiers in English.

## Templates (from the example shop app)

**Sequence: one action end to end**

```mermaid
sequenceDiagram
  autonumber
  actor U as Customer
  participant FE as Web page<br/>public/app.js
  participant MW as Login check<br/>middleware/auth.js
  participant R as orders.js
  participant DB as shop.db
  participant S as Stripe
  U->>FE: clicks Checkout
  FE->>MW: POST /api/orders + token
  MW-->>FE: 401 if the token is invalid
  MW->>R: passes (req.user)
  R->>DB: check stock, save order, reduce stock (transaction)
  R->>S: create PaymentIntent
  R-->>FE: orderId + clientSecret
```

**State machine: lifecycle of a record**

```mermaid
stateDiagram-v2
  [*] --> pending: checkout
  pending --> cancelled: customer cancels
  pending --> paid: Stripe webhook (MISSING!)
  paid --> [*]
```
A state diagram is also a great way to reveal missing code: the "MISSING!" transition shows the user what the system can't do yet.

**ER: the data**

```mermaid
erDiagram
  users ||--o{ orders : "user_id"
  orders ||--o{ order_items : "order_id"
  products ||--o{ order_items : "product_id"
```

**Concept map: what the user has learned** (good for journal reviews)

```mermaid
mindmap
  root((shop-app))
    Frontend
      fetch API
      localStorage token
    Backend
      Express routes
      Middleware
    Data
      SQLite tables
      Transaction
```

## Saving diagrams

If the MCP tool `save_visual` is available, save each diagram worth keeping (architecture, main flows, data model, state machines). It builds `.unblackbox/learning-map.html`, a visual notebook the user can open in any browser, with diagrams, concepts and mastery. Tell the user the file path once.
