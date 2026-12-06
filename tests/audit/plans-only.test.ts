import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { withClient } from '../../scripts/lib/db.ts';
import { applyPhase } from '../../scripts/lib/phase.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tsx = fileURLToPath(new URL('../../node_modules/tsx/dist/cli.mjs', import.meta.url));
const hasPartialIndex = () =>
  withClient('large', async (q) =>
    (await q.query("select 1 from pg_indexes where indexname = 'stock_available_variant_idx'")).rowCount === 1,
  );

describe('audit --plans-only --indexes-with-baseline-query', () => {
  it('captures the baseline query plan with the fix indexes present, then restores the index state', async () => {
    await applyPhase('large', 'baseline');
    const out = mkdtempSync(join(tmpdir(), 'rcpa-plans-'));
    const r = spawnSync(process.execPath, [tsx, 'scripts/audit.ts', '--plans-only', '--indexes-with-baseline-query', '--out', out], {
      cwd: root,
      encoding: 'utf8',
      timeout: 120_000,
    });
    expect(r.status, r.stderr).toBe(0);
    const plan = readFileSync(join(out, 'plans', 'large-baseline-with-indexes-page.txt'), 'utf8');
    expect(plan).toContain('Seq Scan on stock');
    expect(plan).toContain('on_hand - reserved');
    expect(readFileSync(join(out, 'plans', 'large-baseline-with-indexes-count.txt'), 'utf8')).toContain('Seq Scan on stock');
    expect(await hasPartialIndex()).toBe(false); // restored to the state it found
  });
});
