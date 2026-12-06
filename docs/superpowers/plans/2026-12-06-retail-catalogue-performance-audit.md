# Retail Catalogue Performance Audit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a small Vue 3 + NestJS + PostgreSQL catalogue with a deliberately slow availability filter, audit it at browser, API and database layers, write findings, apply one fix, re-measure, and prove the results are unchanged.

**Architecture:** One npm workspace with a NestJS API (plain SQL via `node-postgres`, two pools for two databases), a Vue 3 web app, and a shared package holding the correctness definition (query parsing, reference implementation, serialisation, stats). Scripts seed deterministic synthetic data, switch between `baseline` and `fixed` query phases, and run the measurement harness into `evidence/`.

**Tech Stack:** Node 24, TypeScript, NestJS (Express adapter, Nest CLI build), `pg`, Vue 3 + Vite, Vitest, Playwright (Chromium), PostgreSQL 16 (`postgres:16-alpine`) via Docker Compose, GitHub Actions.

**Spec:** `E:\Projects\portfolio-plan\docs\superpowers\specs\2026-12-06-retail-catalogue-performance-audit-design.md` (copied into the repo at `docs/superpowers/specs/` in Task 1).

## Global Constraints

- Repo: `E:\Projects\retail-catalogue-performance-audit`, GitHub `DmitryLyubaev/retail-catalogue-performance-audit`, public. The owner approved creating it, pushing branches and merging PRs during the build. Visibility changes and anything else outward-facing need asking first.
- Before the first commit: `git config user.name "Dmitry Lyubaev"` and `git config user.email Dmitry.Lyubaev@gmail.com`, both repo-local. Check `git log --format='%an <%ae>'` before every push.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. PR bodies end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Merge PRs with `gh pr merge --merge` only. Never squash or rebase; the report quotes commit hashes.
- Synthetic data only. No client, employer or workplace names, code, data or screenshots.
- No artificial slowdowns: no `pg_sleep`, no loops, no planner `enable_*` settings, no throttling.
- Docker exists only inside WSL Ubuntu, which other projects share. Never stop, remove or prune containers, images or volumes that this project didn't create. Never run `wsl --shutdown`.
- Postgres host port **55445**, API port **3445**, web preview port **4445**.
- Databases: `catalogue_large` (30,000 products) and `catalogue_small` (1,500 products), user `rcpa`, password `rcpa`.
- Seed string: `rcpa-v1`.
- Audited workload: `catalogue ∈ {large, small}`, `category=footwear`, `availability=in_stock`, `page=3`, `pageSize=24`.
- API timing: 20 discarded warm-up requests, then 200 measured sequential requests. Browser timing: 3 discarded loads, then 30 measured.
- Percentiles are nearest-rank: `sorted[ceil(p/100 * n) - 1]`.
- Every figure in the README or report must come from a generated evidence file, and must be dated with its n, machine and limits stated.
- Commit order (spec 5.8): baseline app + checks → audit harness → baseline evidence + findings → fix → fixed evidence + results. The findings commit must come before the fix commit.

## Review Focus

1. **A hostile `x-request-id` header** (for example `*/ DROP TABLE products; --`) must never reach the SQL comment. Expected: the API replaces any id that isn't `^[A-Za-z0-9-]{1,64}$` with a fresh UUID. Tested in Task 4.
2. **Malformed query parameters** (`page=2.5`, `page=1e3`, `page=`, `page=1&page=2`, `pageSize=0`, `pageSize=101`, unknown `availability`) must return 400 with a JSON error, never 500 and never a silently defaulted page. Tested in Tasks 3 and 4.
3. **Rapid filter changes in the UI**: a slow earlier response must not overwrite a newer one. Expected: the earlier request is aborted and the table shows the latest selection. Tested in Task 6.
4. **A deep link to a page past the end** (for example `page=999`) must render "No products on this page" with a link back to page 1. It must not render a broken pager like "Page 999 of 166". Tested in Task 6.
5. **Running the audit against the wrong data** (unseeded database, fingerprint mismatch, port 3445 or 4445 already in use, `--phase fixed` before the fix exists) must stop with a clear message before measuring anything. Tested in Task 9.

---

## PR 1: baseline app and correctness checks (branch `step-1-baseline-app`)

### Task 1: Repository, workspace, database container and CI skeleton

**Files:**
- Create: `package.json` (workspace root: `apps/*`, `packages/*`), `tsconfig.base.json`, `.gitignore` (node_modules, dist, `.env`, `test-results`, `playwright-report`, `evidence/_smoke`), `.env.example`, `compose.yaml`, `db/init/00-databases.sql`, `scripts/db-up.mjs`, `scripts/db-down.mjs`, `scripts/lib/db.ts`, `vitest.config.ts`, `tests/db/connect.test.ts`, `.github/workflows/ci.yml`, `README.md` (stub: one-line purpose, "work in progress"), `docs/superpowers/specs/2026-12-06-retail-catalogue-performance-audit-design.md` and `docs/superpowers/plans/2026-12-06-retail-catalogue-performance-audit.md` (copies from portfolio-plan).

