// The audited workload and sample sizes (spec 5.5). Changing any of these changes the experiment.
import type { CatalogueId, ProductQuery } from './query';

export const AUDITED_QUERY: Omit<ProductQuery, 'catalogue'> = {
  category: 'footwear',
  availability: 'in_stock',
  page: 3,
  pageSize: 24,
};
export const API_WARMUP = 20;
export const API_N = 200;
export const BROWSER_WARMUP = 3;
export const BROWSER_N = 30;

export function auditedPath(c: CatalogueId): string {
  return `/?catalogue=${c}&category=${AUDITED_QUERY.category}&availability=${AUDITED_QUERY.availability}&page=${AUDITED_QUERY.page}`;
}
