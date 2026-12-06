// The SQL the API runs, kept in one file so the audit report can quote exactly what executes.
// Two queries per request (count, then page) mirror an ORM's find-and-count.
import { CATEGORIES, type ProductQuery } from '@rcpa/shared';

export const QUERY_VARIANTS = ['baseline'] as const;
export type QueryVariant = (typeof QUERY_VARIANTS)[number];

export interface SqlText {
  text: string;
  values: unknown[];
}

/**
 * The "available" condition on a stock row `s`.
 * baseline (lab: the slow original): arithmetic on the columns, which no index can match.
 */
const AVAILABLE_ROW: Record<QueryVariant, string> = {
  baseline: 's.on_hand - s.reserved > 0',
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

  // When the filter fixes availability, in_stock is a constant. For availability=all it is a
  // semi-join (hashed subquery) evaluated once per query, using the same row condition.
  const inStockColumn =
    q.availability === 'in_stock'
      ? 'true'
      : q.availability === 'out_of_stock'
        ? 'false'
        : `p.id IN (SELECT v.product_id FROM variants v JOIN stock s ON s.variant_id = v.id WHERE ${AVAILABLE_ROW[variant]})`;

  const count: SqlText = {
    text: `${comment(requestId)}
SELECT count(*)::int AS total
FROM products p
${whereSql}`,
    values: [...values],
  };

  const pageValues = [...values, q.pageSize, (q.page - 1) * q.pageSize];
  const page: SqlText = {
    text: `${comment(requestId)}
SELECT p.id, p.name, p.price_cents, c.slug, p.description, ${inStockColumn} AS in_stock
FROM products p
JOIN categories c ON c.id = p.category_id
${whereSql}
ORDER BY p.name, p.id
LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    values: pageValues,
  };

  return { count, page };
}