**Interfaces:**
- Produces:
  - `scripts/lib/db.ts`: `type CatalogueId = 'large' | 'small'` (re-exported from shared once Task 3 exists), `databaseUrl(c: CatalogueId): string` (reads `DATABASE_URL_LARGE`/`DATABASE_URL_SMALL`, default `postgres://rcpa:rcpa@localhost:55445/catalogue_<c>`), `withClient<T>(c, fn: (client: pg.Client) => Promise<T>): Promise<T>`.
  - `compose.yaml`: service `postgres` (project name `rcpa`), `postgres:16-alpine`, `POSTGRES_USER=rcpa`, `POSTGRES_PASSWORD=rcpa`, `POSTGRES_DB=postgres`, port `55445:5432`, `db/init` mounted to `/docker-entrypoint-initdb.d` (creates both databases), healthcheck `pg_isready`.
  - `npm run db:up` / `npm run db:down`. These use `docker compose` if it's on PATH, otherwise `wsl docker compose`, and wait until the container is healthy. When `CI=true`, they skip compose and only wait for the port.

- [ ] **Step 1:** `mkdir E:\Projects\retail-catalogue-performance-audit`, `git init -b main`, set repo-local name and email, add workspace files, copy the spec and plan in.
- [ ] **Step 2: Write the failing test** `tests/db/connect.test.ts`: `it('reaches both catalogue databases')`. For each of `large` and `small`, `withClient(c, q => q.query('select current_database() as d'))` returns `catalogue_<c>`.
- [ ] **Step 3:** Run `npx vitest run tests/db`. Expected: FAIL (connection refused).
- [ ] **Step 4:** Implement the compose file, init SQL, `db-up.mjs` and `db.ts`, then run `npm run db:up`.
- [ ] **Step 5:** Run `npx vitest run tests/db`. Expected: PASS. Then run `wsl docker ps` and check the only new container is `rcpa-postgres-1`.
- [ ] **Step 6:** Add `ci.yml`: runs on push and pull_request to `main`, `ubuntu-latest`, Postgres 16 service on 55445 with the same user and password, a step that creates both databases with `psql`, Node 24, `npm ci`, `npm run typecheck`, `npx vitest run`. Later tasks append steps.
- [ ] **Step 7:** Commit `chore: workspace, database container and CI skeleton`. Then run `gh repo create DmitryLyubaev/retail-catalogue-performance-audit --public --source . --push` (pushes `main` with this first commit). Check `git log --format='%an <%ae>'` first.
- [ ] **Step 8:** `git switch -c step-1-baseline-app`.

### Task 2: Schema, deterministic seed, edge cases and fingerprint

**Files:**
- Create: `db/schema.sql`, `db/seed.sql`, `db/edge-cases.sql`, `db/fingerprints.json`, `scripts/seed.ts`, `scripts/lib/fingerprint.ts`, `packages/shared/src/categories.ts` (also scaffolds `packages/shared`), `tests/db/seed.test.ts`.

**Interfaces:**
- Consumes: `withClient`, `databaseUrl` (Task 1).
- Produces:
  - `packages/shared/src/categories.ts`: `CATEGORIES: readonly { id: number; slug: string; name: string }[]`. Ids 1–20 are, in order: Footwear, Outerwear, Tops, Bottoms, Accessories, Bags, Kids, Sportswear, Swimwear, Sleepwear, Socks, Hats, Gloves, Scarves, Belts, Jewellery, Watches, Eyewear, Homewares, Gifts. Id 21 is Gift Cards (always empty). Slugs are lowercase-hyphenated (`footwear`, `gift-cards`).
  - `db/schema.sql`: tables exactly as spec 5.2. `products.name text COLLATE "C"`. `variants.product_id` FK with **no index**. `stock` PK `(store_id, variant_id)`. No other indexes.
  - `db/seed.sql`: defines `h(n bigint, salt text)` (`STABLE`) = md5 of `seed || ':' || salt || ':' || n`, using the first 8 hex digits / 2^32. `seed` is read from `current_setting('rcpa.seed')`. Also defines `seed_catalogue(n_products int)`, which inserts categories (from the same 21 rows), 12 stores, products with ids `1..n_products-7`, variants and stock. The distribution formulas are copied from the spike (spec 5.2): category `1 + least(19, floor(20*power(h(i,'cat'),1.6)))`; name = adjective[20] + ' ' + noun[20] + ' ' + (1..60), using the spike's word lists; price `999 + floor(h*30000)`; description `repeat('Synthetic product description. ', 6)`; variants `1 + floor(h(id,'nvar')*7)`; OOS threshold 0.15; live-row threshold 0.25; live `on_hand` 1–20 with `reserved = least(on_hand-1, floor(h*2))`; non-live `on_hand = reserved = floor(h*3)`. Stock is generated in a single `INSERT … SELECT` (no `UPDATE`, which would bloat the table).
  - `db/edge-cases.sql`: products 900001–900007, all in Footwear (category 1):
    - 900001–900003 are each named `Aardvark Trail Runner`, with one variant and stock at store 1 of `on_hand 5, reserved 0`.
    - 900004 `Edge Fully Reserved Boot` has 2 variants, with `on_hand = reserved = 3` at all 12 stores.
    - 900005 `Edge Last Unit Sandal` has 1 variant, with stock at store 7 of `on_hand 2, reserved 1` and `0/0` at the other stores.
    - 900006 `Edge No Variant Loafer` has no variants.
    - 900007 `Edge No Stock Slide` has 1 variant and no stock rows.

    Edge variant ids are `product_id*10 + k`.
  - `scripts/lib/fingerprint.ts`: `computeFingerprint(client: pg.Client): Promise<Fingerprint>`, where `type Fingerprint = Record<'categories'|'stores'|'products'|'variants'|'stock', { rows: number; md5: string }>`. The md5 is over `string_agg(<all columns as text>, '|' ORDER BY <primary key>)`.
  - `npm run seed` (`scripts/seed.ts [--catalogue large|small|both] [--write-fingerprints]`): runs `SET rcpa.seed='rcpa-v1'`, then schema, seed (30,000 or 1,500), edge cases, `VACUUM ANALYZE`, fingerprint. It exits non-zero if the fingerprint doesn't match `db/fingerprints.json` (unless writing). It prints the elapsed time.

