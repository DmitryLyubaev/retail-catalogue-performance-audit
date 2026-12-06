// npm run audit -- [--phase baseline|fixed|both] [--smoke] [--out <dir>]
// Measures the audited workload at API, browser and database layers for each phase, traces one
// request, runs the correctness checks and writes everything to an evidence directory.
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { API_N, API_WARMUP, BROWSER_N, BROWSER_WARMUP, type CatalogueId } from '@rcpa/shared';
import { runApiBench } from './audit/api-bench.ts';
import { runBrowserBench } from './audit/browser-bench.ts';
import { machineInfo } from './audit/machine.ts';
import { capturePlans } from './audit/plans.ts';
import { renderSummary, type RunMeta } from './audit/summarize.ts';
import { captureTrace } from './audit/trace.ts';
import { API_PORT, assertPortFree, startApi } from './lib/api-process.ts';
import { withClient } from './lib/db.ts';
import { computeFingerprint } from './lib/fingerprint.ts';
import { applyPhase, availablePhases, type Phase } from './lib/phase.ts';
import { WEB_PORT, startWeb } from './lib/web-process.ts';
import { recordHashes } from './record-hashes.ts';
import type { QueryVariant } from '../apps/api/src/catalogue/sql.ts';

class Precondition extends Error {}

const pad = (n: number) => String(n).padStart(2, '0');
function stamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}`;
}
const write = (dir: string, file: string, data: unknown) =>
  writeFileSync(join(dir, file), typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n');

async function checkPreconditions(phases: Phase[], catalogues: CatalogueId[]): Promise<void> {
  const available = availablePhases();
  for (const p of phases) if (!available.includes(p)) throw new Precondition(`phase ${p} is not available yet`);

  const expected = JSON.parse(readFileSync(new URL('../db/fingerprints.json', import.meta.url), 'utf8'));
  for (const c of catalogues) {
    let fp;
    try {
      fp = await withClient(c, (q) => computeFingerprint(q));
    } catch {
      throw new Precondition(`catalogue_${c}: not reachable or not seeded (run npm run db:up and npm run seed)`);
    }
    if (JSON.stringify(fp) !== JSON.stringify(expected[c])) {
      throw new Precondition(`catalogue_${c}: fingerprint does not match db/fingerprints.json (run npm run seed)`);
    }
  }
  for (const port of [API_PORT, WEB_PORT]) {
    try {
      await assertPortFree(port);
    } catch {
      throw new Precondition(`port ${port} in use (stop whatever is listening there)`);
    }
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      phase: { type: 'string', default: 'both' },
      smoke: { type: 'boolean', default: false },
      out: { type: 'string' },
      'plans-only': { type: 'boolean', default: false },
      'indexes-with-baseline-query': { type: 'boolean', default: false },
    },
  });

  if (values['plans-only']) {
    // Supporting evidence only: the baseline query's plans on the large catalogue with the fix's
    // indexes present (shows that indexes alone do not help), then the index state is restored.
    if (!values['indexes-with-baseline-query'] || !values.out) {
      throw new Precondition('--plans-only needs --indexes-with-baseline-query and --out <dir>');
    }
    const hadIndexes = await withClient('large', async (q) =>
      (await q.query("select 1 from pg_indexes where indexname = 'stock_available_variant_idx'")).rowCount === 1,
    );
    mkdirSync(join(values.out, 'plans'), { recursive: true });
    await applyPhase('large', 'fixed');
    try {
      const plans = await capturePlans({ catalogue: 'large', variant: 'baseline' });
      write(values.out, 'plans/large-baseline-with-indexes-count.txt', plans.count);
      write(values.out, 'plans/large-baseline-with-indexes-page.txt', plans.page);
    } finally {
      if (!hadIndexes) await applyPhase('large', 'baseline');
    }
    console.log(`audit: wrote baseline-query plans with the fix indexes to ${join(values.out, 'plans')}`);
    return;
  }

  if (!['baseline', 'fixed', 'both'].includes(values.phase!)) throw new Precondition(`unknown phase: ${values.phase}`);
  const phases: Phase[] = values.phase === 'both' ? ['baseline', 'fixed'] : [values.phase as Phase];
  const catalogues: CatalogueId[] = values.smoke ? ['small'] : ['large', 'small'];
  const sizes = values.smoke
    ? { api: { warmup: 2, n: 10 }, browser: { warmup: 1, n: 3 } }
    : { api: { warmup: API_WARMUP, n: API_N }, browser: { warmup: BROWSER_WARMUP, n: BROWSER_N } };

  await checkPreconditions(phases, catalogues);

  const started = new Date();
  const dir = values.out ?? (values.smoke ? 'evidence/_smoke' : `evidence/${stamp(started)}-${values.phase}`);
  mkdirSync(join(dir, 'plans'), { recursive: true });
  console.log(`audit: writing to ${dir}`);

  execSync('npm run build:api && npm run build:web', { stdio: 'inherit' });

  const meta: RunMeta = {
    startedAt: started.toISOString(),
    commit: execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim(),
    dirty: execSync('git status --porcelain', { encoding: 'utf8' }).trim() !== '',
    phases,
    catalogues,
    smoke: values.smoke!,
    ...sizes,
  };
  write(dir, 'meta.json', meta);
  write(dir, 'machine.json', await machineInfo());

  for (const phase of phases) {
    console.log(`\n=== phase: ${phase} ===`);
    for (const c of ['large', 'small'] as const) await applyPhase(c, phase);
    const api = await startApi({ phase, logRequests: false });
    try {
      const web = await startWeb();
      try {
        for (const c of catalogues) {
          console.log(`${phase}/${c}: API bench (${sizes.api.n})`);
          write(dir, `api-${c}-${phase}.json`, await runApiBench({ baseUrl: api.baseUrl, catalogue: c, ...sizes.api }));
          console.log(`${phase}/${c}: browser bench (${sizes.browser.n})`);
          write(dir, `browser-${c}-${phase}.json`, await runBrowserBench({ webUrl: web.baseUrl, catalogue: c, ...sizes.browser }));
          const plans = await capturePlans({ catalogue: c, variant: phase as QueryVariant });
          write(dir, `plans/${c}-${phase}-count.txt`, plans.count);
          write(dir, `plans/${c}-${phase}-page.txt`, plans.page);
        }
        if (!values.smoke) {
          console.log(`${phase}: traced request`);
          write(dir, `trace-${phase}.json`, await captureTrace({ webUrl: web.baseUrl, catalogue: 'large' }));
        }
      } finally {
        await web.stop();
      }
      if (!values.smoke) {
        console.log(`${phase}: response hashes`);
        write(dir, `hashes-${phase}.json`, await recordHashes(api.baseUrl));
      }
    } finally {
      await api.stop();
    }
    if (!values.smoke) {
      console.log(`${phase}: correctness checks`);
      execSync('npx vitest run --project api', { stdio: 'inherit', env: { ...process.env, CATALOGUE_QUERY: phase, SKIP_API_BUILD: '1' } });
    }
  }

  write(dir, 'summary.md', renderSummary(dir));
  console.log(`\naudit: done. Summary: ${join(dir, 'summary.md')}`);
}

main().catch((err) => {
  console.error(err instanceof Precondition ? `audit stopped: ${err.message}` : err);
  process.exit(1);
});

