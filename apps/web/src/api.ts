import type { ProductPage, ProductQuery } from '@rcpa/shared';

export async function fetchProducts(q: ProductQuery, signal: AbortSignal): Promise<{ page: ProductPage; requestId: string }> {
  const requestId = crypto.randomUUID();
  const params = new URLSearchParams({
    catalogue: q.catalogue,
    category: q.category,
    availability: q.availability,
    page: String(q.page),
    pageSize: String(q.pageSize),
  });
  const r = await fetch(`/api/products?${params}`, { signal, headers: { 'x-request-id': requestId } });
  if (!r.ok) throw new Error(`The catalogue could not be loaded (HTTP ${r.status}).`);
  return { page: (await r.json()) as ProductPage, requestId };
}