- [ ] **Step 1: Write the failing test** `tests/db/seed.test.ts`, run against both seeded databases. Assertions:
  - products count = 30,000 (large) or 1,500 (small).
  - `SELECT id, slug, name FROM categories ORDER BY id` deep-equals `CATEGORIES`.
  - no products in `gift-cards`.
  - stores = 12.
  - `pg_indexes` for `variants` and `stock` lists only their primary keys.
  - the Footwear product count is the largest of any category, and between 12% and 18% of the total.
  - 80–90% of products are in stock (using the in-stock definition from spec 5.6).
  - edge cases: 900001–900003 have identical names; 900004, 900006 and 900007 are out of stock; 900005 is in stock.
  - `computeFingerprint` equals `db/fingerprints.json[catalogue]`.
- [ ] **Step 2:** Run `npx vitest run tests/db/seed.test.ts`. Expected: FAIL (tables missing).
- [ ] **Step 3:** Implement the schema, seed, edge cases, fingerprint and `seed.ts`.
- [ ] **Step 4:** Run `npm run seed -- --catalogue both --write-fingerprints` twice. Expected: the second run produces an identical `db/fingerprints.json` (determinism), and seeding the large catalogue takes ≤ 120 s. If it's slower, profile `h()` first (mark it `PARALLEL SAFE`, compute each hash once per row in a subquery) before changing data sizes.
- [ ] **Step 5:** Run `npx vitest run tests/db`. Expected: PASS.
- [ ] **Step 6:** Add `npm run seed -- --catalogue both` to CI before the tests, then commit `feat: deterministic synthetic catalogue seed with fingerprints`.

### Task 3: Shared correctness definition

**Files:**
- Create: `packages/shared/src/query.ts`, `packages/shared/src/page.ts`, `packages/shared/src/reference.ts`, `packages/shared/src/index.ts`, `tests/unit/query.test.ts`, `tests/unit/reference.test.ts`, `tests/unit/page.test.ts`.

**Interfaces:**
- Produces (exported from `@rcpa/shared`):
  - `type CatalogueId = 'large' | 'small'`
  - `type Availability = 'all' | 'in_stock' | 'out_of_stock'`
  - `interface ProductQuery { catalogue: CatalogueId; category: string /* slug or 'all' */; availability: Availability; page: number; pageSize: number }`
  - `parseProductQuery(raw: Record<string, string | string[] | undefined>): { ok: true; query: ProductQuery } | { ok: false; error: string }`. Defaults: `catalogue` required; `category='all'`, `availability='all'`, `page=1`, `pageSize=24`. Integers must match `^[1-9][0-9]{0,8}$`. `pageSize` must be ≤ 100. Arrays, empty strings, unknown slugs and unknown values are errors.
  - `interface ProductItem { id: number; name: string; priceCents: number; categorySlug: string; description: string; inStock: boolean }`
  - `interface ProductPage { items: ProductItem[]; total: number; page: number; pageSize: number; totalPages: number }`
  - `serializeProductPage(p: ProductPage): string`. Emits keys in exactly the order shown above (top level, then each item), with no whitespace.
  - `compareCodeUnits(a: string, b: string): number`
  - `interface CatalogueSnapshot { products: { id: number; categoryId: number; name: string; priceCents: number; description: string }[]; variants: { id: number; productId: number }[]; stock: { variantId: number; onHand: number; reserved: number }[] }`
  - `referencePage(s: CatalogueSnapshot, q: ProductQuery): ProductPage`. Plain loops and maps: build the in-stock product set from stock rows with `onHand > reserved` joined to variants, filter, sort by `compareCodeUnits(name)` then `id`, slice. `totalPages = Math.ceil(total / pageSize)`.

- [ ] **Step 1: Write the failing tests.**
  - `query.test.ts`: the defaults; each Review Focus #2 input returns `ok: false`; `category=gift-cards` is ok; `category=Footwear` (capitalised) is an error; `catalogue` missing is an error.
  - `reference.test.ts`: a 6-product fixture covering duplicate names, no variants, no stock and fully reserved stock. Asserts the exact id order for `all`, `in_stock` and `out_of_stock`, that `pageSize=2, page=2` returns the 3rd and 4th ids, that a page past the end returns `items=[]` with the correct total, and that `totalPages` is 0 when `total` is 0.
  - `page.test.ts`: `serializeProductPage` output equals a literal expected string for a 1-item page, even when the item object was built with keys in a different order.
