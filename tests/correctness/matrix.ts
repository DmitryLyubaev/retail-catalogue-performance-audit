// The correctness matrix (spec 5.6): which (catalogue, category, availability, page, pageSize)
// combinations are compared against the reference and hashed before and after the fix.
import { CATALOGUE_IDS, CATEGORIES, referencePage, type Availability, type CatalogueId, type CatalogueSnapshot, type ProductQuery } from '@rcpa/shared';

const AVAILABILITY: Availability[] = ['all', 'in_stock', 'out_of_stock'];

/** The non-empty category with the fewest products in this catalogue (ties: lowest id). */
export function smallestCategory(s: CatalogueSnapshot): string {
  const counts = new Map<number, number>();
  for (const p of s.products) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  const [id] = [...counts.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0])[0];
  return CATEGORIES.find((c) => c.id === id)!.slug;
}

export function queryKey(q: ProductQuery): string {
  return [q.catalogue, q.category, q.availability, q.page, q.pageSize].join('|');
}

export function buildMatrix(snapshots: Record<CatalogueId, CatalogueSnapshot>): ProductQuery[] {
  const out = new Map<string, ProductQuery>();
  const add = (q: ProductQuery) => out.set(queryKey(q), q);
  const lastPage = (q: ProductQuery) => Math.max(1, referencePage(snapshots[q.catalogue], { ...q, page: 1 }).totalPages);

  for (const catalogue of CATALOGUE_IDS) {
    const categories = ['all', 'footwear', 'gift-cards', smallestCategory(snapshots[catalogue])];
    for (const category of categories) {
      for (const availability of AVAILABILITY) {
        const base: ProductQuery = { catalogue, category, availability, page: 1, pageSize: 24 };
        const last = lastPage(base);
        for (const page of [1, 2, 3, last, last + 1]) add({ ...base, page });
      }
    }
    for (const pageSize of [1, 100]) {
      const base: ProductQuery = { catalogue, category: 'footwear', availability: 'in_stock', page: 1, pageSize };
      add(base);
      add({ ...base, page: lastPage(base) });
    }
  }
  return [...out.values()];
}

export function toSearch(q: ProductQuery): string {
  return new URLSearchParams({
    catalogue: q.catalogue,
    category: q.category,
    availability: q.availability,
    page: String(q.page),
    pageSize: String(q.pageSize),
  }).toString();
}
