import type { CatalogueId, CatalogueSnapshot } from '@rcpa/shared';
import { withClient } from '../../scripts/lib/db.ts';

/** Loads the whole catalogue into memory for the reference implementation. */
export async function loadSnapshot(c: CatalogueId): Promise<CatalogueSnapshot> {
  return withClient(c, async (q) => {
    const products = await q.query(
      'select id, category_id as "categoryId", name, price_cents as "priceCents", description from products',
    );
    const variants = await q.query('select id, product_id as "productId" from variants');
    const stock = await q.query({
      text: 'select variant_id, on_hand, reserved from stock',
      rowMode: 'array',
    });
    return {
      products: products.rows,
      variants: variants.rows,
      stock: stock.rows.map((r: number[]) => ({ variantId: r[0], onHand: r[1], reserved: r[2] })),
    };
  });
}
