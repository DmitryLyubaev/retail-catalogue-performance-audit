# Retail catalogue performance audit: design

Date: 6 Dec 2026
Status: approved by owner, 6 Dec 2026
Repository (proposed): `retail-catalogue-performance-audit`, personal GitHub account. Not created yet.

## 1. Intent

A personal portfolio work sample for future Upwork proposals. It shows how one slow
catalogue filter is diagnosed from evidence, written up before the code changes, fixed
once, re-measured and proven to return the same results. The audience is a prospective
client or reviewer skimming the audit report for a few minutes, and optionally running
it on their own machine.

The product is deliberately small: a Vue 3 product list with category and availability
filters and paginated results, backed by NestJS and PostgreSQL. The work sample is the
**audit report and its reproducible evidence**, not the shop.

## 2. Goals, non-goals, anti-goals

**Goals** (the acceptance checks):

1. Two synthetic catalogues from one deterministic generator: **large** (30,000 products)
   and **small** (1,500 products), each in its own database with identical schema.
2. One audited workflow on both catalogues: category **Footwear**, availability **In
   stock**, sorted by name, **page 3**, 24 per page.
3. A baseline that is slow for a realistic, explainable reason (section 5.3) and is
   measured at three layers: browser, API, database (`EXPLAIN (ANALYZE, BUFFERS)`),
   including payload size and browser request count.
4. Findings committed **before** the fix commit: where the time went, ranked
   recommendations with effort estimates, and what the measurements say about caching.
5. One fix (section 5.4), then the identical workload rerun with the same seed and
   parameters, reporting sample size, p50, p95, min and max.
6. Correctness defined up front (section 5.6) and proven by repeatable checks: an
   independent reference implementation, plus byte-identical API responses between
   baseline and fixed across a test matrix.
7. A reviewer reproduces it with `npm ci`, `npx playwright install chromium` and
   `npm run audit`.

**Non-goals**

- Cart, checkout, product pages, search, authentication, images, admin or stock editing.
- Real performance tuning of PostgreSQL server settings.
- Load or concurrency testing; requests are sequential by design.
- Tracing infrastructure (OpenTelemetry, Jaeger). The trace uses `Server-Timing`, a
  request id and the PostgreSQL log (section 5.5).
- More than one fix. Other recommendations stay in the report as recommendations.
- Hosting or deployment. Local only.
- A recorded demo video (not requested).

**Anti-goals** (failure even if it technically works)

- An artificial slowdown (`pg_sleep`, loops, disabled planner settings, throttling).
  The baseline must be code a real team could plausibly ship.
- Any figure in the README or report that was not measured, dated, and stated with
  sample size, machine and limits (RULES.md, Honesty).
- A fix that changes any row, order, total or byte of the response.
- Findings written after seeing the fixed numbers. The commit order must show it.
- Client, employer or workplace names, code, data, screenshots or briefs.

## 3. Constraints

- Stack (fixed by the brief): Vue 3 + TypeScript (Vite), NestJS + TypeScript,
  PostgreSQL. Playwright for browser measurement and tests.
- Synthetic data only, generated deterministically. Original code only.
- Owner's machine: Windows 10, Node 24 on Windows, Docker Engine only inside WSL Ubuntu,
  shared with other projects. Never prune or stop other containers. Sibling projects'
  `db:up` falls back to `wsl docker compose` on Windows; reuse that pattern.
- PostgreSQL 16 (`postgres:16-alpine`, already present locally) on a non-default host port.
- Commits as `Dmitry Lyubaev <Dmitry.Lyubaev@gmail.com>`, set repo-local before the first
  commit. The owner approved pushing during the build (section 5.10).

## 4. Approaches considered

**Primary bottleneck** (owner picked 1):

| Option | Trade-off |
|---|---|
| **1. Availability computed from store stock with no usable index** (chosen) | Database-bound and clearly visible in `EXPLAIN`. Scales with catalogue size, so the large-vs-small comparison tells a story. The fix is one migration plus a condition rewrite. |
| 2. Filtering and paging in NestJS after loading the whole category | Realistic, but the time is in Node, so `EXPLAIN` becomes a "not the database" finding instead of the main evidence. |
| 3. One stock query per product row (N+1) | Doesn't scale with catalogue size; both catalogues look the same. Dropped. |

