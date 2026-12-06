import { DEFAULT_PAGE_SIZE, parseProductQuery, type ProductQuery } from '@rcpa/shared';

export const DEFAULT_QUERY: ProductQuery = {
  catalogue: 'large',
  category: 'all',
  availability: 'all',
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

/** Reads the view from the URL; anything invalid falls back to the default view. */
export function queryFromSearch(search: string): ProductQuery {
  const params = new URLSearchParams(search);
  const raw: Record<string, string> = { catalogue: 'large' };
  params.forEach((value, key) => (raw[key] = value));
  const parsed = parseProductQuery(raw);
  return parsed.ok ? parsed.query : { ...DEFAULT_QUERY };
}

/** Writes the view to a search string, always naming the catalogue and omitting other defaults. */
export function searchFromQuery(q: ProductQuery): string {
  const params = new URLSearchParams({ catalogue: q.catalogue });
  if (q.category !== DEFAULT_QUERY.category) params.set('category', q.category);
  if (q.availability !== DEFAULT_QUERY.availability) params.set('availability', q.availability);
  if (q.page !== DEFAULT_QUERY.page) params.set('page', String(q.page));
  if (q.pageSize !== DEFAULT_QUERY.pageSize) params.set('pageSize', String(q.pageSize));
  return `?${params}`;
}
