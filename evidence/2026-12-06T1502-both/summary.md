# Audit run 2026-12-06T1502-both

- Started: 2026-12-06T05:02:05.886Z
- Commit: 5533ca4058f23d6e1ff992ae54e7803504e106b1
- Machine: Intel(R) Xeon(R) CPU E3-1240 v3 @ 3.40GHz (8 logical CPUs), 15.9 GiB RAM, Windows_NT 10.0.19045 x64, Node v24.14.0, PostgreSQL 16.16
- PostgreSQL settings: effective_cache_size=524288 8kB, jit=on, max_parallel_workers_per_gather=2, random_page_cost=4, shared_buffers=16384 8kB, work_mem=4096 kB
- Other running containers on the Docker host: 0
- Workload: category=footwear, availability=in_stock, page=3, pageSize=24; requests sequential
- Samples: API 200 after 20 warm-up; browser 30 after 3 warm-up
- Percentiles: nearest-rank. Times in ms.

## API (client wall time per request)

| Catalogue | Phase | n | p50 | p95 | min | max | db-count p50 | db-page p50 | serialize p50 | Server total p50 | Body bytes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| large | baseline | 200 | 525.4 | 588.8 | 448.3 | 752.8 | 256.6 | 259.7 | 0.0 | 518.3 | 7291 |
| large | fixed | 200 | 31.9 | 40.1 | 27.6 | 56.1 | 21.9 | 2.6 | 0.0 | 25.1 | 7291 |
| small | baseline | 200 | 33.6 | 44.6 | 28.2 | 54.9 | 11.9 | 12.8 | 0.0 | 26.5 | 7242 |
| small | fixed | 200 | 10.9 | 13.3 | 10.2 | 16.5 | 2.5 | 2.0 | 0.0 | 4.6 | 7242 |

## Browser (Chromium, /api/products resource timing)

| Catalogue | Phase | n | request p50 | request p95 | request max | rendered p50 | rendered p95 | API requests per load | Transfer bytes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| large | baseline | 30 | 554.1 | 669.6 | 854.9 | 585.2 | 719.3 | 1 | 7591 |
| large | fixed | 30 | 46.8 | 55.0 | 61.5 | 76.2 | 85.3 | 1 | 7591 |
| small | baseline | 30 | 46.3 | 55.7 | 56.3 | 74.1 | 85.6 | 1 | 7542 |
| small | fixed | 30 | 25.0 | 30.3 | 34.9 | 54.3 | 64.1 | 1 | 7542 |

## Database plans (EXPLAIN ANALYZE execution time)

| Plan file | Execution Time ms |
| --- | --- |
| plans/large-baseline-count.txt | 296.348 |
| plans/large-baseline-page.txt | 317.830 |
| plans/large-fixed-count.txt | 24.562 |
| plans/large-fixed-page.txt | 0.896 |
| plans/small-baseline-count.txt | 15.660 |
| plans/small-baseline-page.txt | 30.076 |
| plans/small-fixed-count.txt | 1.002 |
| plans/small-fixed-page.txt | 0.544 |

## Traced requests

- trace-baseline.json: request 8336df55-04be-4656-8107-8ef5fca4b598; browser 582.0 ms; Server-Timing db-count=282.8, db-page=267.1, serialize=0.0, total=564.8; 6 PostgreSQL log lines
- trace-fixed.json: request ef050c46-1134-4980-8ea0-5fe345c4a63e; browser 59.9 ms; Server-Timing db-count=38.8, db-page=4.1, serialize=0.0, total=43.0; 6 PostgreSQL log lines

## Response hashes

- Baseline vs fixed: identical: 108 / 108
