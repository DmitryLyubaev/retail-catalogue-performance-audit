// A deliberately simple, independent implementation of the correctness definition (spec 5.6).
// It shares no SQL with the API: plain loops over an in-memory copy of the catalogue.
import { CATEGORIES } from './categories';
import type { ProductItem, ProductPage } from './page';
import type { ProductQuery } from './query';

export interface CatalogueSnapshot {
  products: { id: number; categoryId: number; name: string; priceCents: number; description: string }[];
  variants: { id: number; productId: number }[];
  stock: { variantId: number; onHand: number; reserved: number }[];
}

/** UTF-16 code-unit order; equals PostgreSQL COLLATE "C" for the ASCII names used here. */
export function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function referencePage(s: CatalogueSnapshot, q: ProductQuery): ProductPage {
  const productOfVariant = new Map<number, number>();
  for (const v of s.variants) productOfVariant.set(v.id, v.productId);

  const inStock = new Set<number>();
  for (const row of s.stock) {
    if (row.onHand > row.reserved) {
      const productId = productOfVariant.get(row.variantId);
      if (productId !== undefined) inStock.add(productId);
    }
  }

  const slugOf = new Map(CATEGORIES.map((c) => [c.id, c.slug]));
  const matching: ProductItem[] = [];
  for (const p of s.products) {
    const slug = slugOf.get(p.categoryId) ?? '';
    if (q.category !== 'all' && slug !== q.category) continue;
    const available = inStock.has(p.id);
    if (q.availability === 'in_stock' && !available) continue;
    if (q.availability === 'out_of_stock' && available) continue;
    matching.push({ id: p.id, name: p.name, priceCents: p.priceCents, categorySlug: slug, description: p.description, inStock: available });
  }

  matching.sort((a, b) => compareCodeUnits(a.name, b.name) || a.id - b.id);

  const start = (q.page - 1) * q.pageSize;
  return {
    items: matching.slice(start, start + q.pageSize),
    total: matching.length,
    page: q.page,
    pageSize: q.pageSize,
    totalPages: Math.ceil(matching.length / q.pageSize),
  };
}
