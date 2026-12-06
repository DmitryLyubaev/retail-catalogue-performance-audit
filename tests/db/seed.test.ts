import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATEGORIES } from '@rcpa/shared';
import { CATALOGUES, withClient, type CatalogueId } from '../../scripts/lib/db.ts';
import { computeFingerprint } from '../../scripts/lib/fingerprint.ts';
import { applyPhase } from '../../scripts/lib/phase.ts';

const EXPECTED_PRODUCTS: Record<CatalogueId, number> = { large: 30_000, small: 1_500 };
const IN_STOCK = `EXISTS (SELECT 1 FROM variants v JOIN stock s ON s.variant_id = v.id
                          WHERE v.product_id = p.id AND s.on_hand > s.reserved)`;
const fingerprints = JSON.parse(readFileSync(new URL('../../db/fingerprints.json', import.meta.url), 'utf8'));

describe.each(CATALOGUES)('seeded %s catalogue', (c) => {
  it('has the expected product count, categories and stores', async () => {
    await withClient(c, async (q) => {
      expect(Number((await q.query('select count(*) n from products')).rows[0].n)).toBe(EXPECTED_PRODUCTS[c]);
      const cats = (await q.query('select id, slug, name from categories order by id')).rows;
      expect(cats).toEqual(CATEGORIES.map((x) => ({ ...x })));
      const gift = await q.query(
        "select count(*) n from products p join categories c on c.id = p.category_id where c.slug = 'gift-cards'",
      );
      expect(Number(gift.rows[0].n)).toBe(0);
      expect(Number((await q.query('select count(*) n from stores')).rows[0].n)).toBe(12);
    });
  });

  it('has no indexes on variants or stock beyond their primary keys (baseline state)', async () => {
    // The audit and verify leave the fix's indexes in place; the seed itself creates none.
    await applyPhase(c, 'baseline');
    await withClient(c, async (q) => {
      const r = await q.query(
        "select tablename, indexname from pg_indexes where tablename in ('variants','stock') order by 1",
      );
      expect(r.rows).toEqual([
        { tablename: 'stock', indexname: 'stock_pkey' },
        { tablename: 'variants', indexname: 'variants_pkey' },
      ]);
    });
  });

  it('skews categories so Footwear is largest at 12-18%, with 80-90% of products in stock', async () => {
    await withClient(c, async (q) => {
      const sizes = (await q.query('select category_id, count(*)::int n from products group by 1 order by n desc')).rows;
      expect(sizes[0].category_id).toBe(1);
      const share = sizes[0].n / EXPECTED_PRODUCTS[c];
      expect(share).toBeGreaterThanOrEqual(0.12);
      expect(share).toBeLessThanOrEqual(0.18);
      const inStock = Number((await q.query(`select count(*) n from products p where ${IN_STOCK}`)).rows[0].n);
      const pct = inStock / EXPECTED_PRODUCTS[c];
      expect(pct).toBeGreaterThanOrEqual(0.8);
      expect(pct).toBeLessThanOrEqual(0.9);
    });
  });

  it('contains the fixed edge-case products with the intended availability', async () => {
    await withClient(c, async (q) => {
      const r = await q.query(
        `select p.id, p.name, p.category_id, ${IN_STOCK} as in_stock from products p where p.id between 900001 and 900007 order by p.id`,
      );
      expect(r.rows.map((x) => x.id)).toEqual([900001, 900002, 900003, 900004, 900005, 900006, 900007]);
      expect(new Set(r.rows.slice(0, 3).map((x) => x.name))).toEqual(new Set(['Aardvark Trail Runner']));
      expect(r.rows.every((x) => x.category_id === 1)).toBe(true);
      const avail = Object.fromEntries(r.rows.map((x) => [x.id, x.in_stock]));
      expect(avail).toEqual({
        900001: true, 900002: true, 900003: true, 900004: false, 900005: true, 900006: false, 900007: false,
      });
    });
  });

  it('matches the committed fingerprint', async () => {
    const fp = await withClient(c, (q) => computeFingerprint(q));
    expect(fp).toEqual(fingerprints[c]);
  });
});
