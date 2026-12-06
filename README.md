# Retail catalogue performance audit

A personal portfolio work sample. It diagnoses one slow catalogue filter in a small Vue 3 +
NestJS + PostgreSQL app from evidence, writes the findings before changing any code, applies
one fix, and proves the results are unchanged. All data is synthetic.

One filter (Footwear, In stock, page 3) took about half a second on a 30,000-product
catalogue because both of its SQL queries scanned every stock row. One migration and a
one-line condition rewrite made it 16× faster at the API, with byte-identical results.

| Footwear · In stock · page 3, large catalogue | n | Before p50 / p95 | After p50 / p95 |
|---|---|---|---|
| API, client wall time | 200 | 525.4 / 588.8 ms | **31.9 / 40.1 ms** |
| Browser, `/api/products` request | 30 | 554.1 / 669.6 ms | **46.8 / 55.0 ms** |

Measured 6 Dec 2026, both phases in one session, on an Intel Xeon E3-1240 v3 (8 logical
CPUs, 15.9 GiB RAM) with Windows 10, Node 24 and PostgreSQL 16 in Docker under WSL 2. All
108 checked responses were identical before and after. Absolute numbers differ by machine;
compare the ratios.

- **[Audit report](docs/audit-report.md):** where the time went, what to fix first and
  why caching was not the answer, written before the fix. Then the fix, the rerun and the
  proof that results did not change.
- **[Evidence](evidence/2026-12-06T1502-both/summary.md):** raw samples, query plans, traces and response hashes
  behind every number.

## Run it

Prerequisites: Node 24 and Docker. On Windows, Docker inside WSL works: the scripts fall
back to `wsl docker compose`.

```powershell
npm ci
npx playwright install chromium
npm run db:up      # PostgreSQL 16 on localhost:55445
npm run seed       # both catalogues (about 30 s), checked against committed fingerprints
npm run audit      # both phases: measure, trace and check (about 5 min); writes evidence/<date>T<time>-both/
npm run verify     # correctness checks only, both phases (about 2.5 min)
npm run dev        # click around: http://127.0.0.1:5445
```

The run times are from the machine above. `CATALOGUE_QUERY=baseline` runs the API with the
original query; the default is the fixed one.

## What's here

- `apps/api`: the NestJS API. Its SQL is in [`sql.ts`](apps/api/src/catalogue/sql.ts).
- `apps/web`: the Vue 3 product list.
- `packages/shared`: the query contract, an independent reference implementation and stats.
- `db`: the schema, the deterministic seed and the data fingerprints.
- `scripts`: the seed, the audit harness and the verify script.
- `tests`: unit, database, API, correctness and browser tests.
- `evidence`: raw measurements, query plans and traces behind every number in the report.
- `docs`: the audit report, the design and the implementation plan.
