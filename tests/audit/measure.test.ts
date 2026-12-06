// Local-only (needs the compose container's logs for the trace): npx vitest run --project audit
import { execSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runApiBench } from '../../scripts/audit/api-bench.ts';
import { runBrowserBench } from '../../scripts/audit/browser-bench.ts';
import { capturePlans } from '../../scripts/audit/plans.ts';
import { captureTrace } from '../../scripts/audit/trace.ts';
import { machineInfo } from '../../scripts/audit/machine.ts';
import { startApi } from '../../scripts/lib/api-process.ts';
import { startWeb } from '../../scripts/lib/web-process.ts';
import { applyPhase } from '../../scripts/lib/phase.ts';
import { withClient } from '../../scripts/lib/db.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let web: Awaited<ReturnType<typeof startWeb>>;

beforeAll(async () => {
  execSync('npm run build:api && npm run build:web', { stdio: 'inherit' });
  await applyPhase('small', 'baseline');
  api = await startApi({ phase: 'baseline', logRequests: false });
  web = await startWeb();
});
afterAll(async () => {
  await web?.stop();
  await api?.stop();
});

describe('measurement scripts (small catalogue, baseline)', () => {
  it('runApiBench returns n samples with equal sizes and the four Server-Timing phases', async () => {
    const r = await runApiBench({ baseUrl: api.baseUrl, catalogue: 'small', warmup: 2, n: 5 });
    expect(r.samples).toHaveLength(5);
    expect(new Set(r.samples.map((s) => s.bytes)).size).toBe(1);
    expect(Object.keys(r.samples[0].timing)).toEqual(['db-count', 'db-page', 'serialize', 'total']);
    expect(r.wall.n).toBe(5);
    expect(r.bytes).toBe(r.samples[0].bytes);
  });

  it('runBrowserBench makes exactly one API request per load and reads Resource Timing', async () => {
    const r = await runBrowserBench({ webUrl: web.baseUrl, catalogue: 'small', warmup: 1, n: 2 });
    expect(r.apiRequestsPerLoad).toEqual([1, 1]);
    expect(r.request.n).toBe(2);
    expect(r.samples[0].serverTiming.total).toBeGreaterThan(0);
    expect(r.transferBytes).toBeGreaterThan(0);
  });

  it('capturePlans returns EXPLAIN (ANALYZE, BUFFERS) text for both queries', async () => {
    const p = await capturePlans({ catalogue: 'small', variant: 'baseline' });
    expect(p.count).toContain('Execution Time');
    expect(p.page).toContain('Buffers:');
  });

  it('captureTrace finds the request id in the PostgreSQL log and restores logging afterwards', async () => {
    const t = await captureTrace({ webUrl: web.baseUrl, catalogue: 'small' });
    expect(t.pgLogLines.length).toBeGreaterThanOrEqual(2);
    expect(t.pgLogLines.every((l) => l.includes(t.requestId))).toBe(true);
    expect(t.serverTiming.total).toBeGreaterThan(0);
    const setting = await withClient('small', (q) => q.query('show log_min_duration_statement'));
    expect(setting.rows[0].log_min_duration_statement).toBe('-1');
  });

  it('machineInfo reports CPU, memory, Node and PostgreSQL settings', async () => {
    const m = await machineInfo();
    expect(m.cpu.count).toBeGreaterThan(0);
    expect(m.postgres.version).toContain('PostgreSQL 16');
    expect(Object.keys(m.postgres.settings)).toEqual(
      expect.arrayContaining(['shared_buffers', 'work_mem', 'jit', 'max_parallel_workers_per_gather']),
    );
  });
});