- [ ] **Step 2:** Run `npx vitest run tests/unit`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement the three modules.
- [ ] **Step 4:** Run `npx vitest run tests/unit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: shared query contract, reference implementation and serialiser`.

### Task 4: NestJS API with the baseline query, Server-Timing and request ids

**Files:**
- Create: `apps/api/` (Nest CLI project: `nest-cli.json`, `tsconfig.json`, `src/main.ts`, `src/app.module.ts`, `src/config.ts`, `src/db/pools.ts`, `src/catalogue/sql.ts`, `src/catalogue/catalogue.repository.ts`, `src/catalogue/catalogue.controller.ts`, `src/timing/request-context.ts`), `tests/api/global-setup.ts`, `tests/api/products.test.ts`.

**Interfaces:**
- Consumes: `parseProductQuery`, `serializeProductPage`, `CATEGORIES`, `ProductQuery`, `ProductPage` (Task 3).
- Produces:
  - `src/catalogue/sql.ts`:
    - `const QUERY_VARIANTS = ['baseline'] as const`; `type QueryVariant = typeof QUERY_VARIANTS[number]`. Task 11 adds `'fixed'`.
    - `buildProductSql(variant: QueryVariant, q: ProductQuery, requestId: string): { count: { text: string; values: unknown[] }; page: { text: string; values: unknown[] } }`. Both texts start with `/* request_id=<requestId> */`. The baseline texts are exactly spec 5.3: `on_hand - reserved > 0` inside `EXISTS`, `NOT EXISTS` for out of stock, `ORDER BY p.name, p.id LIMIT $n OFFSET $m`. The category filter is `p.category_id = $1` (id resolved from the slug via `CATEGORIES`), omitted for `all`. The page query selects `p.id, p.name, p.price_cents, c.slug, p.description`, plus an `in_stock` boolean computed with the same EXISTS expression as the variant's filter.
  - `src/config.ts`: `loadConfig(env: NodeJS.ProcessEnv): { port: number; databaseUrls: Record<CatalogueId, string>; catalogueQuery: QueryVariant }`. `PORT` defaults to 3445. `CATALOGUE_QUERY` defaults to `'baseline'` for now, and an unknown value throws at startup.
  - HTTP:
    - `GET /api/health` → 200 `{"ok":true}`.
    - `GET /api/products?...`:
      - 200: the body from `serializeProductPage`, `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`, `x-request-id`, and `Server-Timing: db-count;dur=<ms>, db-page;dur=<ms>, serialize;dur=<ms>, total;dur=<ms>` (3 decimal places, `performance.now()` around each phase).
      - 400: `{"error":"<message>"}` with the same `x-request-id`.
    - Request id: the incoming `x-request-id` is used only if it matches `^[A-Za-z0-9-]{1,64}$`; otherwise `crypto.randomUUID()`.
    - The count and page queries run sequentially on one pooled client per request.
  - Scripts: `npm run build:api` (`nest build`), `npm run start:api` (`node apps/api/dist/main.js`).
  - Decorator metadata: if the TypeScript version installed doesn't emit it, use explicit `@Inject(TOKEN)` on every constructor parameter rather than downgrading anything else.
  - `tests/api/global-setup.ts`: builds the API, spawns it with `CATALOGUE_QUERY` from env (default baseline), waits for `/api/health`, and kills it on teardown.

- [ ] **Step 1: Write the failing tests** in `products.test.ts`:
  - `large` audited workload → 200, and the body deep-equals `referencePage(snapshot, q)`. The snapshot is loaded once per catalogue in `beforeAll` via a test helper `loadSnapshot(c): Promise<CatalogueSnapshot>`, created in `tests/helpers/snapshot.ts`.
  - The response's raw text equals `serializeProductPage(JSON.parse(text))`.
  - `Server-Timing` has exactly the four names in order, each with a non-negative `dur`. `Cache-Control` is `no-store`.
  - `x-request-id: abc-123` is echoed. `x-request-id: */ DROP TABLE products; --` gets a UUID back, and `SELECT count(*) FROM products` is unchanged afterwards.
  - Each Review Focus #2 input → 400 JSON with an `error` string. An unknown catalogue → 400.
- [ ] **Step 2:** Run `npx vitest run tests/api`. Expected: FAIL.
- [ ] **Step 3:** Implement the API.
- [ ] **Step 4:** Run `npx vitest run tests/api`. Expected: PASS. Record the audited workload's API wall time on `large` from one manual `curl -w '%{time_total}'` in the task notes. Expect a few hundred ms (a sanity check only; this is not evidence).
- [ ] **Step 5:** Commit `feat: catalogue API with baseline query, Server-Timing and request ids`.

### Task 5: Correctness matrix, response hashes and `npm run verify`

**Files:**
- Create: `tests/correctness/matrix.ts`, `tests/correctness/matrix.test.ts`, `tests/correctness/edge-cases.test.ts`, `scripts/record-hashes.ts`, `scripts/lib/phase.ts`, `scripts/lib/api-process.ts`, `scripts/verify.ts`.