**Keeping before and after** (owner picked A):

| Option | Trade-off |
|---|---|
| **A. One checkout, a switch** (chosen) | Both query versions in code, chosen by `CATALOGUE_QUERY=baseline\|fixed`. The audit script removes or applies the fix migration. One command measures and compares both. The slow query stays in the repo, labelled as lab code. |
| B. Git tags `baseline` and `main` | Most realistic history, but two checkouts and builds to reproduce, and comparison relies on committed reference files. |
| C. B plus automatic worktree build | One command, but two installs and fragile on Windows. Dropped. |

## 5. Design

### 5.1 Spike evidence (6 Dec 2026, throwaway, single warm runs)

A throwaway seed in Postgres 16 under WSL confirmed the scenario before this design
was written. These are sanity numbers, not report figures.

- Large: 30,000 products, 120,276 variants, 1,443,312 stock rows (92 MB). Category 1
  (Footwear): 4,696 products, 3,979 in stock. 84.8% of all products in stock.
- Database time per request (count query + page query):
  large baseline 265 + 265 ms, fixed 22 + 0.5 ms; small baseline 12 + 12 ms, fixed 1.2 + 0.4 ms.
- Baseline plan: `Seq Scan on stock` keeping 306,633 rows and removing 1,136,679, hash
  join with all 120,276 variants, hash aggregate, then the join with 4,696 Footwear products.
- Adding the indexes **without** rewriting the condition left both queries at ~265 ms:
  the partial index does not match `on_hand - reserved > 0`.
- After the fix, the count is ~95% of the remaining database time; the last page costs
  about the same as the count (~23 ms).
- All buffers were shared hits: the slowness is CPU spent scanning, not disk I/O.

The spike's generator approach (section 5.2) carries over; its exact SQL does not.

### 5.2 Data and seed

**Schema** (my call on exact columns):

- `categories(id, slug, name)`: 20 categories plus one deliberately empty category.
- `stores(id, name)`: 12 stores.
- `products(id, category_id, name, price_cents, description)`. `name` uses
  `COLLATE "C"` so sort order is identical on every machine and matches a plain
  code-unit comparison in TypeScript (names are ASCII).
