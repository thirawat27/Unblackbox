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
<1-2 lines: what the app does, with an everyday analogy>

**Your app has <N> systems:**
1. **<System name>**: <what it does for people, one line>
2. ...
(3 to 6, in the order a customer meets them)

```mermaid
flowchart LR
  ...the systems as boxes, arrows labelled with what they pass...
```
<one line on how to read it, naming the system in the middle>

| If you see... | The system to suspect |
|---|---|
| <something the user would notice 1> | <system> <small>(`folder/`)</small> |
| <2> | <system> |

⚠️ <one line, only if something can cost money, data or security soon>

**Guess first:** <one question (optional)>

📄 Full map saved to `.unblackbox/SYSTEM_MAP.md`
**Open next:** ① open up <system A> ② open up <system B> ③ follow one purchase start to end ④ how to start it / what to do when it breaks ⑤ risky spots ⑥ quiz me
```

Keep this to about 15 to 25 lines (a minute to read). For L0 to L2, every label above is in everyday words: diagram boxes are systems ("Members", "Orders"), never file names; the table rows are things the user would notice ("customers can't log in"), and errors are described by what they see ("a message saying you're not logged in") with the code (`401`) in brackets. The template headings ("Predict", "Danger zones", "Trace") are for you; write them in plain words in the user's language.

### Opening up one system (zoom 2)

When the user picks a system, or asks about one directly ("how does login work?"), answer in this shape:

```markdown
## <System name>: <what it does, one line>
**Made of <n> parts:**
1. **<part, by its job>** (<where it runs: on the page / on the server / in the database>): <what it does>
2. ...
**How they work together:** <3-6 numbered steps of one real action, each step says which part acts>
**Connected to:** <system X> needs it for ... · it needs <system Y> for ...
📁 Where it lives: <part 1> → `folder/or/file`, <part 2> → `...`
```

Real example (shop app, Thai, L1):

> ## ระบบสมาชิก: ให้ลูกค้าสมัครและล็อกอิน
> **มี 3 ส่วน:**
> 1. **ฟอร์มล็อกอิน** (บนหน้าเว็บ): ช่องกรอกอีเมลกับรหัสผ่าน
> 2. **ด่านตรวจรหัส** (บน server คอมพิวเตอร์ที่รันร้าน): เทียบรหัสกับรายชื่อ ถ้าถูกก็แจก "บัตรผ่าน" (token)
> 3. **รายชื่อสมาชิก** (ในฐานข้อมูล สมุดบัญชีของร้าน): เก็บอีเมลและรหัสแบบเข้ารหัสไว้
> **ทำงานต่อกันยังไง:** 1. ลูกค้ากรอกฟอร์ม → 2. ด่านตรวจรหัสเปิดรายชื่อดู → 3. ถูกต้อง ได้บัตรผ่านกลับไป เบราว์เซอร์เก็บไว้
> **เชื่อมกับ:** ระบบสั่งซื้อต้องพึ่งระบบนี้ ทุกครั้งที่กดสั่งซื้อ จะมียามของระบบสมาชิกเช็กก่อนว่า "บัตรผ่านนี้ของจริงไหม"
> 📁 อยู่ที่: ฟอร์ม → `public/`, ด่านตรวจรหัส → `src/routes/auth.js`, รายชื่อ → `src/db/`, ยามเช็กบัตร → `src/middleware/auth.js`

Everything below is the full map: it goes into `.unblackbox/SYSTEM_MAP.md` for `short`, or into the chat for `normal` / `detailed`.

## The nine pieces (detail `normal` or `detailed`)

With detail `normal` or `detailed`, the full map goes in the chat (with `short` it goes to `.unblackbox/SYSTEM_MAP.md`). Its core pieces, in order:
1. **One-paragraph summary** a non-programmer could follow, followed by **the systems**: each one's job, its parts and what it connects to (see "Systems first, files last"). For L0 to L1, build it on an everyday analogy (shop front / back office / ledger).
2. **Architecture diagram** (Mermaid `flowchart`, 4 to 9 boxes) of the systems and what they pass to each other, plus one line on how to read it. File names on boxes only at L3+.
3. **Trace one real flow as a numbered sequence diagram**, then walk through the numbers in text, saying which system acts at each step: "Step 3: the order system asks the member system whether the pass is real (`middleware/auth.js`)". This is the most valuable part; mental models form around concrete paths, not around boxes.
4. **Data model** as an ER diagram when the app stores data (`scan_project` generates it), with one sentence per table.
5. **"Where do I change...? / If X breaks, look at..." table**: the 4 to 6 most likely changes or failures mapped to files. Owners need this most, so keep it even for L0 to L1 (short is fine).
6. **Run, debug, release**: the owner's operating manual, taken from real files (README, package scripts, Makefile/justfile, `scripts/`, CI workflows, Dockerfile, env vars, git tags):
   - *Run and test*: the exact commands to build, run and test, and what "working" looks like.
   - *Debug*: where errors show up (terminal, log file, browser console, dialog), the switches that help (debug/verbose/log-level env vars, flags to turn off caching or JIT, headless or dry-run modes), and an **error message → which part broke → first thing to try** table built from real error strings in the code.
   - *Hidden steps*: "after you change X you must also do Y" (rebuild a generated file, run a migration, copy a binary, refresh a lock file or bootstrap). These are what bite owners, so hunt for them.
   - *Release*: how a new version ships (tag, CI workflow, version file that must match, deploy command, update channel), and what to check before and after.
   Owners need this as much as the architecture, so keep it even for L0 to L1 (commands plus the 2 or 3 most likely errors). If something isn't in the repo (e.g. no release process), say so instead of guessing.
7. **Concepts you need** for this codebase (3 to 6), each tied to where it appears.
8. **Danger zones and problems you noticed**: places where a change can silently break things (auth, payments, migrations, shared state, secrets), plus any real bugs or gaps you spotted while reading (missing validation, unfinished payment flow, default secrets). The user can't spot these themselves yet, so pointing them out is part of teaching.
9. **A predict question to end on**, e.g. "Before we go on, predict: what happens if you click Checkout without logging in?" It turns reading into thinking.

Scale depth to the comprehension level and the project size. For L0 to L1, keep each section short and skip 7 (offer it as the next step); in sections 5, 6 and 8 describe problems by what the user would see ("the page goes blank", "it says you're not logged in") with the technical name in brackets, not the other way round; don't skip the diagrams, the where-to-look table or the run/debug/release section. For a large repo, go deep on one flow but keep the breadth an owner needs: every major part named in one line, and the full run/debug/release section. Depth on one path does not replace knowing how to operate the whole system. Say what you didn't cover.

## Output structure

```markdown
# 🗺️ <Project name>: how it works

