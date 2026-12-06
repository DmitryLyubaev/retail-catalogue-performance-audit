# Audit report: the "in stock" catalogue filter

A slow filtering workflow in a small Vue 3 + NestJS + PostgreSQL catalogue, diagnosed from
evidence before any code changed. All data is synthetic and generated deterministically.

**Workflow audited:** category **Footwear**, availability **In stock**, sorted by name,
**page 3**, 24 per page: `GET /api/products?catalogue=…&category=footwear&availability=in_stock&page=3`.
The same filter and page were run on two catalogues: **large** (30,000 products,
1,436,967 stock rows) and **small** (1,500 products, 71,043 stock rows).

**Evidence:** findings (sections 2–4) from [`evidence/2026-12-06T1450-baseline/`](../evidence/2026-12-06T1450-baseline/summary.md),
measured on 6 Dec 2026 at commit `4858a9b`. Before/after (sections 1 and 5) from
[`evidence/2026-12-06T1502-both/`](../evidence/2026-12-06T1502-both/summary.md), measured the same day, both phases in
one session, at commit `5533ca4`. Machine: Intel Xeon E3-1240 v3 (8 logical
CPUs), 15.9 GiB RAM, Windows 10. Node 24.14. PostgreSQL 16.16 in Docker under WSL 2,
default settings (`shared_buffers` 128 MB, `work_mem` 4 MB, `jit` on). No other containers
were running.

