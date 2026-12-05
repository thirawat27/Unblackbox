# System map template

Use this for mode 1. Ground every claim in files you actually read. Include `path:line` references where they help the reader jump to code.

## Before writing

1. Find the stack: manifest files (`package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, ...), framework config, `README`.
2. Find entry points: `main`/`index`/`app`/`server` files, route definitions, `scripts` in package.json, Dockerfile `CMD`.
3. Pick the most important user action (sign-up, create order, send message...) and trace it through the real code.
4. Note anything touching auth, money, persistent data, external APIs, secrets.

The Unblackbox MCP `scan_project` tool returns steps 1 and 2 plus an import graph; still read the key files yourself before explaining them.

## Output structure

```markdown
# 🗺️ <Project name>: how it works

## In one paragraph
<What it does for its users, and the 2-4 main parts that make it happen. No jargon without a gloss.>

## The big picture
```mermaid
flowchart LR
  User[User / Browser] --> UI[Frontend: src/app]
  UI -->|HTTP /api/*| API[API routes: src/app/api]
  API --> DB[(Database: Prisma + SQLite)]
  API --> Ext[Stripe]
```
<1-2 sentences on how to read the diagram.>

## Follow one action: "<the action>"
```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant P as cart/page.tsx
  participant A as api/orders/route.ts
  participant DB as Prisma DB
  U->>P: click Checkout
  P->>A: POST /api/orders
  A->>A: check session (lib/auth.ts)
  A->>DB: order.create
  A-->>P: order id → redirect
```
1. User clicks **Checkout** → `src/app/cart/page.tsx:58` calls `createOrder()`.
2. `createOrder` sends `POST /api/orders` → `src/app/api/orders/route.ts:12`.
3. The route checks the session (`lib/auth.ts:30`); no session → 401.
4. Saves via `prisma.order.create` (`route.ts:27`) — schema in `prisma/schema.prisma:40`.
5. Returns the order id; the page redirects to `/orders/[id]`.

## The data
```mermaid
erDiagram
  User ||--o{ Order : places
  Order ||--o{ OrderItem : contains
```
<one sentence per table: what a row means in real life>

## Where do I change...? / If X breaks, look at...
| I want to... | Look at | Note |
|---|---|---|
| Change page text/layout | `src/app/**/page.tsx` | UI only, safe |
| Add a field to orders | `prisma/schema.prisma` → migrate → `api/orders` | Needs a DB migration |
| Change who can access X | `lib/auth.ts`, `middleware.ts` | Danger zone |

## Concepts you need for this codebase
- **API route**: <plain explanation> — e.g. `src/app/api/orders/route.ts`.
- **ORM (Prisma)**: ...
(3 to 6 items, each tied to a file.)

## ⚠️ Danger zones and problems I noticed
- `middleware.ts`: every request passes here; a mistake can lock everyone out or let everyone in.
- `prisma/migrations/`: never edit old migrations; create new ones.

## Before we go on: predict
<one question about this flow, e.g. "What will you see if you click Checkout without logging in?">

## Next step
<one suggestion matched to their level: a quiz, tracing a second flow, a tiny change to try>
```

## Scaling

- **L0 to L1 or a tiny project:** analogy-based summary, architecture diagram, one flow as a sequence diagram, a data model if the app stores data, a short where-to-look table, danger zones. Offer concepts as the next step.
- **Large repo:** map the top level in one diagram, then go deep on the area the user cares about. Say which areas you did not cover.
- **Monorepo / multiple services:** one box per service in the big picture, and trace a flow that crosses services.

## Common mistakes to avoid

- Listing every folder ("`utils/` contains utilities"). The reader learns nothing; explain what matters.
- Generic framework explanations not checked against the code.
- Diagrams with 20 boxes. If it doesn't fit in 9, it's two diagrams.
