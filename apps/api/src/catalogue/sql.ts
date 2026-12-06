// The SQL the API runs, kept in one file so the audit report can quote exactly what executes.
// Two queries per request (count, then page) mirror an ORM's find-and-count.
import { CATEGORIES, type ProductQuery } from '@rcpa/shared';

export const QUERY_VARIANTS = ['baseline', 'fixed'] as const;
export type QueryVariant = (typeof QUERY_VARIANTS)[number];

export interface SqlText {
  text: string;
  values: unknown[];
}

/**
 * The "available" condition on a stock row `s`. On these NOT NULL integer columns both select
 * the same rows; only the baseline's subtraction can overflow, which needs a negative value.
 * baseline (lab: the slow original): arithmetic on the columns, which no index can match.
 * fixed: the same comparison written to match the partial index
 *        stock_available_variant_idx (db/fix/001_availability_indexes.up.sql).
 */
const AVAILABLE_ROW: Record<QueryVariant, string> = {
  baseline: 's.on_hand - s.reserved > 0',
  fixed: 's.on_hand > s.reserved',
};

function inStockExists(variant: QueryVariant): string {
  return `EXISTS (SELECT 1 FROM variants v JOIN stock s ON s.variant_id = v.id
               WHERE v.product_id = p.id AND ${AVAILABLE_ROW[variant]})`;
}

/** request ids reach SQL only after matching ^[A-Za-z0-9-]{1,64}$ (checked again here). */
function comment(requestId: string): string {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(requestId)) throw new Error('invalid request id');
  return `/* request_id=${requestId} */`;
}

export function buildProductSql(variant: QueryVariant, q: ProductQuery, requestId: string): { count: SqlText; page: SqlText } {
  const values: unknown[] = [];
  const where: string[] = [];
  if (q.category !== 'all') {
    const category = CATEGORIES.find((c) => c.slug === q.category);
    if (!category) throw new Error(`unknown category: ${q.category}`);
    values.push(category.id);
    where.push(`p.category_id = $${values.length}`);
  }
  if (q.availability === 'in_stock') where.push(inStockExists(variant));
  if (q.availability === 'out_of_stock') where.push(`NOT ${inStockExists(variant)}`);
  const whereSql = where.length ? `WHERE ${where.join('\n  AND ')}` : '';

  const count: SqlText = {
    text: `${comment(requestId)}
SELECT count(*)::int AS total
FROM products p
${whereSql}`,
    values: [...values],
  };

  const pageValues = [...values, q.pageSize, (q.page - 1) * q.pageSize];
  const limitOffset = `LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`;
  const columns = 'p.id, p.name, p.price_cents, c.slug, p.description';

  // When the filter fixes availability, in_stock is a constant. For availability=all it is
  // computed for the page's own rows only, with the same row condition (one semi-join).
  const pageText =
    q.availability === 'all'
      ? `${comment(requestId)}
WITH pg AS (
  SELECT ${columns}
  FROM products p
  JOIN categories c ON c.id = p.category_id
  ${whereSql}
  ORDER BY p.name, p.id
  ${limitOffset}
), available AS (
  SELECT DISTINCT v.product_id
  FROM variants v JOIN stock s ON s.variant_id = v.id
  WHERE v.product_id IN (SELECT id FROM pg) AND ${AVAILABLE_ROW[variant]}
)
SELECT pg.*, (a.product_id IS NOT NULL) AS in_stock
FROM pg LEFT JOIN available a ON a.product_id = pg.id
ORDER BY pg.name, pg.id`
      : `${comment(requestId)}
SELECT ${columns}, ${q.availability === 'in_stock'} AS in_stock
FROM products p
JOIN categories c ON c.id = p.category_id
${whereSql}
ORDER BY p.name, p.id
${limitOffset}`;
  const page: SqlText = { text: pageText, values: pageValues };

  return { count, page };
}