## In one paragraph
<What it does for its users, and the systems that make it happen. No jargon without a gloss.>

## The systems
| System | What it does for people | Made of | Connects to |
|---|---|---|---|
| Members | sign up, log in | login form · password checker · member list | Orders asks it "who is this?" |
| Products | show what's for sale, keep stock | product page · product list in DB | Orders takes stock from it |
| Orders | turn a cart into an order | checkout button · order saver · order list | needs Members, Products, Payments |
| Payments | take the money | Stripe connection | called by Orders |

## The big picture
```mermaid
flowchart LR
  M[Members] -->|"is this person logged in?"| O[Orders]
  P[Products] -->|"is there stock? take 1 off"| O
  O -->|"charge this amount"| Pay[Payments]
```
<1-2 sentences on how to read the diagram. At L3+ you may add a second, technical diagram with file names (frontend → API routes → database).>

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
1. The customer clicks **Checkout**; the cart page sends the order to the order system (`src/app/cart/page.tsx`).
2. The order system asks the member system: "is this person logged in?" (`lib/auth.ts`). No → the customer sees "please log in" (a *401*).
3. The order system writes the order into the order list in the database (`src/app/api/orders/route.ts`).
4. The page shows the new order.
(Each step names the system that acts; file paths trail in brackets. Line numbers only at L3+.)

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

- **L0 to L1 or a tiny project:** analogy-based summary, the systems with their parts and connections, a diagram of the systems, one flow as a sequence diagram, a data model if the app stores data, a short where-to-look table, danger zones. Offer concepts as the next step.
- **Large repo:** map the top level in one diagram (every major part in one line), go deep on the area the user cares about, and still give the full run/debug/release section for the whole system. Say which areas you did not cover.
- **Monorepo / multiple services:** one box per service in the big picture, and trace a flow that crosses services.

## Common mistakes to avoid

- Writing for an engineer when the reader is a beginner: a reply full of correct but unexplained terms (endpoint, JWT, middleware, migration, env var) reads as noise. Every term gets a plain gloss on first use, and at L0 to L1 keep to a handful of new terms per reply. Compare:
  - ❌ "`POST /api/orders` hits `requireAuth`, which verifies the JWT; on failure it returns 401."
  - ✅ "When you press *Pay*, the page sends the order to the server (the computer that runs the shop). Before saving it, a guard checks the customer's login pass (`src/middleware/auth.js`). No pass → the customer sees 'please log in' (technically a *401* error)."

- Walking file by file ("`server.js` loads `routes/auth.js`, which uses `middleware/auth.js`..."). The reader collects file names but never learns what the app is made of. Name the systems, their parts and their connections; files are addresses at the end. Compare:
  - ❌ "Login goes through `public/app.js` → `src/routes/auth.js` → `shop.db`, and checkout through `src/middleware/auth.js` → `src/routes/orders.js`."
  - ✅ "Your shop has 4 systems: members, products, orders, payments. The member system has 3 parts (the login form, a password checker, the member list). The order system leans on it: before saving any order it asks 'is this pass real?'"
- Listing every folder ("`utils/` contains utilities"). The reader learns nothing; explain what matters.
- Going too deep too soon: jumping to functions and line numbers when the user hasn't yet seen the whole app. One zoom level per reply.
- Generic framework explanations not checked against the code.
- Diagrams with 20 boxes. If it doesn't fit in 9, it's two diagrams.
- Explaining how the code works but not how to run, debug or ship it. An owner who understands the architecture but can't tell which layer an error came from, or forgets a rebuild step, is still stuck.