**Interfaces:**
- Consumes: `QUERY_VARIANTS` (Task 4), `loadSnapshot`, `referencePage`, `withClient`.
- Produces:
  - `matrix.ts`: `buildMatrix(totals: (q: Omit<ProductQuery,'page'>) => number): ProductQuery[]`. For both catalogues × categories `all`, `footwear`, `gift-cards` and the smallest non-empty category (from the seeded data) × availability `all`, `in_stock`, `out_of_stock` × pages 1, 2, 3, last and last+1 at `pageSize=24`. Duplicate page numbers are removed. Adds `pageSize=1` and `pageSize=100` pages 1 and last for `footwear`+`in_stock`.
  - `scripts/lib/phase.ts`: `type Phase = 'baseline' | 'fixed'`, `applyPhase(c: CatalogueId, p: Phase): Promise<void>`. It runs every `db/fix/*.down.sql` (for baseline) or `*.up.sql` (for fixed) in name order, then `ANALYZE`. With no `db/fix` files it is a no-op plus `ANALYZE`. `availablePhases(): Phase[]` is derived from `QUERY_VARIANTS`.
  - `scripts/lib/api-process.ts`: `startApi(opts: { phase: Phase; logRequests: boolean }): Promise<{ stop(): Promise<void>; baseUrl: string }>`. Fails fast if port 3445 is in use.
  - `scripts/record-hashes.ts --phase <p> --out <file>` writes `{ [queryKey: string]: sha256hex }` for every matrix query, keyed `catalogue|category|availability|page|pageSize`.
  - `npm run verify` (`scripts/verify.ts`): typecheck, unit tests, then for each available phase: `applyPhase` both catalogues → `startApi` → the correctness tests → record hashes to `evidence/_verify/hashes-<phase>.json` → stop. If both phases ran, it fails on any differing or missing key and prints `before/after hashes identical: N`.

- [ ] **Step 1: Write the failing tests.**
  - `matrix.test.ts`: for every matrix query, the API body deep-equals `referencePage`.
  - `edge-cases.test.ts`:
    - `footwear`, `in_stock`, `pageSize=2`: page 1 ids are `[900001, 900002]` and page 2's first id is `900003`.
    - `footwear`, `out_of_stock`: the result contains 900004, 900006 and 900007, and doesn't contain 900005.
    - `gift-cards`: `total=0`, `totalPages=0`, `items=[]`.
