# Audit run 2026-12-06T1450-baseline

- Started: 2026-12-06T04:50:31.930Z
- Commit: 4858a9b796dc7df5e70a2eb011d11a927211dda6
- Machine: Intel(R) Xeon(R) CPU E3-1240 v3 @ 3.40GHz (8 logical CPUs), 15.9 GiB RAM, Windows_NT 10.0.19045 x64, Node v24.14.0, PostgreSQL 16.16
- PostgreSQL settings: effective_cache_size=524288 8kB, jit=on, max_parallel_workers_per_gather=2, random_page_cost=4, shared_buffers=16384 8kB, work_mem=4096 kB
- Other running containers on the Docker host: 0
- Workload: category=footwear, availability=in_stock, page=3, pageSize=24; requests sequential
- Samples: API 200 after 20 warm-up; browser 30 after 3 warm-up
- Percentiles: nearest-rank. Times in ms.

## API (client wall time per request)

| Catalogue | Phase | n | p50 | p95 | min | max | db-count p50 | db-page p50 | serialize p50 | Server total p50 | Body bytes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| large | baseline | 200 | 529.9 | 645.7 | 449.2 | 1206.0 | 258.6 | 259.3 | 0.0 | 522.7 | 7291 |
| small | baseline | 200 | 31.5 | 42.0 | 27.8 | 54.3 | 11.5 | 12.1 | 0.0 | 24.6 | 7242 |

## Browser (Chromium, /api/products resource timing)

| Catalogue | Phase | n | request p50 | request p95 | request max | rendered p50 | rendered p95 | API requests per load | Transfer bytes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| large | baseline | 30 | 532.5 | 568.2 | 586.2 | 564.5 | 602.7 | 1 | 7591 |
| small | baseline | 30 | 49.5 | 55.9 | 58.6 | 77.3 | 86.2 | 1 | 7542 |

## Database plans (EXPLAIN ANALYZE execution time)

| Plan file | Execution Time ms |
| --- | --- |
| plans/large-baseline-count.txt | 333.942 |
| plans/large-baseline-page.txt | 314.907 |
| plans/small-baseline-count.txt | 11.818 |
| plans/small-baseline-page.txt | 11.528 |

## Traced requests

- trace-baseline.json: request ee003f03-f51c-4b1a-ada7-a79c4174ff40; browser 543.7 ms; Server-Timing db-count=255.6, db-page=256.4, serialize=0.0, total=526.8; 6 PostgreSQL log lines

## Response hashes

- Recorded 108 response hashes (baseline only)
