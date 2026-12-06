# Retail catalogue performance audit

A personal portfolio work sample. It diagnoses one slow catalogue filter in a small Vue 3 +
NestJS + PostgreSQL app from evidence, writes the findings before changing any code, applies
one fix, and proves the results are unchanged. All data is synthetic.

**Read the [audit report](docs/audit-report.md).** In the baseline, the same filtered page
takes 529.9 ms (API p50, n=200) on a 30,000-product catalogue against 31.5 ms on a
1,500-product one, and 99% of that time is two SQL queries scanning every stock row.

*Status: findings written; the fix and the before/after results are in progress.*

## Run it

Prerequisites: Node 24 and Docker. On Windows, Docker inside WSL works: the scripts fall
back to `wsl docker compose`.

```powershell
npm ci
npx playwright install chromium
npm run db:up      # PostgreSQL 16 on localhost:55445
npm run seed       # both catalogues (about 30 s), checked against committed fingerprints
npm run audit      # measure, trace and check; writes evidence/<date>T<time>-<phase>/
npm run verify     # correctness checks only
npm run dev        # click around: http://127.0.0.1:5445
```

## What's here

- `apps/api`: the NestJS API. Its SQL is in [`sql.ts`](apps/api/src/catalogue/sql.ts).
- `apps/web`: the Vue 3 product list.
- `packages/shared`: the query contract, an independent reference implementation and stats.
- `db`: the schema, the deterministic seed and the data fingerprints.
- `scripts`: the seed, the audit harness and the verify script.
- `tests`: unit, database, API, correctness and browser tests.
- `evidence`: raw measurements, query plans and traces behind every number in the report.
- `docs`: the audit report, the design and the implementation plan.