- `variants(id, product_id, size)`. Foreign key to products **without** an index
  (PostgreSQL doesn't create one automatically; a common real-world gap).
- `stock(store_id, variant_id, on_hand, reserved)`, primary key `(store_id, variant_id)`.
  Stock is owned by stores, so the key leads with `store_id` and doesn't help variant
  lookups. One row per variant per store, many of them zero.

**Generator:** SQL with `generate_series` and a deterministic hash function
`h(n, salt)` returning [0, 1) (md5-based), so the output is independent of execution
order and planner choices. One seed string (`SEED=rcpa-v1`) salts every hash. Product
count is the only parameter that differs between catalogues.

**Distribution** (from the spike):

- Category sizes skewed: `1 + floor(20 * u^1.6)`, so the largest (Footwear) is ~15%.
- 1–7 variants per product (avg ~4).
- ~15% of products fully unavailable (every row has `on_hand = reserved`, including
  zeros); otherwise ~25% of stock rows have `on_hand > reserved`.
- Names drawn from small word lists plus a number, producing many duplicate names, so
  the `id` tie-break matters.

**Edge-case products**, inserted explicitly in both catalogues with fixed ids:

- duplicate names that straddle a page boundary in Footwear
- stock fully reserved at every store
- available at exactly one store with `on_hand = reserved + 1`
- no variants at all (counts as out of stock)
- variants but no stock rows (counts as out of stock)

**Fingerprint:** after seeding, a script computes row counts and an md5 over ordered key
columns of every table. The expected fingerprints are committed. The audit refuses to
run if they don't match, so a reviewer knows they're measuring the same data.

Seeding runs `VACUUM ANALYZE` at the end. The build plan confirms that seeding the large
catalogue takes no more than a couple of minutes on the owner's machine.

### 5.3 The baseline (intentionally inefficient, plausibly shipped)

`GET /api/products` runs two queries, mirroring an ORM's find-and-count:

1. `SELECT count(*) FROM products p WHERE <filters>`
2. `SELECT <columns> FROM products p WHERE <filters> ORDER BY p.name, p.id LIMIT $n OFFSET $m`

The in-stock filter is
`EXISTS (SELECT 1 FROM variants v JOIN stock s ON s.variant_id = v.id WHERE v.product_id = p.id AND s.on_hand - s.reserved > 0)`;
out of stock is `NOT EXISTS (...)` with the same body. No indexes beyond primary keys.

Database access is `node-postgres` with hand-written SQL in one repository file, so the
SQL in the report is exactly what runs (my call). The report notes that an ORM's
find-and-count produces the same two-query shape.

The list response includes `description`, which the list doesn't render. This is a
small, realistic over-fetch that is measured and ranked in the report but **not** fixed,
so baseline and fixed responses stay byte-identical.

### 5.4 The fix (one migration + condition rewrite)

- `CREATE INDEX variants_product_id_idx ON variants (product_id)`
- `CREATE INDEX stock_available_variant_idx ON stock (variant_id) WHERE on_hand > reserved`
- `CREATE INDEX products_category_name_id_idx ON products (category_id, name, id)`
- The availability condition is rewritten to `s.on_hand > s.reserved`, so it matches the
  partial index.

The fix is one up/down migration pair plus the `fixed` query variant.
`CATALOGUE_QUERY` defaults to `fixed` after the fix commit. The audit script applies
the down migration before measuring the baseline and the up migration before measuring
the fix.

The report includes the spike's finding that indexes alone don't help, and backs it with
a measured run of "indexes applied, baseline query" as a supporting `EXPLAIN` only (not
a full timed run).

### 5.5 Measurement setup

Both phases run identically. The only differences are the migration and `CATALOGUE_QUERY`.

**Environment control**

- API built and run in production mode (`node dist/main.js`), with request logging off
  during timed runs.
- Web app served by `vite preview` with a same-origin `/api` proxy, so browser timing
  can read `Server-Timing` without cross-origin headers.
- PostgreSQL settings left at image defaults and recorded in the report
  (`SELECT version()` plus key settings).
- Before each phase: confirm the fingerprint, `ANALYZE`, restart the API, then warm up
  with 20 discarded requests.
- The machine description is recorded in the evidence: CPU, RAM, OS, WSL/Docker,
  Node and Postgres versions.

**API layer**

- A Node script sends **200 sequential requests** per catalogue × phase for the audited
  workflow.
- Each request records the client wall time, the response bytes and the
  `Server-Timing` entries: `db-count`, `db-page`, `serialize` and `total`.
- Reports n, p50, p95 (nearest-rank), min and max.

**Browser layer**

- Playwright Chromium does **30 page loads** per catalogue × phase, with 3 discarded,
  using the deep link `/?catalogue=large&category=footwear&availability=in_stock&page=3`.
- From Resource Timing for the `/api/products` call it records `responseEnd - startTime`,
  `transferSize`, `encodedBodySize` and `serverTiming`.
- It also records the number of `/api/` requests per page load, which should be 1, and
  the time to the results table rendering.
- Reports n, p50, p95 (nearest-rank) and max, noting that with n=30 the p95 is the
  second-highest value.

**Database layer**

- `EXPLAIN (ANALYZE, BUFFERS)` for both queries, per catalogue × phase, saved as text.
- The report quotes trimmed excerpts and links the full plans.

**Trace of one request**

- The browser's fetch carries an `x-request-id`, or the API generates one.
- A NestJS interceptor returns it with `Server-Timing`.
- The SQL carries a `/* request_id=… */` comment.
- A separate **traced run** (not a timed run) starts Postgres with
  `log_min_duration_statement=0` and captures one request end to end: the browser entry,
  the API timing and the two Postgres log lines with the same id.
- The report shows this chain once for the baseline and once for the fix.

**Outputs**

- `evidence/<YYYY-MM-DD>/` holds raw JSON per run, the plans, the machine info and
  generated Markdown tables.
- The report's numbers come from these generated tables only.

### 5.6 Correctness definition (written before any code)

**Request:**
`GET /api/products?catalogue=large|small&category=<slug>|all&availability=all|in_stock|out_of_stock&page=<n>&pageSize=<n>`

- Defaults: `category=all`, `availability=all`, `page=1`, `pageSize=24`.
- `pageSize` must be 1–100 and `page` ≥ 1. Anything else returns 400, as do an unknown
  category or catalogue.

**Filter:**

- A product matches the category when `category=all` or its category's slug matches.
- **In stock** means at least one of its variants has at least one stock row with
  `on_hand > reserved`.
- **Out of stock** means not in stock, including products with no variants or no stock
  rows.

**Order:** `name` ascending by code-unit/byte order (`COLLATE "C"`), then `id` ascending.
The order is total, so pages never overlap or skip.

**Pagination:**

- `total` = count of all matching products.
- `totalPages = ceil(total / pageSize)` (0 when total is 0).
- `items` = rows `(page-1)*pageSize+1 … page*pageSize` of the ordered set.
- A page past the end returns 200 with empty `items` and the correct `total`.

**Response:** `{ items: [{ id, name, priceCents, categorySlug, description, inStock }], total, page, pageSize, totalPages }`
with fixed key order (my call on field names).

**Checks** (Vitest, run against the real API and databases):

1. **Reference implementation.** A deliberately simple TypeScript implementation loads
   the catalogue tables into memory, then filters, sorts and paginates in plain code. It
   is compared item-by-item and on totals with the API, on both catalogues and both phases.
2. **Before equals after.** The SHA-256 of every response body in the matrix is recorded
   under baseline and compared under fixed. Every hash must match.
3. **Matrix:** both catalogues ×
   - categories: `all`, Footwear (largest), one small category, the empty category
   - availability: `all`, `in_stock`, `out_of_stock`
   - pages: 1, 2, 3, last, last + 1, at `pageSize=24`

   Plus spot checks at `pageSize=1` and `100`, and the invalid-parameter cases.
4. **Edge cases:** each fixed-id edge product appears in exactly the expected
   availability set, and the duplicate-name pair straddles the expected page boundary.
5. **Fingerprint** matches the committed values.

The same checks also run on their own as `npm run verify` (no timing).

### 5.7 UI

```
Catalogue (lab): (•) Large 30,000  ( ) Small 1,500
[Category: Footwear ▾]  [Availability: In stock ▾]          3,979 results
 Name                         Category     Price     Availability
 Alpine Boot 12               Footwear     $87.40    In stock
 …24 rows…
 ‹ Prev   Page 3 of 166   Next ›
```

- Filters and page live in the URL query, so deep links reproduce a view exactly.
- One API request per change. No client-side caching.
- A "lab" bar picks the catalogue. It is styled as a lab control, not part of the shop.
- Plain, tidy styling. No component library (my call).

### 5.8 Audit report (`docs/audit-report.md`, linked from the top of the README)

Written to be skimmed in two minutes:

1. **Summary table:** the workflow, n, p50/p95 before and after for API and browser on
   both catalogues, payload size, and "results identical: yes (N checks)".
2. **Where the time went:** a per-layer breakdown (browser → API → db-count / db-page
   → serialize) and the plan excerpt with the key lines called out.
3. **Recommendations**, ranked by impact, each with an effort estimate labelled as an
   estimate. The expected list, to be confirmed by measurements:
   - **Fix now:** make the availability check indexable. Indexes plus the condition
     rewrite, about half a day including tests.
   - **Then:** the total count, which is the remaining cost. Options are a stored
     availability flag kept up to date by the stock-writing path, or a cached count per
     category and availability.
   - **Low priority:** trim `description` from list responses.
4. **Caching:** answered from the data. It covers:
   - the share of time in each query before and after
   - how many cache keys there are (categories × availability × pages)
   - how availability changes would invalidate them
   - what a cache would have hidden rather than fixed

   The spike suggests that only the count is worth considering.
5. **The fix and the rerun:** the diff summary, before/after tables with n, p50, p95,
   min and max, and the after-plan excerpt.
6. **Proof the results match:** what was checked and how many cases passed.
7. **Reproduce it**, and **limits:**
   - one machine, warm cache, sequential requests
   - absolute numbers will differ on other machines; ratios are the point
   - what wasn't measured

**Commit order:**

1. Scaffold, seed, baseline app and correctness checks (green on baseline).
2. Audit harness.
3. Baseline evidence plus the findings sections (1–4, 7).
4. The fix commit.
5. Fixed evidence plus sections 5–6 and the updated summary.

The report states the commit hashes of steps 3 and 4.

**Which baseline numbers the report uses** (my call):

- `npm run audit` takes `--phase baseline|fixed|both`. The default is `both`.
- At step 3 the fix doesn't exist yet, so the harness runs `--phase baseline`. That run's
  evidence folder is frozen. Findings sections 1–4 quote it and are not rewritten later.
- At step 5, `--phase both` re-measures the baseline and the fix in the same session.
  The before/after tables in section 5 use only this same-session pair, so both sides
  share the same conditions.
- The report also shows the step-3 baseline next to the step-5 baseline (p50/p95) as a
  repeatability check, with one line explaining any drift. A reviewer's own
  `npm run audit` reproduces the step-5 pair.

### 5.9 Repo shape and commands (my call)

- An npm workspace: `apps/api` (NestJS), `apps/web` (Vue 3 + Vite), `packages/shared`
  (types and the correctness definition), `db/` (schema, seed SQL, migrations, expected
  fingerprints), `scripts/` (audit, bench, plans, trace, machine info), `tests/`
  (Vitest correctness and Playwright browser checks), `evidence/` and `docs/`.
- `compose.yaml`: Postgres 16 only, non-default host port, both databases created on init.
- Commands:
  - `npm run db:up`: compose up, create the databases, migrate.
  - `npm run seed`: both catalogues, plus the fingerprint check.
  - `npm run dev`: API + web for clicking around.
  - `npm run verify`: type-check, then correctness checks on both phases.
  - `npm run audit`: everything in 5.5 for both phases, then the correctness checks, and
    writes `evidence/<date>/`.
  - `npm run db:down`.
- `.env.example` holds the database URLs, ports and `CATALOGUE_QUERY`.

### 5.10 CI and publishing (owner's decision, 6 Dec 2026)

GitHub Actions on push and pull request to `main`:

- Postgres 16 service, Node 24, `npm ci`, seed both catalogues and check the fingerprints.
- `npm run verify`.
- A non-timed smoke run of the audit harness on the small catalogue.

No timing assertions in CI; shared runners are too noisy to gate on.

The owner chose **CI with pushing during the build**:

- The public repo is created early.
- Each commit-order step from 5.8 lands on a branch and merges through a pull request
  once CI is green, as in sibling projects.
- The owner's answer covers pushing this repo's branches and merging its pull requests.
  Changing visibility or anything else outward-facing still needs asking.

**History** (my call): pull requests merge with merge commits or fast-forward, never
squash or rebase, so the step-3 and step-4 hashes quoted in the report stay on `main`.
The report's correctness section cites local runs. It cites a CI run only if CI exists
and was green on that commit.

## 6. Left to the builder

- Exact column names beyond those listed, component breakdown, styling and copy.
- The migration runner, and how the audit script starts and stops servers.
- The host port number, and the warm-up count if 20 proves insufficient (record the
  change).
- Whether `Server-Timing` `serialize` is measured in an interceptor or around
  `JSON.stringify`.
- Effort estimates in the report, as long as they are labelled as estimates.