> Sections 2–4 were written from the baseline measurements **before the fix existed**
> (commit [`61711a7`](https://github.com/DmitryLyubaev/retail-catalogue-performance-audit/commit/61711a7)) and are unchanged apart from a pointer to section 5.
> Sections 1, 5 and 6 were completed after the fix, and section 7 was updated.
>
> **Errata to sections 2–4**, found in review after the fix and left uncorrected in place:
> - Section 2, "Cold cache or noise": the run was steadier at p95 than at its maximum. 3 of
>   200 requests took over 1 s (maximum 1,206.0 ms,
>   [`api-large-baseline.json`](../evidence/2026-12-06T1450-baseline/api-large-baseline.json)).
>   The second baseline run's maximum was 752.8 ms (section 5).
> - Section 4: "up to 164 pages" is the Footwear / In stock listing. The largest listing,
>   all categories with all availability, has 1,250 pages, which strengthens the point.

## 1. Summary

Same seed, filter, page and sample sizes, both phases measured in one session
([`summary.md`](../evidence/2026-12-06T1502-both/summary.md)). Times are p50 / p95.

| Large catalogue (30,000 products) | n | Before | After | p50 change |
|---|---|---|---|---|
| API, client wall time | 200 | 525.4 / 588.8 ms | **31.9 / 40.1 ms** | 16.5× faster |
| Browser, `/api/products` request | 30 | 554.1 / 669.6 ms | **46.8 / 55.0 ms** | 11.8× faster |
| Browser, results rendered (from navigation start) | 30 | 585.2 / 719.3 ms | **76.2 / 85.3 ms** | 7.7× faster |
| Database (`db-count` + `db-page` p50) of server total p50 | 200 | 516.3 of 518.3 ms | 24.5 of 25.1 ms | |

| Small catalogue (1,500 products) | n | Before | After |
|---|---|---|---|
| API, client wall time | 200 | 33.6 / 44.6 ms | 10.9 / 13.3 ms |
| Browser, `/api/products` request | 30 | 46.3 / 55.7 ms | 25.0 / 30.3 ms |

Payload is unchanged: 7,291 bytes (large) and 7,242 bytes (small), with one API request per
page load in every browser sample. **Results identical: 108 of 108 response checks** (section 6).

- **Before:** the same page was about 16× slower on the large catalogue (525.4 ms against
  33.6 ms API p50) for a response of the same size. 99% of the server's time was two SQL
  queries that each scanned all 1,436,967 stock rows (section 2).
- **The fix:** one migration with three indexes, plus rewriting the availability condition
  from `on_hand - reserved > 0` to the equivalent `on_hand > reserved` (section 5). The
  indexes alone do not help; the plan still scans every stock row.
- **After:** the large catalogue answers in 31.9 ms, about where the small one was before
  the fix (33.6 ms).
- **What remains:** the total count is now 21.9 of 25.1 ms server time (p50), as
  section 3 predicted. Recommendation 2 is the next step if that matters; caching is still
  not needed (section 4).

## 2. Where the time went

*Written before the fix. For the plans and timings after it, see [section 5](#5-the-fix-and-the-rerun).*

### Following one request

The request below was traced end to end. The browser's `x-request-id` is echoed by the API
and appears in the SQL comment of both queries in the PostgreSQL log
([`trace-baseline.json`](../evidence/2026-12-06T1450-baseline/trace-baseline.json)).

| Step | Time |
|---|---|
| Browser: `/api/products` request (Resource Timing) | 543.7 ms |
| API `Server-Timing` total | 526.8 ms |
| ├ `db-count` (count query) | 255.6 ms |
| ├ `db-page` (page query) | 256.4 ms |
| └ `serialize` | 0.0 ms |
| PostgreSQL log: count `execute` / page `execute` | 248.5 ms / 251.0 ms |
| Results rendered (from navigation start) | 622.1 ms |

The browser request time is the API time plus about 17 ms of HTTP and proxy overhead. The
API time is almost exactly the two `execute` durations. Every layer above the database
passes the delay through.

### Both queries do the same expensive thing

The page query's plan ([`plans/large-baseline-page.txt`](../evidence/2026-12-06T1450-baseline/plans/large-baseline-page.txt))
is shown below, trimmed. The count query's plan has the same shape.

```text
Limit (actual time=313.434..313.442 rows=24)
  -> Sort  Sort Key: p.name COLLATE "C", p.id   (top-N heapsort)
     -> Hash Join  Hash Cond: (p.id = v.product_id)   (rows=3915)
        -> Seq Scan on products p  Filter: (category_id = 1)   rows=4629, Rows Removed by Filter: 25371
        -> Hash
           -> HashAggregate  Group Key: v.product_id   rows=25322
              -> Hash Join  Hash Cond: (s.variant_id = v.id)   rows=303961
                 -> Seq Scan on stock s  (actual time=0.006..130.489 rows=303961)
                       Filter: ((on_hand - reserved) > 0)
                       Rows Removed by Filter: 1133006
                       Buffers: shared hit=7768
                 -> Hash -> Seq Scan on variants v  rows=119751
Execution Time: 314.907 ms
```

- **The question is about 4,629 Footwear products, but PostgreSQL answers "which products
  have any available stock?" for the whole catalogue first.** It reads all 1,436,967 stock
  rows, throws away 1,133,006, joins the remaining 303,961 to all 119,751 variants, and
  groups them into 25,322 products. Only then does it keep the 3,915 that are in Footwear.
- **The stock scan is 7,768 of the plan's 9,361 buffers (83%).** Every buffer was a shared
  hit: the data was already in memory. The time is CPU spent filtering and hashing rows,
  not disk reads. More memory or faster storage would not help.
- **Nothing lets it start from the Footwear products instead.** The schema
  ([`db/schema.sql`](../db/schema.sql)) has no index on `variants.product_id`, because
  PostgreSQL does not index foreign keys automatically. The stock primary key leads with
  `store_id`, so it can't find a variant's stock.
- **The condition can't use an index even if one exists.** `on_hand - reserved > 0` is
  arithmetic on two columns. PostgreSQL can only match an index condition written the same
  way, such as `on_hand > reserved`.
- **The work is done twice per request:** once to count the matching products, and once to
  find page 3. Each costs about 255 ms.
- On the small catalogue the same plan runs over 71,043 stock rows in about 12 ms per query
  ([`plans/small-baseline-page.txt`](../evidence/2026-12-06T1450-baseline/plans/small-baseline-page.txt)),
  which is why the problem only shows up at scale.

`EXPLAIN ANALYZE` reports about 315–334 ms, higher than the 255–259 ms the API measures,
because of the per-node timing instrumentation. The API figures are the ones users get.

### What is not the problem

| Suspect | Evidence | Verdict |
|---|---|---|
| Too many requests from the page | 1 API request per load in all 30 browser loads | No |
| Payload size | 7,291 bytes; serialisation p50 0.0 ms | No, but see recommendation 3 |
| Node/NestJS overhead | Server total 522.7 ms vs database 517.9 ms (p50) | No (under 5 ms) |
| Disk I/O | All buffers shared hits | No |
| Cold cache or noise | p50 529.9 ms, p95 645.7 ms over 200 sequential requests after 20 warm-ups | Steady; the p95 tail is about 22% above p50 |

## 3. Recommendations

Ranked by the time they remove. Effort figures are **estimates** for a developer who knows
the codebase, including tests and review.

| # | Recommendation | Expected impact | Effort (estimate) | Risk |
|---|---|---|---|---|
| 1 | **Make the availability check indexable.** Add `variants (product_id)`, a partial index `stock (variant_id) WHERE on_hand > reserved` and `products (category_id, name, id)`. Rewrite the condition as `s.on_hand > s.reserved` so it matches the partial index. | Removes the full stock scan from **both** queries, which is 99% of server time. PostgreSQL can then start from the category's products in name order and look up stock per product. | About half a day | Low. Additive indexes and an equivalent condition. Every response is checked byte-for-byte against the baseline (section 6). Index maintenance on stock writes is the cost. |
| 2 | **Reduce the cost of the total count** once recommendation 1 is in. The count still has to check availability for every product in the category, not just one page. Options: a stored `available` flag maintained by the code that writes stock (with its own index), or a cached total per category and availability. | Expected to be most of the remaining time after recommendation 1, to be confirmed by re-measuring. | About 1 day for a cached count; 2–3 days for a stored flag, with backfill and consistency checks | Medium. A stored flag can drift from stock unless every write path keeps it up to date. A cached count can be briefly stale. |
| 3 | **Trim `description` from list responses.** The list never displays it, but it is 66.8% of the response body (4,872 of 7,291 bytes). | Small on this page (7.3 KB, under 1 ms to serialise). It matters more on slow mobile connections or at `pageSize=100`. | 1–2 hours, plus checking other API consumers | Low, but it changes the API contract. |

**Not recommended:**
- **Parallel query or more PostgreSQL memory.** The scan is CPU-bound over data already in
  memory. Parallel workers would spend more CPU on the same unnecessary rows.
- **A response cache in front of the API** (see section 4).

**The fix applied in this lab:** recommendation 1 only, as one migration plus the condition
rewrite.

## 4. Would caching help?

Not as the first fix. The measurements point that way for four reasons:

- **The cost is per filter, not per popular page.** Every distinct combination pays about
  520 ms on its first request. There are 22 category choices × 3 availability values × up to
  164 pages, so most keys would be requested rarely: the first visitor to each pays the full
  cost.
- **Availability is the thing that changes.** Any stock movement can move a product in or
  out of "In stock". That changes the total, and shifts the contents of every later page in
  that category. A response cache would need invalidation on stock writes, or would show
  stale availability, which is the field this page exists to show.
- **Half of the work is the same for every page of a filter.** The count is identical for
  page 1 and page 164 of Footwear/In stock. If anything is worth caching, it is that total,
  per category and availability. There are 66 keys per catalogue, and a short time-to-live
  would be acceptable for a "3,915 results" label. That is recommendation 2, and whether it's
  needed depends on what remains after recommendation 1.
- **A cache would have hidden the problem, not fixed it.** The page query would still scan
  every stock row on each cache miss, and the cost would keep growing with the catalogue.

## 5. The fix and the rerun

### What changed

The fix commit is [`35ec222`](https://github.com/DmitryLyubaev/retail-catalogue-performance-audit/commit/35ec222?w=1). Its parent is the findings commit
[`61711a7`](https://github.com/DmitryLyubaev/retail-catalogue-performance-audit/commit/61711a7), so the findings above were committed first. Ignoring
whitespace, the production change is 13 lines:

- **[`db/fix/001_availability_indexes.up.sql`](../db/fix/001_availability_indexes.up.sql)**
  (7 lines) adds recommendation 1's indexes. The `.down.sql` file drops them again, which is
  how the audit switches between phases.

  ```sql
  CREATE INDEX IF NOT EXISTS variants_product_id_idx ON variants (product_id);
  CREATE INDEX IF NOT EXISTS stock_available_variant_idx ON stock (variant_id) WHERE on_hand > reserved;
  CREATE INDEX IF NOT EXISTS products_category_name_id_idx ON products (category_id, name, id);
  ```
- **[`apps/api/src/catalogue/sql.ts`](../apps/api/src/catalogue/sql.ts)** adds the `fixed`
  query variant. The only difference in the SQL is the stock row condition, `s.on_hand > s.reserved`
  instead of `s.on_hand - s.reserved > 0`, in both the count and the page query. Both
  columns are `NOT NULL` integers, so the two select the same rows. The one difference is
  that the subtraction can overflow and raise an error, which needs a negative value; the
  seed has none.
- **`apps/api/src/config.ts`** makes `fixed` the default. `CATALOGUE_QUERY=baseline`
  still runs the original query, so both phases come from one checkout.
- Tests: [`tests/db/fixed-plan.test.ts`](../tests/db/fixed-plan.test.ts) fails if either fixed
  query scans the stock table or stops using the partial index.

GitHub's default view of that commit looks larger because three files also changed line
endings; the link above hides whitespace. Line endings were normalised later in a separate commit.

### The plan after the fix

The page query on the large catalogue
([`plans/large-fixed-page.txt`](../evidence/2026-12-06T1502-both/plans/large-fixed-page.txt)), trimmed:

```text
Limit (actual time=0.593..0.820 rows=24)
  -> Nested Loop
     -> Nested Loop Semi Join   (rows=72)
        -> Index Scan using products_category_name_id_idx on products p   (rows=91)
              Index Cond: (category_id = 1)
        -> Nested Loop   (loops=91)
           -> Index Scan using variants_product_id_idx on variants v
                 Index Cond: (product_id = p.id)
           -> Index Only Scan using stock_available_variant_idx on stock s   (loops=149)
                 Index Cond: (variant_id = v.id)   Heap Fetches: 0
     -> Materialize -> Seq Scan on categories c   (rows=1)
Buffers: shared hit=814
Execution Time: 0.896 ms
```

- **PostgreSQL now starts from Footwear in name order and stops when the page is full.** It
  reads 91 products to find the 72 in-stock ones it needs (48 skipped for the offset plus 24
  returned), with no sort. That is 814 buffers against 9,361 before, and 0.9 ms against
  317.8 ms in the same session.
- **The stock check is a lookup in the partial index**, which holds only rows with
  available stock, so an index entry existing is the answer.
- **The count query cannot stop early.** It still checks all 4,629 Footwear products
  (6,759 variant lookups) and takes 24.6 ms under `EXPLAIN ANALYZE`
  ([`plans/large-fixed-count.txt`](../evidence/2026-12-06T1502-both/plans/large-fixed-count.txt)). That is the
  21.9 ms `db-count` the API measures, which is now most of the request.

### The indexes alone do not help

The same three indexes with the **original** condition, captured by
`npm run audit -- --plans-only --indexes-with-baseline-query`
([`plans/large-baseline-with-indexes-page.txt`](../evidence/2026-12-06T1502-both/plans/large-baseline-with-indexes-page.txt)):

```text
-> Seq Scan on stock s  (actual time=0.015..129.815 rows=303961)
      Filter: ((on_hand - reserved) > 0)
      Rows Removed by Filter: 1133006
Execution Time: 312.120 ms
```

PostgreSQL uses the new products index for the category, but still reads every stock row,
because `on_hand - reserved > 0` does not match the partial index's `on_hand > reserved`.
The count query is the same, at 323.8 ms
([`large-baseline-with-indexes-count.txt`](../evidence/2026-12-06T1502-both/plans/large-baseline-with-indexes-count.txt)).
The condition rewrite is the part that makes the indexes usable.

### All measurements, before and after

| p50 unless marked | Large before | Large after | Small before | Small after |
|---|---|---|---|---|
| API client wall time, p50 / p95 (n=200) | 525.4 / 588.8 | 31.9 / 40.1 | 33.6 / 44.6 | 10.9 / 13.3 |
| API min / max | 448.3 / 752.8 | 27.6 / 56.1 | 28.2 / 54.9 | 10.2 / 16.5 |
| `db-count` | 256.6 | 21.9 | 11.9 | 2.5 |
| `db-page` | 259.7 | 2.6 | 12.8 | 2.0 |
| Server-Timing total | 518.3 | 25.1 | 26.5 | 4.6 |
| Browser request, p50 / p95 (n=30) | 554.1 / 669.6 | 46.8 / 55.0 | 46.3 / 55.7 | 25.0 / 30.3 |
| Browser rendered, p50 / p95 (n=30) | 585.2 / 719.3 | 76.2 / 85.3 | 74.1 / 85.6 | 54.3 / 64.1 |
| `EXPLAIN ANALYZE` count / page | 296.3 / 317.8 | 24.6 / 0.9 | 15.7 / 30.1 | 1.0 / 0.5 |
| Response body, bytes | 7,291 | 7,291 | 7,242 | 7,242 |

All times in ms. The traced request after the fix
([`trace-fixed.json`](../evidence/2026-12-06T1502-both/trace-fixed.json)) shows the same split. The browser
measured 59.9 ms, and Server-Timing reported 43.0 ms (count 38.8 ms, page 4.1 ms). PostgreSQL
logged `execute` at 34.4 ms and 1.2 ms for the same request id. That is a single request;
the n=200 figures above are the representative ones.

### Repeatability

The baseline was measured twice on the same machine and data, 12 minutes apart: once for
the findings (sections 2–4) and once at the start of the before/after session.

| Baseline p50 / p95, ms | Findings run (14:50) | Before/after run (15:02) |
|---|---|---|
| Large, API (n=200) | 529.9 / 645.7 | 525.4 / 588.8 |
| Large, browser request (n=30) | 532.5 / 568.2 | 554.1 / 669.6 |
| Small, API (n=200) | 31.5 / 42.0 | 33.6 / 44.6 |
| Small, browser request (n=30) | 49.5 / 55.9 | 46.3 / 55.7 |

The p50s moved by 7% or less between runs. The p95s moved more, by up to 18% for the
large browser request, where n=30 makes p95 the second-highest sample. The 16.5× change at
API p50 is far outside that spread.

## 6. Proof the results did not change

The correctness definition was written before any code: the
[design](superpowers/specs/2026-12-06-retail-catalogue-performance-audit-design.md), section
5.6. It covers which products match, the sort order (name by code unit, then id) and
pagination (totals, last page, page beyond the end). Four checks enforce it, and all of them
run in both phases.

- **A 108-query matrix against an independent reference.**
  [`tests/correctness/matrix.ts`](../tests/correctness/matrix.ts) builds the queries for each
  catalogue: 4 categories × 3 availability values × pages 1, 2, 3, the last page and one
  past it, plus page sizes 1 and 100 for Footwear in stock. The 4 categories are all, Footwear, the always-empty
  Gift Cards and the smallest non-empty category; duplicate pages are removed.
  Every API response must equal the page computed by
  [`packages/shared/src/reference.ts`](../packages/shared/src/reference.ts), a TypeScript
  implementation that filters, sorts and pages a full snapshot of the database without SQL.
- **Edge cases seeded on purpose** ([`db/edge-cases.sql`](../db/edge-cases.sql),
  [`tests/correctness/edge-cases.test.ts`](../tests/correctness/edge-cases.test.ts)):
  - three products with the same name, ordered by id across a page boundary with no gaps or
    overlap;
  - a fully reserved product, a product with no variants and a variant with no stock rows, all
    out of stock;
  - a last unit at one store, which counts as in stock;
  - an empty category, which returns an empty page with zero totals.
- **Byte-identical responses.** The SHA-256 of all 108 response bodies is recorded in each
  phase and compared: [`hashes-baseline.json`](../evidence/2026-12-06T1502-both/hashes-baseline.json) and
  [`hashes-fixed.json`](../evidence/2026-12-06T1502-both/hashes-fixed.json) are identical, 108 of 108.
- **The plan itself.** [`tests/db/fixed-plan.test.ts`](../tests/db/fixed-plan.test.ts) fails if
  either fixed query scans the stock table.

`npm run verify` runs all of these: type-check, unit and database tests, then the API and
correctness tests and the hashes in each phase. It fails if any hash differs. It passed
locally on 6 Dec 2026 after the fix, and CI runs it on a freshly seeded database for every pull
request, including the fix's ([CI run](https://github.com/DmitryLyubaev/retail-catalogue-performance-audit/actions/runs/47610977189), passed).

## 7. Reproduce and limits

**Reproduce** (Node 24 and Docker; on Windows, Docker inside WSL works):

```powershell
npm ci
npx playwright install chromium
npm run db:up
npm run seed
npm run audit
```

`npm run seed` refuses data whose fingerprint differs from
[`db/fingerprints.json`](../db/fingerprints.json), so a reviewer measures the same rows.
`npm run audit` measures both phases and writes `evidence/<date>T<time>-both/summary.md`.
On the machine above it took about 5 minutes, and the seed about 30 seconds.
`npm run verify` runs only the correctness checks. The indexes-alone plan in section 5 comes
from `npm run audit -- --plans-only --indexes-with-baseline-query --out <evidence dir>`.

**Limits:**
- **One machine: two baseline runs and one fixed run.** Requests are sequential (no
  concurrency), and the data is warm in memory after warm-up. Absolute times will differ on
  other hardware; the ratios between catalogues and phases are the point. Section 5 shows how
  much the baseline moved between its two runs.
- **Writes were not measured.** The partial index has to be maintained whenever a stock
  row's `on_hand` or `reserved` changes, including when it moves in or out of availability.
  This lab has no stock-write workload, so that cost is not measured here.
- **The audit leaves the fix in place.** Both phases are switched by running the fix's up and
  down migrations, and the audit ends in the fixed state, the API's default. `npm run verify`
  and the tests set the state they need.
- **p95 sample sizes:** with n=30, browser p95 is the second-highest sample. API p95 uses
  n=200.
- **WSL 2 adds a network hop.** PostgreSQL runs in Docker under WSL 2 while Node runs on
  Windows. That hop is included in every API figure, but it is small next to the query time
  (PostgreSQL's own `execute` durations are within about 7 ms of the API's database
  timings).
- **Only the audited workflow was timed.** Other filters are covered by the correctness
  checks, not by timing.
