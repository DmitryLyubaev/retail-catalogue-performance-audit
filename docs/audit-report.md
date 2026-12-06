# Audit report: the "in stock" catalogue filter

A slow filtering workflow in a small Vue 3 + NestJS + PostgreSQL catalogue, diagnosed from
evidence before any code changed. All data is synthetic and generated deterministically.

**Workflow audited:** category **Footwear**, availability **In stock**, sorted by name,
**page 3**, 24 per page: `GET /api/products?catalogue=…&category=footwear&availability=in_stock&page=3`.
The same filter and page were run on two catalogues: **large** (30,000 products,
1,436,967 stock rows) and **small** (1,500 products, 71,043 stock rows).

**Evidence:** [`evidence/2026-12-06T1450-baseline/`](../evidence/2026-12-06T1450-baseline/summary.md),
measured on 6 Dec 2026 at commit `4858a9b`. Machine: Intel Xeon E3-1240 v3 (8 logical
CPUs), 15.9 GiB RAM, Windows 10. Node 24.14. PostgreSQL 16.16 in Docker under WSL 2,
default settings (`shared_buffers` 128 MB, `work_mem` 4 MB, `jit` on). No other containers
were running.

> Sections 1–4 and 7 were written from the baseline measurements **before the fix existed**.
> Sections 5 and 6 are added after the fix.

## 1. Summary

| Layer (large catalogue) | n | Before p50 | Before p95 | After p50 | After p95 |
|---|---|---|---|---|---|
| API, client wall time | 200 | 529.9 ms | 645.7 ms | *after the fix* | |
| Browser, `/api/products` request | 30 | 532.5 ms | 568.2 ms | *after the fix* | |
| Database share of server time | 200 | 517.9 of 522.7 ms (99%) | | | |

| Small catalogue (same filter and page) | n | p50 | p95 |
|---|---|---|---|
| API, client wall time | 200 | 31.5 ms | 42.0 ms |
| Browser, `/api/products` request | 30 | 49.5 ms | 55.9 ms |

- **The same page is about 17× slower on the large catalogue.** API p50 is 529.9 ms against
  31.5 ms, while the response is the same size (7,291 vs 7,242 bytes). The cost grows with
  catalogue size, not with what the page returns.
- **99% of the server's time is two SQL queries** (count 258.6 ms + page 259.3 ms at p50).
  JSON serialisation is under 0.1 ms. The browser makes exactly one API request per page
  load, so this is not a front-end or request-count problem.
- **Fix first:** make the availability check indexable. It is one migration plus a
  one-line condition rewrite (section 3).

## 2. Where the time went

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

*Added after the fix.*

## 6. Proof the results did not change

*Added after the fix.* The correctness definition was written before any code. It is in
the [design](superpowers/specs/2026-12-06-retail-catalogue-performance-audit-design.md),
section 5.6, and the baseline response hashes are recorded in
[`hashes-baseline.json`](../evidence/2026-12-06T1450-baseline/hashes-baseline.json)
(108 queries).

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
`npm run verify` runs only the correctness checks.

**Limits:**
- **One machine, one run per phase.** Requests are sequential (no concurrency), and the
  data is warm in memory after warm-up. Absolute times will differ on other hardware; the
  ratios between catalogues and phases are the point.
- **p95 sample sizes:** with n=30, browser p95 is the second-highest sample. API p95 uses
  n=200.
- **WSL 2 adds a network hop.** PostgreSQL runs in Docker under WSL 2 while Node runs on
  Windows. That hop is included in every API figure, but it is small next to the query time
  (PostgreSQL's own `execute` durations are within about 7 ms of the API's database
  timings).
- **Only the audited workflow was timed.** Other filters are covered by the correctness
  checks, not by timing.