- [ ] **Step 2:** Run `npx vitest run tests/correctness`. Expected: FAIL (the helpers aren't implemented yet). Then implement them.
- [ ] **Step 3:** Run `npm run verify`. Expected: PASS with baseline only, reporting the number of queries checked.
- [ ] **Step 4:** Replace the CI test step with `npm run verify`, then commit `test: correctness matrix, edge cases and response hashes`.

### Task 6: Vue 3 product list

**Files:**
- Create: `apps/web/` (`index.html`, `vite.config.ts` with `/api` proxy to 3445 for both `server` and `preview`, `src/main.ts`, `src/App.vue`, `src/api.ts`, `src/urlState.ts`, `src/components/LabBar.vue`, `FilterBar.vue`, `ProductTable.vue`, `Pager.vue`), `playwright.config.ts`, `tests/e2e/catalogue.spec.ts`, `tests/unit/urlState.test.ts`.

**Interfaces:**
- Consumes: `ProductQuery`, `ProductPage`, `CATEGORIES`, `parseProductQuery` (Task 3).
- Produces:
  - `urlState.ts`: `queryFromSearch(search: string): ProductQuery` (an invalid URL falls back to defaults with `catalogue='large'`) and `searchFromQuery(q: ProductQuery): string` (omits defaults).
  - `api.ts`: `fetchProducts(q: ProductQuery, signal: AbortSignal): Promise<{ page: ProductPage; requestId: string }>`. It sends `x-request-id: crypto.randomUUID()`.
  - The DOM contract used by benches and tests:
    - `[data-testid=results-count]` with text `<n> results`
    - `[data-testid=product-row]` × items
    - `[data-testid=pager]` with text `Page <p> of <totalPages>`
    - `[data-testid=empty-page]` with text `No products on this page` and a link to page 1
    - `table[data-loaded-request-id]` set after rendering
    - `performance.mark('results-rendered')` called once per completed load
  - Behaviour:
    - Every change to the lab bar, a filter or the page updates the URL (`history.pushState`) and sends exactly one `/api/products` request.
    - Changing the catalogue, category or availability resets the page to 1.
    - An in-flight request is aborted when a new one starts.
    - Prices are formatted as `$87.40`.
    - There's no categories request: the list comes from `CATEGORIES`.
  - `npm run dev` runs the API (`nest start --watch`) and web (`vite`) with `concurrently`. `npm run build:web`; `npm run preview:web` (port 4445).
  - Playwright `webServer`: built API on 3445, plus `vite preview` on 4445.

- [ ] **Step 1: Write the failing tests.**
  - `urlState.test.ts`: round trip; defaults omitted; garbage falls back.
  - `catalogue.spec.ts`:
    - (a) The deep link `/?catalogue=large&category=footwear&availability=in_stock&page=3` shows 24 rows, the pager `Page 3 of <ceil(total/24)>` and the results count matching an API call for the same query, and the page made exactly 1 `/api/` request.
    - (b) Changing availability to `All` makes exactly 1 more request, the URL drops `availability`, and the page resets to 1.
    - (c) Review Focus #3: hold the first `/api/products` response with `page.route` for 1 s, change category immediately, then release it. The table shows the new category's results, and the URL matches.
    - (d) Review Focus #4: `page=999` shows `No products on this page` and no pager text containing `999 of`.
- [ ] **Step 2:** Run `npx playwright test`. Expected: FAIL.
- [ ] **Step 3:** Implement the web app.
- [ ] **Step 4:** Run `npx playwright test`. Expected: PASS. Also open `npm run dev` once and check the screen matches the spec 5.7 sketch.
- [ ] **Step 5:** Add the Playwright Chromium install and `npx playwright test` steps to CI. Commit `feat: Vue product list with URL state and single request per change`.
- [ ] **Step 6:** Push the branch and open a PR titled `Step 1: baseline catalogue app and correctness checks`. Wait for CI to go green, then merge with `gh pr merge --merge`. If CI fails, fix it on the branch; never weaken a check to get green.

---

## PR 2: audit harness (branch `step-2-audit-harness`)

### Task 7: Stats and Server-Timing parsing

**Files:**
- Create: `packages/shared/src/stats.ts`, `packages/shared/src/server-timing.ts`, `packages/shared/src/workload.ts`, `tests/unit/stats.test.ts`, `tests/unit/server-timing.test.ts`.

**Interfaces:**
- Produces:
  - `summarize(values: number[]): { n: number; p50: number; p95: number; min: number; max: number }`. Nearest-rank. Throws on an empty array.
  - `parseServerTiming(header: string | null): Record<string, number>`
  - `workload.ts`: `AUDITED_QUERY: Omit<ProductQuery,'catalogue'> = { category: 'footwear', availability: 'in_stock', page: 3, pageSize: 24 }`, `API_WARMUP = 20`, `API_N = 200`, `BROWSER_WARMUP = 3`, `BROWSER_N = 30`, `auditedPath(c: CatalogueId): string` (`/?catalogue=<c>&category=footwear&availability=in_stock&page=3`).

- [ ] **Step 1: Write the failing tests.**
  - `summarize([1..20])` → `{ n: 20, p50: 10, p95: 19, min: 1, max: 20 }`.
  - For `n=30` of values 1..30, `p95` is 29 (the second-highest).
  - `summarize([])` throws.
  - `parseServerTiming('db-count;dur=1.5, total;dur=3')` → `{ 'db-count': 1.5, total: 3 }`. `null` → `{}`.
- [ ] **Step 2:** Run `npx vitest run tests/unit`. Expected: FAIL. Implement, then run again. Expected: PASS.
- [ ] **Step 3:** Commit `feat: nearest-rank stats, Server-Timing parser and audited workload constants`.

### Task 8: Measurement scripts (API, browser, plans, trace, machine)

**Files:**
- Create: `scripts/audit/api-bench.ts`, `scripts/audit/browser-bench.ts`, `scripts/audit/plans.ts`, `scripts/audit/trace.ts`, `scripts/audit/machine.ts`, `scripts/lib/compose.ts`, `tests/audit/measure.test.ts`.

**Interfaces:**
- Consumes: `summarize`, `parseServerTiming`, workload constants (Task 7); `buildProductSql`, `QueryVariant` (Task 4); `startApi`, `applyPhase` (Task 5); `withClient`.
- Produces. Each function returns data; nothing prints:
  - `runApiBench(opts: { baseUrl: string; catalogue: CatalogueId; warmup: number; n: number }): Promise<ApiBenchResult>`, where `ApiBenchResult = { samples: { wallMs: number; bytes: number; timing: Record<string, number> }[]; wall: Stats; db: Stats /* db-count+db-page */; total: Stats; bytes: number }`. Requests are sequential `fetch` calls with `x-request-id: bench-<i>`.
  - `runBrowserBench(opts: { webUrl: string; catalogue: CatalogueId; warmup: number; n: number }): Promise<BrowserBenchResult>`. Uses Chromium with one context and a fresh `page.goto` per load. From the `/api/products` `PerformanceResourceTiming` it takes `responseEnd - startTime` as `requestMs`, plus `transferSize`, `encodedBodySize` and `serverTiming`. It also records `apiRequests` (the count of `/api/` requests per load) and `renderedMs` (the `results-rendered` mark's `startTime`). The result is `{ samples; request: Stats; rendered: Stats; apiRequestsPerLoad: number[]; transferBytes: number }`.
  - `capturePlans(opts: { catalogue: CatalogueId; variant: QueryVariant }): Promise<{ count: string; page: string }>`. Runs `EXPLAIN (ANALYZE, BUFFERS)` on the exact `buildProductSql` texts for `AUDITED_QUERY`, with request id `plan`.
  - `captureTrace(opts: { webUrl: string; catalogue: CatalogueId }): Promise<{ requestId: string; browser: object; serverTiming: Record<string, number>; pgLogLines: string[] }>`. Runs `ALTER SYSTEM SET log_min_duration_statement = 0` and `SELECT pg_reload_conf()`, then does one browser load and reads its `x-request-id` from `page.on('request')`. It reads `compose logs postgres --since <start>` (via `scripts/lib/compose.ts`, with the WSL fallback) and keeps the lines containing the id. In a `finally` it runs `ALTER SYSTEM RESET log_min_duration_statement` and reloads.
  - `machineInfo(): Promise<object>`: CPU model and count, RAM, OS release, `node --version`, `SELECT version()`, key `pg_settings` (`shared_buffers`, `work_mem`, `effective_cache_size`, `jit`, `random_page_cost`, `max_parallel_workers_per_gather`), the Docker server version, and the count of other running containers (names omitted).

- [ ] **Step 1: Write the failing test** `tests/audit/measure.test.ts`, on the small catalogue and baseline phase, with a started API and web preview:
  - `runApiBench` with warmup 2 and n 5 returns 5 samples, all `bytes` equal, and timing keys `db-count`, `db-page`, `serialize`, `total`.
  - `runBrowserBench` with n 2 returns `apiRequestsPerLoad` `[1,1]`.
  - `capturePlans(...).count` contains `Execution Time`, and `.page` contains `Buffers:`.
  - `captureTrace` returns at least 2 `pgLogLines` containing the request id, and afterwards `SHOW log_min_duration_statement` is back to `-1`.
- [ ] **Step 2:** Run `npx vitest run tests/audit`. Expected: FAIL. Implement, then run again. Expected: PASS. `tests/audit/` is local-only: exclude it from `verify` and CI, because `captureTrace` needs the compose container's logs.
- [ ] **Step 3:** Commit `feat: API, browser, plan, trace and machine measurement scripts`.

### Task 9: Audit orchestrator and summary tables

**Files:**
- Create: `scripts/audit.ts`, `scripts/audit/summarize.ts`, `tests/audit/audit-preconditions.test.ts`.

**Interfaces:**
- Consumes: everything from Task 8, `applyPhase`, `availablePhases`, `computeFingerprint`, `record-hashes`.
- Produces:
  - `npm run audit -- [--phase baseline|fixed|both] [--smoke] [--out <dir>]`. The default phase is `both`, and `--phase both` while only baseline exists is an error. `--smoke` means small catalogue only, API n=10 with warm-up 2, browser n=3 with warm-up 1, no trace, output to `evidence/_smoke`. Without `--smoke`, the output goes to `evidence/<YYYY-MM-DD>T<HHMM>-<phase>/`.
  - Preconditions, checked before anything is measured, each exiting non-zero with a one-line message (Review Focus #5):
    - both databases are reachable and match their fingerprints;
    - ports 3445 and 4445 are free;
    - the requested phase is in `availablePhases()`.
  - Per phase and per catalogue: `applyPhase`, `startApi({ logRequests: false })`, `vite preview`, `runApiBench`, `runBrowserBench`, `capturePlans`, then stop. `captureTrace` runs once per phase, on large. Then the correctness tests and `record-hashes` for that phase.
  - Files written:
    - `machine.json`
    - `api-<c>-<phase>.json`
    - `browser-<c>-<phase>.json`
    - `plans/<c>-<phase>-count.txt`, `plans/<c>-<phase>-page.txt`
    - `trace-<phase>.json`
    - `hashes-<phase>.json`
    - `summary.md`
  - `summarize.ts`: `renderSummary(dir: string): string`. A Markdown table per layer with rows for catalogue × phase and columns `n | p50 | p95 | min | max`; for the API it also shows a db-count / db-page / serialize p50 breakdown and payload bytes. A browser table with request p50/p95 and rendered p50/p95. A hashes line: `identical: N / N` when both phases are present. A header line with the date, git commit and machine one-liner.

- [ ] **Step 1: Write the failing test** `audit-preconditions.test.ts`. It spawns `npm run audit -- --smoke` with an env pointing `DATABASE_URL_SMALL` at a non-existent database and expects a non-zero exit with the message `catalogue_small: not reachable or not seeded`. With port 3445 occupied by a dummy server it expects `port 3445 in use`. With `--phase fixed` (before Task 11) it expects `phase fixed is not available yet`.
- [ ] **Step 2:** Run it. Expected: FAIL. Implement it, then run again. Expected: PASS.
- [ ] **Step 3:** Run `npm run audit -- --smoke --phase baseline`. Expected: `evidence/_smoke/summary.md` exists with n=10 and n=3 rows.
- [ ] **Step 4:** Add `npm run audit -- --smoke --phase baseline` to CI (no timing assertions), then commit `feat: audit orchestrator with preconditions and summary tables`.
- [ ] **Step 5:** Push, open PR `Step 2: audit harness`, wait for green CI, then `gh pr merge --merge`.

---

## PR 3: baseline evidence and findings (branch `step-3-baseline-findings`)

### Task 10: Measure the baseline and write the findings

**Files:**
- Create: `evidence/<date>T<time>-baseline/**` (generated), `docs/audit-report.md` (sections 1–4 and 7; sections 5–6 as headings marked "after the fix").
- Modify: `README.md` (purpose, link to the report, setup and run commands).

**Interfaces:**
- Consumes: `npm run audit` (Task 9).

- [ ] **Step 1:** Run `npm run audit -- --phase baseline` on the owner's machine. Expected: completes. `summary.md` shows large API p50 in the hundreds of ms and small API p50 at least 10× lower, every `apiRequestsPerLoad` is 1, and `plans/large-baseline-page.txt` contains `Seq Scan on stock`. If the large/small ratio is under 5×, stop and report to the owner before writing anything.
- [ ] **Step 2:** Write the report sections from the generated files only:
  - **1. Summary:** before figures only, with the "after" columns blank.
  - **2. Where the time went:**
    - the per-layer breakdown;
    - plan excerpts with the key lines called out: `Seq Scan on stock`, `Rows Removed by Filter`, the hash join over all variants, buffers;
    - the traced request chain;
    - the note that all reads were shared hits (if the evidence shows it).
  - **3. Recommendations**, each with impact, effort (labelled "estimate") and risk:
    - make availability indexable (indexes plus a condition rewrite);
    - reduce the cost of the total count;
    - trim `description` from list responses.
  - **4. Caching:** use the per-query share of database time, the key-space size (21 categories + all, × 3 availability values, × pages) and invalidation on stock changes. State what a response cache would have hidden.
  - **7. Reproduce and limits.**

  Every number cites its evidence file.
- [ ] **Step 3:** Commit `docs: baseline audit evidence and findings (before any fix)`. Record this commit's hash, then push, open PR `Step 3: baseline evidence and findings`, wait for green CI, and `gh pr merge --merge`.

---

## PR 4: the fix (branch `step-4-availability-fix`)

### Task 11: Indexable availability check

**Files:**
- Create: `db/fix/001_availability_indexes.up.sql`, `db/fix/001_availability_indexes.down.sql`, `tests/db/fixed-plan.test.ts`.
- Modify: `apps/api/src/catalogue/sql.ts` (add `'fixed'` to `QUERY_VARIANTS` and its SQL), `apps/api/src/config.ts` (default `CATALOGUE_QUERY='fixed'`), `.env.example`.

**Interfaces:**
- Produces:
  - Up: the three `CREATE INDEX IF NOT EXISTS` statements exactly as spec 5.4. Down: the matching `DROP INDEX IF EXISTS` statements.
  - `fixed` SQL: identical to baseline except that the availability condition is `s.on_hand > s.reserved`, in both the filter and the `in_stock` column.

- [ ] **Step 1: Write the failing test** `fixed-plan.test.ts`. After `applyPhase('large','fixed')`, `EXPLAIN (FORMAT JSON)` of the fixed count and page SQL for `AUDITED_QUERY` contains no node with `"Node Type": "Seq Scan"` on `stock`, and uses `stock_available_variant_idx`. After `applyPhase('large','baseline')`, the baseline page plan does contain a `Seq Scan` on `stock`.
- [ ] **Step 2:** Run `npx vitest run tests/db/fixed-plan.test.ts`. Expected: FAIL (`fixed` is not a variant). Implement, then run again. Expected: PASS.
- [ ] **Step 3:** Run `npm run verify`. Expected: PASS for both phases, plus `before/after hashes identical: N` where N equals the matrix size.
- [ ] **Step 4:** Commit `fix: make the availability check indexable (partial stock index + condition rewrite)`. Record the hash, then push, open PR `Step 4: availability fix`, wait for green CI (which now runs both phases), and `gh pr merge --merge`.

---

## PR 5: results (branch `step-5-results`)

### Task 12: Re-measure, complete the report and README

**Files:**
- Create: `evidence/<date>T<time>-both/**` (generated), `evidence/<date>T<time>-both/plans/large-baseline-with-indexes-page.txt`.
- Modify: `docs/audit-report.md`, `README.md`, `scripts/audit/plans.ts` (add `--plans-only --indexes-with-baseline-query`, which applies the up migration, captures the baseline-variant plans, then restores).

- [ ] **Step 1:** Run `npm run audit` (both phases). Expected:
  - large fixed API p50 is well below baseline;
  - `hashes identical: N / N`;
  - the fixed page plan uses `stock_available_variant_idx`.

  Then run `npm run audit -- --plans-only --indexes-with-baseline-query --out <same dir>`. Expected: that plan still contains `Seq Scan on stock`.
- [ ] **Step 2:** Complete the report:
  - **Summary:** the same-session before/after for API and browser on both catalogues, with n, p50 and p95, payload bytes, and "results identical: N checks".
  - **5. The fix and the rerun:**
    - the diff summary;
    - the after-plan excerpt;
    - the indexes-alone plan;
    - the repeatability table comparing step-3 and step-5 baseline p50/p95, with one line explaining any drift;
    - the hashes of the findings commit and the fix commit.
  - **6. Proof:** matrix size, edge cases, the reference comparison and the hash equality. Cite the local verify output and the green CI run of the fix PR.
  - Update **7. Limits** if anything new was learnt.

  Don't edit sections 2–4 except to add a pointer to section 5.
- [ ] **Step 3:** README top: two sentences on what it shows; the headline table (large API p50/p95 before → after, n, date, machine one-liner); links to the report and the evidence; commands (`npm ci`, `npx playwright install chromium`, `npm run db:up`, `npm run seed`, `npm run audit`, `npm run verify`, `npm run dev`); expected run time; "absolute numbers differ by machine; compare ratios".
- [ ] **Step 4:** Run `npm run verify` and `npx playwright test`. Expected: PASS. Check that every number in the README and report appears in a generated evidence file (a spot check of each table).
- [ ] **Step 5:** Commit `docs: fixed-phase evidence, results and reproduction guide`. Push, open PR `Step 5: results`, wait for green CI, then `gh pr merge --merge`. Confirm `git log --format='%an <%ae>' main` shows only the Gmail author (and the co-author trailer). Then stop the project container with `npm run db:down`, which only affects `rcpa-postgres-1`.
