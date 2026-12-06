// Database layer: EXPLAIN (ANALYZE, BUFFERS) of the exact SQL the API runs for the audited workload.
import { AUDITED_QUERY, type CatalogueId } from '@rcpa/shared';
import { buildProductSql, type QueryVariant } from '../../apps/api/src/catalogue/sql.ts';
import { withClient } from '../lib/db.ts';

export async function capturePlans(opts: { catalogue: CatalogueId; variant: QueryVariant }): Promise<{ count: string; page: string }> {
  const sql = buildProductSql(opts.variant, { catalogue: opts.catalogue, ...AUDITED_QUERY }, 'plan');
  return withClient(opts.catalogue, async (q) => {
    const explain = async (s: { text: string; values: unknown[] }) => {
      const r = await q.query<{ 'QUERY PLAN': string }>({ text: `EXPLAIN (ANALYZE, BUFFERS) ${s.text}`, values: s.values });
      return `${s.text}\n\n-- values: ${JSON.stringify(s.values)}\n\n${r.rows.map((x) => x['QUERY PLAN']).join('\n')}\n`;
    };
    return { count: await explain(sql.count), page: await explain(sql.page) };
  });
}
