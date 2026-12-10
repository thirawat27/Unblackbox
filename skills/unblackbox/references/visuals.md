# Visuals: pick the right diagram for the idea

A diagram lets someone see in seconds what takes a page to describe, but only if it is the right kind of diagram and stays small. Use Mermaid (renders in GitHub, VS Code, Claude, Notion, Obsidian); fall back to ASCII if the client can't render it.

## Which diagram for which question

| The user wants to know... | Diagram | Mermaid |
|---|---|---|
| What are the parts and who talks to whom? | Flowchart of the systems | `flowchart TD` |
| What happens, in order, when I click X? | Flowchart of the action | `flowchart TD` |
| What data is stored and how does it connect? | Entity-relationship | `erDiagram` |
| What states can a thing be in (order: pending → paid → shipped)? | State machine | `stateDiagram-v2` |
| How do the ideas relate (concepts learned)? | Concept map | `mindmap` or `flowchart` |
| Which branch does the code take? | Decision flow | `flowchart TD` |
| Where does the code live? | Folder map | ASCII tree with one-line notes |

**The standard flowchart is the default.** Most people have met one before and can read it top to bottom without being taught; a sequence diagram (`sequenceDiagram`, vertical lines with arrows across) has to be learned first, so use it only for `programmer` learners who need to see messages going back and forth, or when the user asks for one.

Use the standard shapes, the same way every time:

| Shape | Means | Mermaid |
|---|---|---|
| Oval | start or end | `A(["Customer clicks Checkout"])` |
| Box | something is done | `B["Orders: gets the request"]` |
| Diamond | a question with a Yes way and a No way | `C{"Logged in?"}` |
| Cylinder | data is looked up or saved | `D[("Save: order")]` |
| Double-edged box | another company's service | `E[["Ask Stripe"]]` |
| Red box | it stops here, with the message people see | `X["Stops: Login required"]:::stop` |

For a first tour, the best pair is usually **the systems + one real action**. The MCP tools `start_here` and `follow_action` return both as ready flowcharts, with Thai labels when you pass `language: "th"`. Add the **ER diagram** when the app stores data; it is the fastest way to understand most apps, because most features are "read or change these rows". The Unblackbox MCP `scan_project` tool generates the ER diagram from SQL/Prisma/ORM code automatically.

## Rules that make diagrams teach

1. **4 to 9 boxes** on the main path, read from top to bottom. More than that is two diagrams. No crossing lines if you can avoid them.
2. **Real names.** Label boxes with the user's terms: the system or part by its job (`Member system`, `Login check`). Add the file as a second line (`Login check<br/>middleware/auth.js`) only at L3+ or in a zoom-3 diagram of one part; for beginners file names on boxes turn a picture of the system back into a list of files.
3. **Verbs on arrows.** `-->|sends the order|` or `-->|checks login pass|`, not bare arrows. Technical labels like `POST /api/orders` are fine from L2 up; for beginners use plain verbs.
4. **One question per diamond**, answered Yes or No. The Yes way continues down; the No way goes sideways to what the person sees.
5. **Highlight the path that matters** (`classDef hot fill:#ffe4b5` or a ⚠️ on danger zones) and keep the rest plain.
6. **Say how to read it and what the symbols mean**, right under the diagram: one sentence on where to start, then one short line per symbol that is really in it ("yellow diamond = a check, follow Yes or No"). `start_here` and `follow_action` return these lines as `symbols`. Later in the same conversation, explain only a symbol they have not seen yet; give the full list again whenever they ask.
7. **Diagram first, then text that walks through it.** The text should reference the diagram's labels.
8. Write labels in the user's language (Thai labels for a Thai speaker); keep code identifiers in English.

## First chart for a complete beginner

At L0, and again after "huh?" / "งง", draw 4 to 6 boxes: the start, the two or three moments that matter, the end. Merge checks, leave out what is technical, and offer the full chart from `follow_action` as "see every step". A chart they finish beats a complete one they skip.

## Templates (from the example shop app)

**Flowchart: one action end to end**

```mermaid
flowchart TD
  A(["Customer clicks Checkout"]) --> B{"Members: logged in?"}
  B -->|Yes| C[("Products: look up price and stock")]
  B -->|No| X1["Stops: Login required"]:::stop
  C --> D{"Orders: enough stock?"}
  D -->|Yes| E[("Save the order, take the stock off")]
  D -->|No| X2["Stops: Not enough stock"]:::stop
  E --> F[["Payments: ask Stripe to charge"]]
  F --> G(["Customer sees the order number"])
  classDef stop fill:#ffe0de,stroke:#c0352b,color:#14202b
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
