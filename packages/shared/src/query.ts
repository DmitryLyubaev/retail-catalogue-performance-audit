import { CATEGORIES } from './categories';

export type CatalogueId = 'large' | 'small';
export type Availability = 'all' | 'in_stock' | 'out_of_stock';

export const CATALOGUE_IDS: readonly CatalogueId[] = ['large', 'small'];
export const AVAILABILITIES: readonly Availability[] = ['all', 'in_stock', 'out_of_stock'];
export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 100;

export interface ProductQuery {
  catalogue: CatalogueId;
  /** A category slug, or 'all'. */
  category: string;
  availability: Availability;
  page: number;
  pageSize: number;
}

export type ParseResult = { ok: true; query: ProductQuery } | { ok: false; error: string };
export type RawQuery = Record<string, string | string[] | undefined>;

const POSITIVE_INT = /^[1-9][0-9]{0,8}$/;
const CATEGORY_SLUGS = new Set(CATEGORIES.map((c) => c.slug));

/**
 * Validates request parameters strictly: repeated parameters, empty values, non-canonical integers
 * and unknown values are errors rather than silently defaulted.
 */
export function parseProductQuery(raw: RawQuery): ParseResult {
  const single = (name: string): string | undefined | Error => {
    const v = raw[name];
    if (Array.isArray(v)) return new Error(`${name} must be given once`);
    return v;
  };

  const catalogue = single('catalogue');
  if (catalogue instanceof Error) return { ok: false, error: catalogue.message };
  if (catalogue === undefined) return { ok: false, error: 'catalogue is required' };
  if (!(CATALOGUE_IDS as readonly string[]).includes(catalogue)) return { ok: false, error: `unknown catalogue: ${catalogue}` };

  const category = single('category');
  if (category instanceof Error) return { ok: false, error: category.message };
  if (category !== undefined && category !== 'all' && !CATEGORY_SLUGS.has(category)) {
    return { ok: false, error: `unknown category: ${category}` };
  }

  const availability = single('availability');
  if (availability instanceof Error) return { ok: false, error: availability.message };
  if (availability !== undefined && !(AVAILABILITIES as readonly string[]).includes(availability)) {
    return { ok: false, error: `unknown availability: ${availability}` };
  }

  const int = (name: string, fallback: number, max: number): number | Error => {
    const v = single(name);
    if (v instanceof Error) return v;
    if (v === undefined) return fallback;
    if (!POSITIVE_INT.test(v)) return new Error(`${name} must be a positive whole number`);
    const n = Number(v);
    if (n > max) return new Error(`${name} must be at most ${max}`);
    return n;
  };
  const page = int('page', 1, 999_999_999);
  if (page instanceof Error) return { ok: false, error: page.message };
  const pageSize = int('pageSize', DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  if (pageSize instanceof Error) return { ok: false, error: pageSize.message };

  return {
    ok: true,
    query: {
      catalogue: catalogue as CatalogueId,
      category: category ?? 'all',
      availability: (availability ?? 'all') as Availability,
      page,
      pageSize,
    },
  };
}
