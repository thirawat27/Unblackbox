# System map template

Use this for mode 1. Ground every claim in files you actually read. Include `path:line` references where they help the reader jump to code.

## Before writing

1. Find the stack: manifest files (`package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, ...), framework config, `README`.
2. Find entry points: `main`/`index`/`app`/`server` files, route definitions, `scripts` in package.json, Dockerfile `CMD`.
3. Pick the most important user action (sign-up, create order, send message...) and trace it through the real code.
4. Note anything touching auth, money, persistent data, external APIs, secrets.
5. Find how it is operated: README "build/run/test" sections, package scripts, `Makefile`/`justfile`, `scripts/`, `.github/workflows/` (what runs on push, on tag), `Dockerfile`, `CONTRIBUTING`/`RELEASING` docs, version files, git tags. Search the code for error messages users will see and for env vars that switch on debugging (`DEBUG`, `LOG_LEVEL`, `VERBOSE`, `*_TRACE`, `*_DUMP`, `NO_*`, `HEADLESS`...).

The Unblackbox MCP helps: `scan_project` (stack, scripts, entry points, import graph), `list_env_vars` (every env var with file:line, which reveals debug switches), `git_history` (tags and release commits), `find_risks`. Still read the key files yourself before explaining them.

## Short first reply (detail `short`, the default)

```markdown
# 🗺️ <Project>: the short version
<3-5 line summary with an everyday analogy>

```mermaid
flowchart LR
  ...4-6 boxes...
```

| If... | Look at |
|---|---|
| <most likely failure/change 1> | `path` |
| <2> | `path` |
| <3 (optional)> | `path` |

⚠️ <one line, only if something can cost money, data or security soon>

**Guess first:** <one question (optional)>

📄 Full map saved to `.unblackbox/SYSTEM_MAP.md`
**Open next:** ① follow one customer action step by step ② how to start it / what to do when it breaks ③ risky spots ④ what data it stores ⑤ quiz me
```

Keep this to about 15 to 25 lines (a minute to read). For L0 to L1, every label above is in everyday words: diagram boxes say "Shop pages" or "Login check" with the file name as a second line, the table rows are things the user would notice ("customers can't log in"), and errors are described by what they see ("a message saying you're not logged in") with the code (`401`) in brackets. The template headings ("Predict", "Danger zones", "Trace") are for you; write them in plain words in the user's language.

Everything below is the full map: it goes into `.unblackbox/SYSTEM_MAP.md` for `short`, or into the chat for `normal` / `detailed`.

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

## Run, debug, release
**Run and test**
| Goal | Command | Notes |
|---|---|---|
| Install / set up | `npm install` | once, or after dependencies change |
| Run locally | `npm run dev` → http://localhost:3000 | needs `.env` (see `.env.example`) |
| Run the tests | `npm test` | must pass before every release |

**When something goes wrong**
| You see... | It broke in... | First thing to try |
|---|---|---|
| `401 Unauthorized` on checkout | login/session (`lib/auth.ts`) | log in again; check `JWT_SECRET` is set |
| `PrismaClientInitializationError` | database connection | check `DATABASE_URL`, run `npx prisma migrate dev` |
| White page in the browser | frontend build | open the browser console (F12) for the real error |

Debug switches: `DEBUG=app:*` (verbose logs), `LOG_LEVEL=debug`.

**Hidden steps (easy to forget)**
- Changed `prisma/schema.prisma`? → run a migration, or the app crashes at start-up.
- Changed env vars? → update `.env.example` and the hosting dashboard too.

**Release**
1. Bump the version in `package.json`, push a tag `v1.2.3`.
2. `.github/workflows/release.yml` runs tests and deploys on that tag.
3. After deploy: open the site, try the main flow once.
(If the repo has no release process, say so: "There is no release script; today it ships by ...".)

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
- **Large repo:** map the top level in one diagram (every major part in one line), go deep on the area the user cares about, and still give the full run/debug/release section for the whole system. Say which areas you did not cover.
- **Monorepo / multiple services:** one box per service in the big picture, and trace a flow that crosses services.

## Common mistakes to avoid

- Writing for an engineer when the reader is a beginner: a reply full of correct but unexplained terms (endpoint, JWT, middleware, migration, env var) reads as noise. Every term gets a plain gloss on first use, and at L0 to L1 keep to a handful of new terms per reply. Compare:
  - ❌ "`POST /api/orders` hits `requireAuth`, which verifies the JWT; on failure it returns 401."
  - ✅ "When you press *Pay*, the page sends the order to the server (the computer that runs the shop). Before saving it, a guard checks the customer's login pass (`src/middleware/auth.js`). No pass → the customer sees 'please log in' (technically a *401* error)."

- Listing every folder ("`utils/` contains utilities"). The reader learns nothing; explain what matters.
- Generic framework explanations not checked against the code.
- Diagrams with 20 boxes. If it doesn't fit in 9, it's two diagrams.
- Explaining how the code works but not how to run, debug or ship it. An owner who understands the architecture but can't tell which layer an error came from, or forgets a rebuild step, is still stuck.
