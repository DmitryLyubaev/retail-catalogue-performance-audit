import type pg from 'pg';

export type FingerprintTable = 'categories' | 'stores' | 'products' | 'variants' | 'stock';
export type Fingerprint = Record<FingerprintTable, { rows: number; md5: string }>;

const ORDER: Record<FingerprintTable, string> = {
  categories: 't.id',
  stores: 't.id',
  products: 't.id',
  variants: 't.id',
  stock: 't.store_id, t.variant_id',
};

/** Row count and md5 over every row (all columns, in primary-key order) of each table. */
export async function computeFingerprint(client: pg.Client): Promise<Fingerprint> {
  const out = {} as Fingerprint;
  for (const [table, order] of Object.entries(ORDER) as [FingerprintTable, string][]) {
    const r = await client.query<{ rows: string; md5: string }>(
      `select count(*) as rows, md5(coalesce(string_agg(t::text, '|' order by ${order}), '')) as md5 from ${table} t`,
    );
    out[table] = { rows: Number(r.rows[0].rows), md5: r.rows[0].md5 };
  }
  return out;
}
