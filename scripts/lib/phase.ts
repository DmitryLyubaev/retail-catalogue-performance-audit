// Switches a catalogue database between the baseline and fixed schema states by running the
// fix migrations in db/fix (down for baseline, up for fixed), then ANALYZE.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { QUERY_VARIANTS } from '../../apps/api/src/catalogue/sql.ts';
import type { Phase } from './api-process.ts';
import { withClient, type CatalogueId } from './db.ts';

export type { Phase };
const fixDir = new URL('../../db/fix/', import.meta.url);

export function availablePhases(): Phase[] {
  return [...QUERY_VARIANTS] as Phase[];
}

export async function applyPhase(c: CatalogueId, p: Phase): Promise<void> {
  const suffix = p === 'fixed' ? '.up.sql' : '.down.sql';
  const files = existsSync(fixDir) ? readdirSync(fixDir).filter((f) => f.endsWith(suffix)).sort() : [];
  if (p === 'baseline') files.reverse();
  await withClient(c, async (q) => {
    for (const f of files) await q.query(readFileSync(new URL(f, fixDir), 'utf8'));
    await q.query('ANALYZE');
  });
}
