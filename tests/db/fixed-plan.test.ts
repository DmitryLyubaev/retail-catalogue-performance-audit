import { afterAll, describe, expect, it } from 'vitest';
import { AUDITED_QUERY } from '@rcpa/shared';
import { buildProductSql, type QueryVariant } from '../../apps/api/src/catalogue/sql.ts';
import { withClient } from '../../scripts/lib/db.ts';
import { applyPhase } from '../../scripts/lib/phase.ts';

interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  Plans?: PlanNode[];
}
const flatten = (n: PlanNode): PlanNode[] => [n, ...(n.Plans ?? []).flatMap(flatten)];

async function planNodes(variant: QueryVariant, which: 'count' | 'page'): Promise<PlanNode[]> {
  const sql = buildProductSql(variant, { catalogue: 'large', ...AUDITED_QUERY }, 'plan-test')[which];
  return withClient('large', async (q) => {
    const r = await q.query({ text: `EXPLAIN (FORMAT JSON) ${sql.text}`, values: sql.values });
    return flatten(r.rows[0]['QUERY PLAN'][0].Plan);
  });
}
const seqScansStock = (nodes: PlanNode[]) => nodes.some((n) => n['Node Type'] === 'Seq Scan' && n['Relation Name'] === 'stock');

afterAll(async () => {
  await applyPhase('large', 'baseline');
});

describe('audited query plans on the large catalogue', () => {
  it('fixed phase: neither query scans the whole stock table; both use the partial stock index', async () => {
    await applyPhase('large', 'fixed');
    for (const which of ['count', 'page'] as const) {
      const nodes = await planNodes('fixed', which);
      expect(seqScansStock(nodes), which).toBe(false);
      expect(nodes.some((n) => n['Index Name'] === 'stock_available_variant_idx'), which).toBe(true);
    }
  });

  it('baseline phase: the page query scans the whole stock table', async () => {
    await applyPhase('large', 'baseline');
    expect(seqScansStock(await planNodes('baseline', 'page'))).toBe(true);
  });
});
